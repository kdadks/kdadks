import { Buffer } from "node:buffer";
import { createEsignHandler } from "../../../services/esign-api/src/core.js";
import {
  createCorsPreflightResponse,
  getCorsHeaders,
  parseAllowedOrigins
} from "../../../services/esign-api/src/cors.js";
import { createEsignRuntime } from "../_shared/esign-runtime.ts";

const FUNCTION_PREFIXES = ["/functions/v1/esign-api", "/esign-api"];
const MAX_JSON_BODY_BYTES = 1024 * 1024;
const MAX_PDF_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_MULTIPART_BODY_BYTES = 26 * 1024 * 1024;

let runtimePromise: ReturnType<typeof createEsignRuntime> | undefined;
let esignHandler: ReturnType<typeof createEsignHandler> | undefined;

class RequestParseError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function traceStage<T>(name: string, operation: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  console.log(`[esign-api] ${name}: started`);
  try {
    const result = await operation();
    console.log(`[esign-api] ${name}: completed in ${Date.now() - startedAt}ms`);
    return result;
  } catch (error) {
    console.error(`[esign-api] ${name}: failed after ${Date.now() - startedAt}ms`);
    throw error;
  }
}

function stripFunctionPrefix(pathname: string): string {
  for (const prefix of FUNCTION_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return pathname.slice(prefix.length) || "/";
    }
  }
  return pathname;
}

function getRuntime() {
  const initialization = runtimePromise ??= traceStage("runtime initialization", createEsignRuntime);
  return traceStage("runtime availability", () => initialization);
}

async function readBoundedBytes(request: Request, maxBytes: number, code: string, message: string) {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new RequestParseError(413, code, message);
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    throw new RequestParseError(413, code, message);
  }
  return Buffer.from(bytes);
}

async function parseEdgeRequest(request: Request, pathname: string) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") {
    return { method, path: pathname, headers: request.headers };
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("multipart/form-data")) {
    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BODY_BYTES) {
      throw new RequestParseError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Upload PDFs directly to private Storage instead."
      );
    }
    const form = await request.formData();
    const body: Record<string, string> = {};
    let file: { buffer: Buffer; mimetype: string } | null = null;
    for (const [key, value] of form.entries()) {
      if (typeof value === "string") {
        body[key] = value;
      } else if (key === "file") {
        if (value.size > MAX_PDF_UPLOAD_BYTES) {
          throw new RequestParseError(413, "FILE_TOO_LARGE", "PDF uploads are limited to 25 MB");
        }
        file = {
          buffer: Buffer.from(await value.arrayBuffer()),
          mimetype: value.type || "application/octet-stream"
        };
      }
    }
    return { method, path: pathname, headers: request.headers, body, file };
  }

  const rawBody = await readBoundedBytes(
    request,
    MAX_JSON_BODY_BYTES,
    "PAYLOAD_TOO_LARGE",
    "Request body exceeds 1 MB"
  );
  if (pathname === "/api/v1/esign/webhooks/docuseal" || pathname === "/webhook") {
    return {
      method,
      path: pathname,
      headers: request.headers,
      rawBody: contentType.includes("application/json") ? rawBody : undefined
    };
  }

  let body: Record<string, unknown> = {};
  if (contentType.includes("application/json") && rawBody.byteLength > 0) {
    try {
      body = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
    } catch {
      throw new RequestParseError(400, "INVALID_JSON", "Request body must contain valid JSON");
    }
  }
  return { method, path: pathname, headers: request.headers, body };
}

Deno.serve(async (request) => {
  const allowedOrigins = new Set(parseAllowedOrigins(Deno.env.get("ESIGN_ALLOWED_ORIGINS")));
  const corsHeaders = getCorsHeaders(request.headers.get("origin"), allowedOrigins);
  const preflightResponse = createCorsPreflightResponse(request, allowedOrigins);
  if (preflightResponse) return preflightResponse;

  const pathname = stripFunctionPrefix(new URL(request.url).pathname);
  const baseHeaders = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...corsHeaders
  };

  try {
    if (request.method === "GET" && pathname === "/health") {
      const runtime = await getRuntime();
      await traceStage("health database query", () => runtime.pool.query("SELECT 1"));
      return Response.json({ status: "ok" }, { headers: baseHeaders });
    }

    const parsed = await traceStage("request conversion", () =>
      parseEdgeRequest(request, pathname)
    );
    const runtime = await getRuntime();
    if (!esignHandler) {
      esignHandler = createEsignHandler({
        ...runtime,
        adapters: { docuseal: runtime.docuseal }
      });
    }
    const handler = esignHandler;
    const result = await traceStage("eSign request handling", () => handler(parsed));
    return Response.json(result.body, {
      status: result.status,
      headers: {
        ...baseHeaders,
        ...(result.headers ?? {})
      }
    });
  } catch (error) {
    if (error instanceof RequestParseError) {
      return Response.json(
        { error: error.code, message: error.message },
        { status: error.status, headers: baseHeaders }
      );
    }
    runtimePromise = undefined;
    esignHandler = undefined;
    console.error("eSign Edge Function failed:", error);
    return Response.json(
      { error: "ESIGN_API_UNAVAILABLE", message: "The eSign API is temporarily unavailable" },
      { status: 500, headers: baseHeaders }
    );
  }
});

import serverless from "serverless-http";
import { createApp } from "../../../services/esign-api/src/app.js";
import { createCorsPreflightResponse, getCorsHeaders } from "../../../services/esign-api/src/cors.js";
import { createEsignRuntime } from "../_shared/esign-runtime.ts";

type LambdaEvent = {
  httpMethod: string;
  path: string;
  headers: Record<string, string>;
  queryStringParameters: Record<string, string> | null;
  body?: string;
  isBase64Encoded: boolean;
};

type LambdaResponse = {
  statusCode?: number;
  headers?: Record<string, string | number | string[]>;
  body?: string;
  isBase64Encoded?: boolean;
};

const FUNCTION_PREFIXES = ["/functions/v1/esign-api", "/esign-api"];
const MAX_FUNCTION_BODY_BYTES = 2 * 1024 * 1024;
let runtimePromise: ReturnType<typeof createEsignRuntime> | undefined;
let expressHandler: ReturnType<typeof serverless> | undefined;

class PayloadTooLargeError extends Error {}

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

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function toLambdaEvent(request: Request): Promise<LambdaEvent> {
  const url = new URL(request.url);
  const path = stripFunctionPrefix(url.pathname);
  const event: LambdaEvent = {
    httpMethod: request.method,
    path,
    headers: Object.fromEntries(request.headers.entries()),
    queryStringParameters: Object.fromEntries(url.searchParams.entries()),
    isBase64Encoded: false
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_FUNCTION_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.byteLength > MAX_FUNCTION_BODY_BYTES) throw new PayloadTooLargeError();
    if (body.length) {
      event.body = toBase64(body);
      event.isBase64Encoded = true;
    }
  }
  return event;
}

function toResponse(result: LambdaResponse): Response {
  const headers = new Headers();
  for (const [name, value] of Object.entries(result.headers ?? {})) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, String(item));
    } else {
      headers.set(name, String(value));
    }
  }
  headers.delete("content-length");
  headers.delete("transfer-encoding");

  const body = result.isBase64Encoded
    ? Uint8Array.from(atob(result.body ?? ""), (character) => character.charCodeAt(0))
    : result.body ?? null;
  return new Response(body, {
    status: result.statusCode ?? 200,
    headers
  });
}

Deno.serve(async (request) => {
  const allowedOrigins = new Set(
    (Deno.env.get("ESIGN_ALLOWED_ORIGINS") || "https://kdadks.com")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  );
  const corsHeaders = getCorsHeaders(request.headers.get("origin"), allowedOrigins);
  const preflightResponse = createCorsPreflightResponse(request, allowedOrigins);
  if (preflightResponse) return preflightResponse;

  const pathname = stripFunctionPrefix(new URL(request.url).pathname);
  try {
    if (request.method === "GET" && pathname === "/health") {
      const runtime = await getRuntime();
      await traceStage("health database query", () => runtime.pool.query("SELECT 1"));
      return Response.json(
        { status: "ok" },
        { headers: { "Cache-Control": "no-store", ...corsHeaders } }
      );
    }

    const event = await traceStage("request conversion", () => toLambdaEvent(request));
    const runtime = await getRuntime();
    if (!expressHandler) {
      console.log("[esign-api] Express app initialization: started");
      expressHandler = serverless(createApp({
        ...runtime,
        adapters: { docuseal: runtime.docuseal }
      }));
      console.log("[esign-api] Express app initialization: completed");
    }
    const handler = expressHandler;
    const result = await traceStage("Express request handling", () => handler(event, {}));
    return toResponse(result);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return Response.json(
        { error: "PAYLOAD_TOO_LARGE", message: "Upload PDFs directly to private Storage instead." },
        { status: 413, headers: { "Cache-Control": "no-store", ...corsHeaders } }
      );
    }
    runtimePromise = undefined;
    console.error("eSign Edge Function failed:", error);
    return Response.json(
      { error: "ESIGN_API_UNAVAILABLE", message: "The eSign API is temporarily unavailable" },
      { status: 500, headers: { "Cache-Control": "no-store", ...corsHeaders } }
    );
  }
});

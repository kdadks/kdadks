import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { runWorkersOnce } from "../../../services/esign-api/src/workers.js";
import { createEsignRuntime } from "../_shared/esign-runtime.ts";

const workerSecret = Deno.env.get("ESIGN_WORKER_SECRET") ?? "";

function authorized(value: string): boolean {
  const expected = Buffer.from(workerSecret, "utf8");
  const actual = Buffer.from(value, "utf8");
  return expected.length > 0 &&
    expected.length === actual.length &&
    timingSafeEqual(expected, actual);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405 });
  }
  if (!authorized(request.headers.get("x-esign-worker-secret") ?? "")) {
    return Response.json({ error: "WORKER_UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const runtime = await createEsignRuntime();
    await runWorkersOnce({
      ...runtime,
      docuseal: runtime.docuseal
    });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("eSign scheduled worker failed:", error);
    return Response.json({ error: "WORKER_FAILED" }, { status: 500 });
  }
});

import { createClient } from "npm:@supabase/supabase-js@2";
import { DocusealClient } from "../../../services/esign-api/src/adapters/docusealClient.js";
import { parseAllowedOrigins } from "../../../services/esign-api/src/cors.js";
import { EsignPostgresPool } from "./postgres.ts";

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required eSign secret: ${name}`);
  return value;
}

export async function createEsignRuntime() {
  const jwtSecret = required("ESIGN_JWT_SECRET");
  if (new TextEncoder().encode(jwtSecret).byteLength < 32) {
    throw new Error("ESIGN_JWT_SECRET must contain at least 32 bytes");
  }

  const supabaseUrl = required("SUPABASE_URL");
  const storageSecret = required("ESIGN_STORAGE_SECRET_KEY");
  const storageBucket = required("ESIGN_STORAGE_BUCKET");
  const pool = new EsignPostgresPool(required("ESIGN_DATABASE_URL"));
  const supabaseAdmin = createClient(supabaseUrl, storageSecret, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const storage = supabaseAdmin.storage;
  const bucketResult = await storage.getBucket(storageBucket);
  if (bucketResult.error && String(bucketResult.error.statusCode) !== "404") {
    throw new Error(`Could not inspect eSign storage bucket: ${bucketResult.error.message}`);
  }
  if (!bucketResult.data) {
    const created = await storage.createBucket(storageBucket, {
      public: false,
      fileSizeLimit: 25 * 1024 * 1024,
      allowedMimeTypes: ["application/pdf"]
    });
    if (created.error) {
      throw new Error(`Could not create private eSign storage bucket: ${created.error.message}`);
    }
  } else if (bucketResult.data.public) {
    throw new Error("The configured eSign storage bucket must be private");
  }

  const docusealApiKey = Deno.env.get("DOCUSEAL_API_KEY");
  const docusealApiBaseUrl = Deno.env.get("DOCUSEAL_API_BASE_URL");
  if (docusealApiBaseUrl && !docusealApiKey) {
    throw new Error("DOCUSEAL_API_KEY is required when DOCUSEAL_API_BASE_URL is configured");
  }
  const docuseal = docusealApiKey
    ? new DocusealClient({
      baseUrl: docusealApiBaseUrl || "https://api.docuseal.com",
      apiKey: docusealApiKey
    })
    : null;
  const config = {
    jwtSecret,
    jwtIssuer: required("ESIGN_JWT_ISSUER"),
    jwtAudience: required("ESIGN_JWT_AUDIENCE"),
    storageBucket,
    webhookSecret: Deno.env.get("ESIGN_WEBHOOK_SECRET"),
    outboxUrl: Deno.env.get("ESIGN_OUTBOX_URL"),
    outboxSecret: Deno.env.get("ESIGN_OUTBOX_SECRET"),
    allowedOrigins: parseAllowedOrigins(Deno.env.get("ESIGN_ALLOWED_ORIGINS"))
  };

  return { pool, storage, config, docuseal };
}

import { createServer } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { DocusealClient } from './adapters/docusealClient.js';
import { createApp } from './app.js';

const required = [
  'ESIGN_JWT_SECRET',
  'ESIGN_JWT_ISSUER',
  'ESIGN_JWT_AUDIENCE',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ESIGN_BUCKET'
];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  throw new Error(`Missing required eSign configuration: ${missing.join(', ')}`);
}
if (Buffer.byteLength(process.env.ESIGN_JWT_SECRET, 'utf8') < 32) {
  throw new Error('ESIGN_JWT_SECRET must contain at least 32 bytes');
}

const { Pool } = pg;
const pool = new Pool({
  max: 10,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000
});
const storage = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);
if (process.env.DOCUSEAL_API_BASE_URL && !process.env.DOCUSEAL_API_KEY) {
  throw new Error('DOCUSEAL_API_KEY is required when DOCUSEAL_API_BASE_URL is configured');
}
const adapters = process.env.DOCUSEAL_API_KEY
  ? {
    docuseal: new DocusealClient({
      baseUrl: process.env.DOCUSEAL_API_BASE_URL ?? 'https://api.docuseal.com',
      apiKey: process.env.DOCUSEAL_API_KEY
    })
  }
  : null;
const app = createApp({
  pool,
  storage,
  adapters,
  config: {
    jwtSecret: process.env.ESIGN_JWT_SECRET,
    jwtIssuer: process.env.ESIGN_JWT_ISSUER,
    jwtAudience: process.env.ESIGN_JWT_AUDIENCE,
    storageBucket: process.env.SUPABASE_ESIGN_BUCKET,
    allowedOrigins: (process.env.ESIGN_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  }
});
const server = createServer(app);
const port = Number(process.env.PORT ?? 8080);

server.listen(port, '0.0.0.0', () => {
  console.log(`eSign API listening on port ${port}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down eSign API`);
  server.close(async (error) => {
    if (error) {
      console.error('Failed to close eSign HTTP server:', error);
      process.exitCode = 1;
    }
    await pool.end();
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

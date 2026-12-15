import { Buffer } from 'node:buffer';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { createEsignHandler, httpError, refreshDocusealStatus } from './core.js';

export { refreshDocusealStatus };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 }
});

function getGatewayBody(event) {
  const body = typeof event.body === 'string' ? event.body : '';
  return Buffer.from(body, event.isBase64Encoded ? 'base64' : 'utf8');
}

export function parseGatewayJsonBody(event) {
  const body = getGatewayBody(event);
  if (body.byteLength > 1024 * 1024) {
    throw httpError(413, 'PAYLOAD_TOO_LARGE', 'JSON request body exceeds 1 MB');
  }
  if (!body.byteLength) return {};
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw httpError(400, 'INVALID_JSON', 'Request body must contain valid JSON');
  }
}

export function parseGatewayRawBody(event) {
  const body = getGatewayBody(event);
  if (body.byteLength > 1024 * 1024) {
    throw httpError(413, 'PAYLOAD_TOO_LARGE', 'Webhook body exceeds 1 MB');
  }
  return body;
}

/**
 * @param {{
 *   pool: any,
 *   storage: any,
 *   config: any,
 *   adapters?: { docuseal?: import('./adapters/docusealClient.js').DocusealClient | null } | null
 * }} options
 */
export function createApp({ pool, storage, config, adapters = null }) {
  const app = express();
  const handleRequest = createEsignHandler({ pool, storage, config, adapters });
  const allowedOrigins = new Set(config.allowedOrigins ?? []);
  const parseExpressJson = express.json({ limit: '1mb' });
  const parseExpressWebhook = express.raw({ type: 'application/json', limit: '1mb' });

  const parseJsonBody = (req, res, next) => {
    const event = req.apiGateway?.event;
    if (!event) return parseExpressJson(req, res, next);
    if (!req.is('application/json')) return next();
    try {
      req.body = parseGatewayJsonBody(event);
      next();
    } catch (error) {
      next(error);
    }
  };

  const parseWebhookBody = (req, res, next) => {
    const event = req.apiGateway?.event;
    if (!event) return parseExpressWebhook(req, res, next);
    if (!req.is('application/json')) return next();
    try {
      req.body = parseGatewayRawBody(event);
      next();
    } catch (error) {
      next(error);
    }
  };

  const dispatch = async (req, res, next) => {
    try {
      const result = await handleRequest({
        method: req.method,
        path: req.path,
        headers: req.headers,
        body: Buffer.isBuffer(req.body) ? undefined : req.body,
        rawBody: Buffer.isBuffer(req.body) ? req.body : undefined,
        file: req.file ?? null
      });
      if (result.headers) {
        for (const [key, value] of Object.entries(result.headers)) {
          res.set(key, value);
        }
      }
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  };

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && allowedOrigins.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, apikey');
      res.set('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      if (!origin || !allowedOrigins.has(origin)) {
        res.status(403).end();
        return;
      }
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(helmet());
  app.post(['/api/v1/esign/webhooks/docuseal', '/webhook'], parseWebhookBody, dispatch);
  app.use(parseJsonBody);
  app.post(
    ['/api/v1/esign/signing-requests', '/api/v1/esign/documents'],
    upload.single('file'),
    dispatch
  );
  app.use(dispatch);

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      res.status(tooLarge ? 413 : 400).json({
        error: tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD',
        message: tooLarge ? 'PDF uploads are limited to 25 MB' : 'The upload could not be accepted'
      });
      return;
    }
    if (error.status) {
      res.status(error.status).json({ error: error.code, message: error.message });
      return;
    }
    console.error('eSign API request failed:', error);
    res.status(500).json({ error: 'INTERNAL_ERROR', message: 'The request could not be completed' });
  });

  return app;
}

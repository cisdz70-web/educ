import http from 'node:http';
import express from 'express';
import * as dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiApp, type WorkerBindings } from './src/api/app.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = 3000;

const apiApp = createApiApp();

function readRawBody(req: express.Request, maxBytes = 1024 * 1024): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      resolve(new Uint8Array(Buffer.concat(chunks)));
    });
    req.on('error', reject);
  });
}

// Forward /api/* requests to the Cloudflare Workers Hono app during local preview
app.use('/api', async (req, res) => {
  try {
    const protocol =
      (typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0].trim()
        : req.protocol) || 'http';
    const host = req.headers.host || `localhost:${PORT}`;
    const targetUrl = new URL(req.originalUrl, `${protocol}://${host}`).toString();

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else {
        headers.set(key, value);
      }
    }

    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const rawBody = hasBody ? await readRawBody(req) : undefined;
    const webRequest = new Request(targetUrl, {
      method: req.method,
      headers,
      body: hasBody && rawBody && rawBody.byteLength > 0 ? (rawBody as unknown as BodyInit) : undefined,
    });

    const envBindings: WorkerBindings = {
      NEON_HOST: process.env.NEON_HOST,
      NEON_DB_NAME: process.env.NEON_DB_NAME,
      NEON_USER: process.env.NEON_USER,
      NEON_PASSWORD: process.env.NEON_PASSWORD,
      DATABASE_URL: process.env.DATABASE_URL,
      SQL_HOST: process.env.SQL_HOST,
      SQL_USER: process.env.SQL_USER,
      SQL_PASSWORD: process.env.SQL_PASSWORD,
      SQL_DB_NAME: process.env.SQL_DB_NAME,
      ADMIN_PASSCODE: process.env.ADMIN_PASSCODE,
      SESSION_SECRET: process.env.SESSION_SECRET,
      ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    };

    const webResponse = await apiApp.fetch(webRequest, envBindings);
    res.status(webResponse.status);

    const setCookies =
      typeof (webResponse.headers as any).getSetCookie === 'function'
        ? ((webResponse.headers as any).getSetCookie() as string[])
        : [];
    if (setCookies.length > 0) {
      res.setHeader('set-cookie', setCookies);
    }

    webResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return;
      res.setHeader(key, value);
    });

    const resBuffer = Buffer.from(await webResponse.arrayBuffer());
    res.send(resBuffer);
  } catch (error) {
    console.error('Local API bridge error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'تعذر تنفيذ الطلب.' });
    }
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

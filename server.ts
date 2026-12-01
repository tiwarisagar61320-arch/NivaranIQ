import cors from 'cors';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './server/db.ts';
import apiRouter from './server/routes.ts';
import { seedIfEmpty } from './server/seed.ts';

async function startServer() {
  initDatabase();
  seedIfEmpty();

  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);

  // Explicit CORS allowlist (never wildcard '*' or open suffix on authenticated endpoints)
  const configuredOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const allowedOrigins = new Set([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    ...(process.env.APP_URL ? [process.env.APP_URL.trim().replace(/\/$/, '')] : []),
    ...configuredOrigins,
  ]);

  app.use((req, res, next) => {
    const host = req.get('host');
    const sameOriginHttps = host ? `https://${host}` : '';
    const sameOriginHttp = host ? `http://${host}` : '';

    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/$/, '');
        if (
          allowedOrigins.has(normalized) ||
          normalized === sameOriginHttps ||
          normalized === sameOriginHttp
        ) {
          callback(null, true);
        } else {
          callback(new Error('Origin not permitted by CORS policy'));
        }
      },
      credentials: false,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })(req, res, next);
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'NivaranIQ API', mode: 'synthetic-demo' });
  });

  app.use('/api', apiRouter);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  // Global error handler returning sanitized JSON without stack traces
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message.includes('CORS')) {
      res.status(403).json({ error: 'Cross-origin request blocked by CORS policy.' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[NivaranIQ] Full-stack server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NivaranIQ server:', err);
  process.exit(1);
});

import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { registerApiRoutes } from './server/routes.ts';
import { getDb, initDatabaseBackend } from './server/database.ts';
import { closeMysqlPool } from './server/mysqlSync.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  // Initialize local SQLite cache synchronously so routes and port 3000 bind immediately
  getDb();

  const app = express();
  const httpServer = http.createServer(app);
  const port = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(__dirname, 'dist');
  const assetsDir = path.resolve(__dirname, 'src', 'assets');
  const isDev =
    process.argv.includes('--dev') ||
    (!fs.existsSync(path.join(distDir, 'index.html')) && process.env.NODE_ENV !== 'production');

  registerApiRoutes(app);

  if (isDev || !fs.existsSync(path.join(distDir, 'index.html'))) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(assetsDir)) {
      app.use('/src/assets', express.static(assetsDir));
    }
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  let shuttingDown = false;
  const handleShutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    httpServer.close();
    await closeMysqlPool();
    process.exit(0);
  };
  process.on('SIGTERM', () => {
    void handleShutdown();
  });
  process.on('SIGINT', () => {
    void handleShutdown();
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on port ${port}`);
    // Initialize server vault/backend asynchronously (Firestore is primary store DB)
    void initDatabaseBackend().catch((err) => {
      console.error('Background database initialization failed:', err);
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import apiRouter from './src/server/routes/api';
import { createServer as createViteServer } from 'vite';
import { config } from './src/server/config';
import { filenameMap } from './src/server/middlewares/upload';
import { load } from './src/server/services/db';

async function startServer() {
  // Trigger initial database load & self-healing at startup
  try {
    load();
    console.log('Database loaded and verified on startup.');
  } catch (err) {
    console.error('Failed to load/verify database on startup:', err);
  }

  const app = express();

  // Basic Middlewares
  app.use(cors({
    origin: true,
    credentials: true,
  }));
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));
  app.use(cookieParser());

  // Health check endpoint — keeps Render free tier alive via UptimeRobot
  app.get('/healthz', (req, res) => {
    res.status(200).json({ status: 'ok', time: new Date().toISOString() });
  });

  // API Routes MUST go first before Vite asset handlers
  app.use('/api', apiRouter);

  // Serve uploads with correct filename headers
  app.use('/uploads', (req, res, next) => {
    const diskName = path.basename(req.path);
    const original = filenameMap[diskName];
    if (original) {
      const encoded = encodeURIComponent(original);
      res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encoded}`);
    }
    next();
  }, express.static(config.UPLOADS_DIR));

  // Vite Integration depending on environment
  if (process.env.NODE_ENV !== 'production') {
    console.log('Starting full-stack server in DEVELOPMENT mode with Vite HMR...');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    console.log('Starting full-stack server in PRODUCTION mode...');
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Error handling middleware for all routes
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Express global error handler caught error:', err);
    if (res.headersSent) {
      return next(err);
    }
    return res.status(err.status || 500).json({
      error: err.message || 'حدث خطأ داخلي في الخادم.',
    });
  });

  app.listen(config.PORT, '0.0.0.0', () => {
    console.log(`Treasury Server running at http://localhost:${config.PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start full-stack server:', err);
});

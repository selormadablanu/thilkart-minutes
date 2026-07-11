import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import authRoutes from './modules/auth/auth.routes';
import adminStoreRoutes from './modules/admin/stores.routes';
import adminCatalogueRoutes from './modules/admin/catalogue.routes';
import adminOrderRoutes from './modules/admin/orders.routes';
import adminRoleRoutes from './modules/admin/roles.routes';

dotenv.config();

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/admin/stores', adminStoreRoutes);
  app.use('/api/admin/catalogue', adminCatalogueRoutes);
  app.use('/api/admin/orders', adminOrderRoutes);
  app.use('/api/admin/roles', adminRoleRoutes);

  // Centralized error handler — never leak stack traces in production.
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(500).json({
      error: 'internal_server_error',
      ...(process.env.NODE_ENV !== 'production' ? { message: err.message } : {}),
    });
  });

  return app;
}

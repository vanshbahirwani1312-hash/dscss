import http from 'http';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { Server as SocketServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { errorHandler } from './middleware/error.middleware';
import { secureUpload } from './middleware/upload.middleware';
import { authenticate } from './middleware/auth.middleware';
import { bindNotificationSocket } from './services/notification.service';
import authRoutes from './routes/auth.routes';
import marketplaceRoutes from './routes/marketplace.routes';
import bookingRoutes from './routes/booking.routes';
import paymentRoutes, { razorpayWebhookHandler } from './routes/payment.routes';
import chatRoutes from './routes/chat.routes';
import adminRoutes from './routes/admin.routes';
import aiRoutes from './routes/ai.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', apiLimiter);

  app.post(
    '/api/webhooks/razorpay',
    express.json({
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    }),
    razorpayWebhookHandler
  );

  app.use(express.json({ limit: '5mb' }));
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'disconnected' });
    }
  });

  app.post('/api/upload', authenticate, secureUpload.single('file'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }
    res.status(201).json({
      success: true,
      data: {
        url: `/uploads/${req.file.filename}`,
        filename: req.file.filename,
        mimetype: req.file.mimetype,
      },
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/marketplace', marketplaceRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/ai', aiRoutes);

  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  const app = createApp();
  const server = http.createServer(app);
  const io = new SocketServer(server, {
    cors: {
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Unauthorized'));
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as { userId: string; role: string };
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user.userId}`);
    if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
      socket.join('role:ADMIN');
    }
    socket.on('conversation:join', (conversationId: string) => {
      socket.join(`convo:${conversationId}`);
    });
    socket.on('message:sent', (payload: { conversationId: string; message: unknown }) => {
      socket.to(`convo:${payload.conversationId}`).emit('message:received', payload.message);
    });
  });

  bindNotificationSocket(io);

  server.listen(env.PORT, () => {
    console.log(`SevaSetu Backend API running on http://localhost:${env.PORT}`);
  });
}

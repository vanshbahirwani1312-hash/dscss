import { UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';
import { Server as SocketServer } from 'socket.io';

let ioInstance: SocketServer | null = null;

export function bindNotificationSocket(io: SocketServer) {
  ioInstance = io;
}

export async function createNotification(params: {
  userId?: string;
  targetRole?: UserRole;
  type: string;
  title: string;
  description: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}) {
  const notif = await prisma.notification.create({
    data: {
      userId: params.userId,
      targetRole: params.targetRole,
      type: params.type,
      title: params.title,
      description: params.description,
      entityType: params.entityType,
      entityId: params.entityId,
      metadata: params.metadata ? (params.metadata as any) : undefined,
    },
  });

  if (ioInstance) {
    if (params.userId) {
      ioInstance.to(`user:${params.userId}`).emit('notification:new', notif);
    }
    if (params.targetRole === UserRole.ADMIN || params.targetRole === UserRole.SUPER_ADMIN) {
      ioInstance.to('role:ADMIN').emit('notification:new', notif);
    }
  }

  return notif;
}

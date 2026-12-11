import { prisma } from '../config/prisma';

export async function logAudit(params: {
  actorId?: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId,
        details: params.details ? (params.details as any) : undefined,
        ipAddress: params.ipAddress,
      },
    });
  } catch (err) {
    console.error('[AUDIT_LOG_FAILURE]', err);
  }
}

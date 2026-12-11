import { Router } from 'express';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';

const router = Router();

router.get('/conversations', authenticate, async (req, res, next) => {
  try {
    const { userId, role } = req.user!;
    const isAdmin = role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;

    const conversations = await prisma.conversation.findMany({
      where: isAdmin
        ? {}
        : {
            OR: [{ participantA: userId }, { participantB: userId }],
          },
      include: {
        booking: { select: { bookingCode: true, status: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { lastMessageAt: 'desc' },
    });

    const userIds = Array.from(
      new Set(conversations.flatMap((c) => [c.participantA, c.participantB]).filter(Boolean))
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, role: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const enriched = conversations.map((c) => {
      const otherId = c.participantA === userId ? c.participantB : c.participantA;
      return {
        ...c,
        participantAUser: userMap.get(c.participantA) || null,
        participantBUser: userMap.get(c.participantB) || null,
        otherParticipant: userMap.get(otherId) || null,
      };
    });

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({
      recipientId: z.string().min(2),
      bookingId: z.string().uuid().optional(),
      subject: z.string().optional(),
    });
    const { recipientId, bookingId, subject } = schema.parse(req.body);
    const senderId = req.user!.userId;

    if (bookingId) {
      const existingByBooking = await prisma.conversation.findUnique({ where: { bookingId } });
      if (existingByBooking) {
        return res.json({ success: true, data: existingByBooking });
      }
    }

    const existing = await prisma.conversation.findFirst({
      where: {
        OR: [
          { participantA: senderId, participantB: recipientId },
          { participantA: recipientId, participantB: senderId },
        ],
      },
    });
    if (existing) {
      return res.json({ success: true, data: existing });
    }

    const created = await prisma.conversation.create({
      data: {
        participantA: senderId,
        participantB: recipientId,
        bookingId: bookingId || null,
        subject: subject || 'Service Inquiry',
      },
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id/messages', authenticate, async (req, res, next) => {
  try {
    const convo = await prisma.conversation.findUnique({ where: { id: req.params.id } });
    if (!convo) throw new AppError('Conversation not found', 404);

    const { userId, role } = req.user!;
    const isAdmin = role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
    if (!isAdmin && convo.participantA !== userId && convo.participantB !== userId) {
      throw new AppError('Access denied to this conversation', 403);
    }

    await prisma.message.updateMany({
      where: { conversationId: convo.id, senderId: { not: userId }, isRead: false },
      data: { isRead: true },
    });

    const messages = await prisma.message.findMany({
      where: { conversationId: convo.id },
      include: { sender: { select: { id: true, fullName: true, role: true } } },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ success: true, data: messages });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations/:id/messages', authenticate, async (req, res, next) => {
  try {
    const convo = await prisma.conversation.findUnique({ where: { id: req.params.id } });
    if (!convo) throw new AppError('Conversation not found', 404);

    const { userId, role } = req.user!;
    const isAdmin = role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
    if (!isAdmin && convo.participantA !== userId && convo.participantB !== userId) {
      throw new AppError('Access denied', 403);
    }

    const schema = z.object({
      body: z.string().min(1).max(4000),
      attachmentUrl: z.string().optional(),
      attachmentType: z.enum(['IMAGE', 'PDF']).optional(),
    });
    const { body, attachmentUrl, attachmentType } = schema.parse(req.body);

    const msg = await prisma.message.create({
      data: {
        conversationId: convo.id,
        senderId: userId,
        body,
        attachmentUrl,
        attachmentType,
      },
      include: { sender: { select: { id: true, fullName: true, role: true } } },
    });

    await prisma.conversation.update({
      where: { id: convo.id },
      data: { lastMessageAt: new Date() },
    });

    res.status(201).json({ success: true, data: msg });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', authenticate, async (req, res, next) => {
  try {
    const { userId, role } = req.user!;
    const isAdmin = role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;

    const notifications = await prisma.notification.findMany({
      where: isAdmin
        ? { OR: [{ userId }, { targetRole: UserRole.ADMIN }, { targetRole: UserRole.SUPER_ADMIN }] }
        : { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ success: true, data: notifications });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/read-all', authenticate, async (req, res, next) => {
  try {
    const { userId, role } = req.user!;
    const isAdmin = role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;

    await prisma.notification.updateMany({
      where: isAdmin
        ? { isRead: false, OR: [{ userId }, { targetRole: UserRole.ADMIN }] }
        : { isRead: false, userId },
      data: { isRead: true },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;

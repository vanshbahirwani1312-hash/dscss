import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { UserRole, PaymentStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  createRazorpayOrder,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
  initiateRazorpayRefund,
} from '../services/razorpay.service';
import { createNotification } from '../services/notification.service';
import { logAudit } from '../services/audit.service';

const router = Router();

async function settleCapturedPayment(params: {
  bookingId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature?: string;
  webhookVerified: boolean;
}) {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: params.bookingId },
      include: { customer: { include: { user: true } }, provider: true },
    });
    if (!booking) throw new AppError('Booking not found', 404);

    if (booking.paymentStatus === PaymentStatus.CAPTURED) {
      return booking;
    }

    await tx.payment.updateMany({
      where: { razorpayOrderId: params.razorpayOrderId },
      data: {
        razorpayPaymentId: params.razorpayPaymentId,
        ...(params.razorpaySignature ? { razorpaySignature: params.razorpaySignature } : {}),
        status: PaymentStatus.CAPTURED,
        webhookVerified: params.webhookVerified,
      },
    });

    const updatedBooking = await tx.booking.update({
      where: { id: booking.id },
      data: { paymentStatus: PaymentStatus.CAPTURED },
    });

    await tx.invoice.updateMany({
      where: { bookingId: booking.id },
      data: { paymentStatus: PaymentStatus.CAPTURED, paidAt: new Date() },
    });

    const totalPlatformEarned =
      Number(booking.providerCommission) + Number(booking.customerPlatformFee);

    await tx.platformCommission.upsert({
      where: { bookingId: booking.id },
      update: {},
      create: {
        bookingId: booking.id,
        providerCommission: booking.providerCommission,
        customerPlatformFee: booking.customerPlatformFee,
        totalPlatformEarned,
        status: 'COLLECTED',
      },
    });

    await tx.provider.update({
      where: { id: booking.providerId },
      data: {
        totalEarnings: { increment: booking.providerNetPayout },
        pendingPayout: { increment: booking.providerNetPayout },
      },
    });

    await createNotification({
      userId: booking.provider.userId,
      type: 'PAYMENT_RECEIVED',
      title: `Payment Received for ${booking.bookingCode}`,
      description: `Customer paid ₹${booking.totalCustomerPay}. Net payout ₹${booking.providerNetPayout} queued.`,
      entityType: 'BOOKING',
      entityId: booking.id,
    });

    await createNotification({
      targetRole: UserRole.ADMIN,
      type: 'PAYMENT_CAPTURED',
      title: `Payment Captured (${booking.bookingCode})`,
      description: `Amount: ₹${booking.totalCustomerPay} | Commission: ₹${totalPlatformEarned} | Razorpay ID: ${params.razorpayPaymentId}`,
      entityType: 'BOOKING',
      entityId: booking.id,
    });

    return updatedBooking;
  });
}

router.post('/razorpay/order', authenticate, authorize(UserRole.CUSTOMER), async (req, res, next) => {
  try {
    const schema = z.object({ bookingId: z.string().uuid() });
    const { bookingId } = schema.parse(req.body);

    const customer = await prisma.customer.findUnique({ where: { userId: req.user!.userId } });
    const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking || !customer || booking.customerId !== customer.id) {
      throw new AppError('Booking not found', 404);
    }
    if (booking.paymentStatus === PaymentStatus.CAPTURED) {
      throw new AppError('This booking has already been paid.', 400);
    }

    const order = await createRazorpayOrder({
      amountInr: Number(booking.totalCustomerPay),
      receipt: booking.bookingCode,
      notes: {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        customerId: customer.id,
      },
    });

    await prisma.payment.create({
      data: {
        bookingId: booking.id,
        customerId: customer.id,
        razorpayOrderId: order.orderId,
        amount: booking.totalCustomerPay,
        currency: 'INR',
        status: PaymentStatus.ORDER_CREATED,
      },
    });

    await prisma.booking.update({
      where: { id: booking.id },
      data: { paymentStatus: PaymentStatus.ORDER_CREATED },
    });

    res.json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
});

router.post('/razorpay/verify', authenticate, authorize(UserRole.CUSTOMER), async (req, res, next) => {
  try {
    const schema = z.object({
      bookingId: z.string().uuid(),
      razorpay_order_id: z.string(),
      razorpay_payment_id: z.string(),
      razorpay_signature: z.string(),
    });
    const body = schema.parse(req.body);

    const isValid = verifyRazorpayCheckoutSignature({
      razorpayOrderId: body.razorpay_order_id,
      razorpayPaymentId: body.razorpay_payment_id,
      razorpaySignature: body.razorpay_signature,
    });

    if (!isValid) {
      throw new AppError('Razorpay payment signature verification failed.', 400);
    }

    const booking = await settleCapturedPayment({
      bookingId: body.bookingId,
      razorpayOrderId: body.razorpay_order_id,
      razorpayPaymentId: body.razorpay_payment_id,
      razorpaySignature: body.razorpay_signature,
      webhookVerified: false,
    });

    res.json({ success: true, message: 'Payment verified and recorded', data: booking });
  } catch (err) {
    next(err);
  }
});

export async function razorpayWebhookHandler(req: Request, res: Response) {
  try {
    const signature = req.headers['x-razorpay-signature'] as string;
    const rawBody = (req as any).rawBody as string;

    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
    }

    const event = JSON.parse(rawBody);
    if (event.event === 'payment.captured') {
      const paymentEntity = event.payload?.payment?.entity;
      const orderId = paymentEntity?.order_id;
      const paymentId = paymentEntity?.id;
      const bookingId = paymentEntity?.notes?.bookingId;

      if (orderId && paymentId && bookingId) {
        await settleCapturedPayment({
          bookingId,
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          webhookVerified: true,
        });
      }
    }

    return res.json({ status: 'ok' });
  } catch (err) {
    console.error('[RAZORPAY_WEBHOOK_ERROR]', err);
    return res.status(500).json({ success: false });
  }
}

router.post('/refund', authenticate, authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const schema = z.object({
      paymentId: z.string().uuid(),
      amountInr: z.number().positive(),
      reason: z.string().min(5),
    });
    const { paymentId, amountInr, reason } = schema.parse(req.body);

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { booking: true },
    });
    if (!payment || !payment.razorpayPaymentId) {
      throw new AppError('Captured Razorpay payment not found', 404);
    }

    const rzpRefund = await initiateRazorpayRefund(payment.razorpayPaymentId, amountInr, {
      bookingCode: payment.booking.bookingCode,
      reason,
    });

    const refundRecord = await prisma.$transaction(async (tx) => {
      const r = await tx.refund.create({
        data: {
          paymentId: payment.id,
          bookingId: payment.bookingId,
          razorpayRefundId: rzpRefund.id,
          amount: amountInr,
          reason,
          status: 'PROCESSED',
          processedById: req.user!.userId,
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.REFUNDED },
      });

      await tx.booking.update({
        where: { id: payment.bookingId },
        data: { status: 'REFUNDED', paymentStatus: PaymentStatus.REFUNDED },
      });

      await tx.platformCommission.updateMany({
        where: { bookingId: payment.bookingId },
        data: { status: 'REFUNDED' },
      });

      return r;
    });

    await logAudit({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'REFUND_ISSUED',
      targetType: 'PAYMENT',
      targetId: payment.id,
      details: { amountInr, reason, razorpayRefundId: rzpRefund.id },
    });

    res.json({ success: true, data: refundRecord });
  } catch (err) {
    next(err);
  }
});

router.get('/invoices', authenticate, async (req, res, next) => {
  try {
    const { role, userId } = req.user!;
    let whereClause: any = {};
    if (role === UserRole.CUSTOMER) {
      const c = await prisma.customer.findUnique({ where: { userId } });
      whereClause = { customerId: c?.id || 'none' };
    } else if (role === UserRole.PROVIDER) {
      const p = await prisma.provider.findUnique({ where: { userId } });
      whereClause = { providerId: p?.id || 'none' };
    }

    const invoices = await prisma.invoice.findMany({
      where: whereClause,
      include: {
        booking: { select: { bookingCode: true, scheduledDate: true } },
        provider: { select: { businessName: true, gstin: true, city: true } },
        customer: { include: { user: { select: { fullName: true, phone: true } } } },
      },
      orderBy: { issuedAt: 'desc' },
    });
    res.json({ success: true, data: invoices });
  } catch (err) {
    next(err);
  }
});

export default router;

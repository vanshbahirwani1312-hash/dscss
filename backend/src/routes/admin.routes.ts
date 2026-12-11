import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import {
  UserRole,
  AccountStatus,
  ProviderApprovalStatus,
  CommissionMode,
} from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import { createNotification } from '../services/notification.service';
import { logAudit } from '../services/audit.service';

const router = Router();
router.use(authenticate, authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN));

router.get('/overview', async (_req, res, next) => {
  try {
    const [
      totalCustomers,
      totalProviders,
      activeProviders,
      pendingProviders,
      totalBookings,
      pendingBookings,
      confirmedBookings,
      ongoingBookings,
      completedBookings,
      cancelledBookings,
      openComplaints,
      paymentAgg,
      commissionAgg,
      payoutAgg,
      recentBookings,
    ] = await Promise.all([
      prisma.customer.count(),
      prisma.provider.count(),
      prisma.provider.count({ where: { approvalStatus: ProviderApprovalStatus.APPROVED } }),
      prisma.provider.count({ where: { approvalStatus: ProviderApprovalStatus.PENDING } }),
      prisma.booking.count(),
      prisma.booking.count({ where: { status: { in: ['REQUEST_RECEIVED', 'AWAITING_PROVIDER'] } } }),
      prisma.booking.count({ where: { status: { in: ['ACCEPTED', 'CONFIRMED'] } } }),
      prisma.booking.count({ where: { status: 'IN_PROGRESS' } }),
      prisma.booking.count({ where: { status: 'COMPLETED' } }),
      prisma.booking.count({ where: { status: 'CANCELLED' } }),
      prisma.complaint.count({ where: { status: { in: ['OPEN', 'IN_REVIEW'] } } }),
      prisma.payment.aggregate({ where: { status: 'CAPTURED' }, _sum: { amount: true } }),
      prisma.platformCommission.aggregate({ where: { status: 'COLLECTED' }, _sum: { totalPlatformEarned: true } }),
      prisma.provider.aggregate({ _sum: { pendingPayout: true, totalEarnings: true } }),
      prisma.booking.findMany({
        take: 15,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { include: { user: { select: { fullName: true } } } },
          provider: { select: { businessName: true, city: true } },
          providerService: { select: { title: true } },
        },
      }),
    ]);

    res.json({
      success: true,
      data: {
        totalCustomers,
        totalProviders,
        activeProviders,
        pendingProviders,
        totalBookings,
        pendingBookings,
        confirmedBookings,
        ongoingBookings,
        completedBookings,
        cancelledBookings,
        openComplaints,
        totalCustomerPayments: Number(paymentAgg._sum.amount || 0),
        totalCommissionEarned: Number(commissionAgg._sum.totalPlatformEarned || 0),
        pendingProviderPayouts: Number(payoutAgg._sum.pendingPayout || 0),
        totalProviderEarnings: Number(payoutAgg._sum.totalEarnings || 0),
        recentBookings,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/providers', async (req, res, next) => {
  try {
    const { status } = req.query;
    const providers = await prisma.provider.findMany({
      where: status ? { approvalStatus: status as ProviderApprovalStatus } : {},
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, status: true, createdAt: true } },
        services: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: providers });
  } catch (err) {
    next(err);
  }
});

router.patch('/providers/:id/approval', async (req, res, next) => {
  try {
    const schema = z.object({
      approvalStatus: z.enum(['APPROVED', 'REJECTED', 'MORE_INFO_REQUIRED', 'SUSPENDED']),
      rejectionReason: z.string().optional(),
      approveAllServices: z.boolean().default(true),
    });
    const { approvalStatus, rejectionReason, approveAllServices } = schema.parse(req.body);

    const provider = await prisma.provider.update({
      where: { id: req.params.id },
      data: {
        approvalStatus: approvalStatus as ProviderApprovalStatus,
        rejectionReason: rejectionReason || null,
        verifiedAt: approvalStatus === 'APPROVED' ? new Date() : null,
        verifiedByAdminId: req.user!.userId,
      },
    });

    if (approvalStatus === 'APPROVED' && approveAllServices) {
      await prisma.providerService.updateMany({
        where: { providerId: provider.id },
        data: { isApproved: true },
      });
    }

    await createNotification({
      userId: provider.userId,
      type: `PROVIDER_${approvalStatus}`,
      title: `Provider Account ${approvalStatus}`,
      description:
        approvalStatus === 'APPROVED'
          ? 'Your business profile is verified and live in the SevaSetu Marketplace!'
          : `Status updated to ${approvalStatus}. ${rejectionReason || ''}`,
      entityType: 'PROVIDER',
      entityId: provider.id,
    });

    await logAudit({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: `PROVIDER_${approvalStatus}`,
      targetType: 'PROVIDER',
      targetId: provider.id,
      details: { rejectionReason },
    });

    res.json({ success: true, data: provider });
  } catch (err) {
    next(err);
  }
});

router.get('/provider-services', async (_req, res, next) => {
  try {
    const services = await prisma.providerService.findMany({
      include: {
        category: { select: { id: true, name: true } },
        provider: {
          select: {
            id: true,
            businessName: true,
            city: true,
            approvalStatus: true,
            user: { select: { fullName: true, phone: true } },
          },
        },
      },
      orderBy: [{ isApproved: 'asc' }, { createdAt: 'desc' }],
    });
    res.json({ success: true, data: services });
  } catch (err) {
    next(err);
  }
});

router.patch('/provider-services/:id', async (req, res, next) => {
  try {
    const schema = z.object({
      isApproved: z.boolean().optional(),
      isActive: z.boolean().optional(),
    });
    const updates = schema.parse(req.body);
    const updated = await prisma.providerService.update({
      where: { id: req.params.id },
      data: updates,
      include: { provider: true },
    });

    await createNotification({
      userId: updated.provider.userId,
      type: updates.isApproved ? 'SERVICE_APPROVED' : 'SERVICE_REJECTED',
      title: updates.isApproved ? `Service Approved: ${updated.title}` : `Service Updated: ${updated.title}`,
      description: updates.isApproved
        ? `Your listing "${updated.title}" is now approved and live in SevaSetu Marketplace.`
        : `Your listing "${updated.title}" was marked ${updates.isActive === false ? 'rejected/hidden' : 'pending'} by Admin.`,
      entityType: 'PROVIDER_SERVICE',
      entityId: updated.id,
    });

    await logAudit({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: updates.isApproved ? 'SERVICE_APPROVED' : 'SERVICE_REJECTED',
      targetType: 'PROVIDER_SERVICE',
      targetId: updated.id,
      details: updates,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/categories', async (_req, res, next) => {
  try {
    const categories = await prisma.serviceCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    res.json({ success: true, data: categories });
  } catch (err) {
    next(err);
  }
});

router.post('/categories', async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2),
      slug: z.string().trim().optional(),
      description: z.string().trim().optional(),
      icon: z.string().trim().optional(),
    });
    const data = schema.parse(req.body);
    const slug = (
      data.slug && data.slug.length >= 2
        ? data.slug
        : data.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')
    ).toLowerCase();

    const existing = await prisma.serviceCategory.findFirst({
      where: { OR: [{ slug }, { name: { equals: data.name, mode: 'insensitive' } }] },
    });
    if (existing) {
      throw new AppError('A category with this name or slug already exists.', 409);
    }

    const cat = await prisma.serviceCategory.create({
      data: {
        name: data.name,
        slug,
        description: data.description || null,
        icon: data.icon || 'wrench',
        isActive: true,
      },
    });
    res.status(201).json({ success: true, data: cat });
  } catch (err) {
    next(err);
  }
});

router.patch('/categories/:id', async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).optional(),
      description: z.string().trim().optional(),
      isActive: z.boolean().optional(),
    });
    const updates = schema.parse(req.body);
    const updated = await prisma.serviceCategory.update({
      where: { id: req.params.id },
      data: updates,
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/commission-policies', async (_req, res, next) => {
  try {
    const policies = await prisma.commissionPolicy.findMany({
      include: { category: { select: { id: true, name: true } } },
    });
    res.json({ success: true, data: policies });
  } catch (err) {
    next(err);
  }
});

router.put('/commission-policies', authorize(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const schema = z.object({
      categoryId: z.string().uuid().nullable().optional(),
      mode: z.enum(['PROVIDER_PERCENT', 'CUSTOMER_FEE', 'BOTH', 'FIXED_FEE']),
      providerPercent: z.coerce.number().min(0).max(50),
      customerPlatformFee: z.coerce.number().min(0).max(5000),
      fixedFee: z.coerce.number().min(0).max(10000).default(0),
    });
    const d = schema.parse(req.body);

    const existing = await prisma.commissionPolicy.findFirst({
      where: { categoryId: d.categoryId || null },
    });

    const policy = existing
      ? await prisma.commissionPolicy.update({
          where: { id: existing.id },
          data: {
            mode: d.mode as CommissionMode,
            providerPercent: d.providerPercent,
            customerPlatformFee: d.customerPlatformFee,
            fixedFee: d.fixedFee,
          },
        })
      : await prisma.commissionPolicy.create({
          data: {
            categoryId: d.categoryId || null,
            mode: d.mode as CommissionMode,
            providerPercent: d.providerPercent,
            customerPlatformFee: d.customerPlatformFee,
            fixedFee: d.fixedFee,
          },
        });

    await logAudit({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'COMMISSION_POLICY_UPDATED',
      targetType: 'COMMISSION_POLICY',
      targetId: policy.id,
      details: d,
    });

    res.json({ success: true, data: policy });
  } catch (err) {
    next(err);
  }
});

router.post('/settlements', authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN), async (req, res, next) => {
  try {
    const schema = z.object({
      providerId: z.string().uuid(),
      amount: z.number().positive(),
      utrReference: z.string().min(4),
    });
    const { providerId, amount, utrReference } = schema.parse(req.body);

    const provider = await prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new AppError('Provider not found', 404);
    if (Number(provider.pendingPayout) < amount) {
      throw new AppError('Settlement amount exceeds provider pending payout balance', 400);
    }

    const settlement = await prisma.$transaction(async (tx) => {
      const s = await tx.providerSettlement.create({
        data: {
          providerId,
          amount,
          utrReference,
          status: 'SETTLED',
          settledById: req.user!.userId,
          settledAt: new Date(),
        },
      });
      await tx.provider.update({
        where: { id: providerId },
        data: { pendingPayout: { decrement: amount } },
      });
      return s;
    });

    await createNotification({
      userId: provider.userId,
      type: 'PAYOUT_SETTLED',
      title: `Payout Settled: ₹${amount}`,
      description: `UTR Reference: ${utrReference} has been transferred to your registered bank/UPI account.`,
      entityType: 'SETTLEMENT',
      entityId: settlement.id,
    });

    res.status(201).json({ success: true, data: settlement });
  } catch (err) {
    next(err);
  }
});

router.post('/admins', authorize(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2),
      email: z.string().email(),
      phone: z.string().regex(/^\+91[6-9]\d{9}$/),
      password: z.string().min(10),
      title: z.string().default('Operations Admin'),
      permissions: z.array(z.string()).default(['PROVIDERS', 'BOOKINGS', 'COMPLAINTS']),
    });
    const d = schema.parse(req.body);

    const passwordHash = await bcrypt.hash(d.password, env.BCRYPT_SALT_ROUNDS);
    const adminUser = await prisma.user.create({
      data: {
        fullName: d.fullName,
        email: d.email.toLowerCase(),
        phone: d.phone,
        passwordHash,
        role: UserRole.ADMIN,
        status: AccountStatus.ACTIVE,
        isEmailVerified: true,
        isPhoneVerified: true,
        adminProfile: {
          create: {
            title: d.title,
            permissions: d.permissions,
            createdById: req.user!.userId,
          },
        },
      },
      select: { id: true, fullName: true, email: true, role: true, adminProfile: true },
    });

    await logAudit({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'ADMIN_CREATED',
      targetType: 'USER',
      targetId: adminUser.id,
    });

    res.status(201).json({ success: true, data: adminUser });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', async (_req, res, next) => {
  try {
    const logs = await prisma.auditLog.findMany({
      include: { actor: { select: { fullName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
});

router.get('/server-health', async (_req, res) => {
  const start = Date.now();
  let dbConnected = false;
  let dbError: string | null = null;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch (err: any) {
    dbError = err?.message || 'Database connection failed';
  }

  const razorpayConfigured = Boolean(
    env.RAZORPAY_KEY_ID && !env.RAZORPAY_KEY_ID.includes('REPLACE') && env.RAZORPAY_KEY_SECRET
  );

  res.json({
    success: true,
    data: {
      apiStatus: 'ONLINE',
      dbStatus: dbConnected ? 'CONNECTED' : 'DISCONNECTED',
      dbLatencyMs: Date.now() - start,
      dbError,
      razorpayStatus: razorpayConfigured ? 'CONFIGURED' : 'MISSING_KEYS',
      smsStatus: env.SMS_PROVIDER === 'msg91' && env.MSG91_AUTH_KEY ? 'CONFIGURED' : 'SANDBOX_CONSOLE',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

export default router;

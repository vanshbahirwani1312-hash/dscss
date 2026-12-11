import { Router } from 'express';
import { z } from 'zod';
import { UserRole, BookingStatus, QuotationStatus, ProviderApprovalStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import { calculateBookingFinancials } from '../services/commission.service';
import { createNotification } from '../services/notification.service';

const router = Router();

async function generateBookingCode() {
  const count = await prisma.booking.count();
  return `SV-2026-${String(count + 101).padStart(5, '0')}`;
}

async function generateQuotationCode() {
  const count = await prisma.quotation.count();
  return `QT-2026-${String(count + 101).padStart(5, '0')}`;
}

router.post('/quote-preview', authenticate, authorize(UserRole.CUSTOMER), async (req, res, next) => {
  try {
    const schema = z.object({
      providerServiceId: z.string().uuid(),
      packageId: z.string().uuid().optional(),
      addonIds: z.array(z.string().uuid()).default([]),
      couponCode: z.string().optional(),
    });
    const { providerServiceId, packageId, addonIds, couponCode } = schema.parse(req.body);

    const svc = await prisma.providerService.findUnique({
      where: { id: providerServiceId },
      include: { packages: true, addons: true },
    });
    if (!svc) throw new AppError('Service not found', 404);

    const selectedPkg = packageId ? svc.packages.find((p) => p.id === packageId) : undefined;
    const baseAmount = selectedPkg ? Number(selectedPkg.price) : Number(svc.basePrice);
    const chosenAddons = svc.addons.filter((a) => addonIds.includes(a.id));
    const addonsAmount = chosenAddons.reduce((sum, a) => sum + Number(a.price), 0);

    let discountAmount = 0;
    if (couponCode) {
      const coupon = await prisma.coupon.findUnique({ where: { code: couponCode.toUpperCase() } });
      if (coupon && coupon.isActive && coupon.expiresAt > new Date() && baseAmount + addonsAmount >= Number(coupon.minOrderValue)) {
        const rawDisc = ((baseAmount + addonsAmount) * Number(coupon.discountPercent)) / 100;
        discountAmount = Math.min(rawDisc, Number(coupon.maxDiscount));
      }
    }

    const financials = await calculateBookingFinancials({
      categoryId: svc.categoryId,
      baseAmount,
      addonsAmount,
      discountAmount,
    });

    res.json({
      success: true,
      data: {
        baseAmount,
        addonsAmount,
        discountAmount,
        ...financials,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, authorize(UserRole.CUSTOMER), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({
      where: { userId: req.user!.userId },
      include: { user: true },
    });
    if (!customer) throw new AppError('Customer profile not found', 404);

    const schema = z.object({
      providerServiceId: z.string().uuid(),
      packageId: z.string().uuid().optional(),
      addonIds: z.array(z.string().uuid()).default([]),
      scheduledDate: z.string().min(6),
      scheduledSlot: z.string().min(3),
      serviceAddressText: z.string().min(5),
      city: z.string().min(2),
      customerNotes: z.string().optional(),
      couponCode: z.string().optional(),
    });
    const data = schema.parse(req.body);

    const svc = await prisma.providerService.findUnique({
      where: { id: data.providerServiceId },
      include: { provider: { include: { user: true } }, packages: true, addons: true },
    });

    if (!svc || !svc.isActive || !svc.isApproved || svc.provider.approvalStatus !== ProviderApprovalStatus.APPROVED) {
      throw new AppError('This service is currently unavailable for booking.', 400);
    }

    const selectedPkg = data.packageId ? svc.packages.find((p) => p.id === data.packageId) : undefined;
    const baseAmount = selectedPkg ? Number(selectedPkg.price) : Number(svc.basePrice);
    const chosenAddons = svc.addons.filter((a) => data.addonIds.includes(a.id));
    const addonsAmount = chosenAddons.reduce((sum, a) => sum + Number(a.price), 0);

    let discountAmount = 0;
    if (data.couponCode) {
      const coupon = await prisma.coupon.findUnique({ where: { code: data.couponCode.toUpperCase() } });
      if (coupon && coupon.isActive && coupon.expiresAt > new Date()) {
        discountAmount = Math.min(
          ((baseAmount + addonsAmount) * Number(coupon.discountPercent)) / 100,
          Number(coupon.maxDiscount)
        );
        await prisma.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
      }
    }

    const fin = await calculateBookingFinancials({
      categoryId: svc.categoryId,
      baseAmount,
      addonsAmount,
      discountAmount,
    });

    const bookingCode = await generateBookingCode();

    const booking = await prisma.booking.create({
      data: {
        bookingCode,
        customerId: customer.id,
        providerId: svc.providerId,
        providerServiceId: svc.id,
        scheduledDate: data.scheduledDate,
        scheduledSlot: data.scheduledSlot,
        serviceAddressText: data.serviceAddressText,
        city: data.city,
        customerNotes: data.customerNotes,
        selectedPackageName: selectedPkg?.name,
        selectedAddons: chosenAddons.map((a) => ({ id: a.id, name: a.name, price: Number(a.price) })),
        baseAmount,
        addonsAmount,
        discountAmount,
        couponCode: data.couponCode?.toUpperCase(),
        gstAmount: fin.gstAmount,
        customerPlatformFee: fin.customerPlatformFee,
        providerCommission: fin.providerCommission,
        totalCustomerPay: fin.totalCustomerPay,
        providerNetPayout: fin.providerNetPayout,
        status: BookingStatus.REQUEST_RECEIVED,
        statusHistory: {
          create: {
            status: BookingStatus.REQUEST_RECEIVED,
            note: 'Customer submitted booking request',
            actorId: req.user!.userId,
            actorRole: UserRole.CUSTOMER,
          },
        },
      },
      include: { providerService: true, provider: true, customer: { include: { user: true } } },
    });

    await prisma.providerService.update({
      where: { id: svc.id },
      data: { bookingCount: { increment: 1 } },
    });

    await createNotification({
      userId: svc.provider.userId,
      type: 'NEW_BOOKING',
      title: `New Booking Request (${bookingCode})`,
      description: `${customer.user.fullName} requested ${svc.title} on ${data.scheduledDate} (${data.scheduledSlot}).`,
      entityType: 'BOOKING',
      entityId: booking.id,
    });

    await createNotification({
      targetRole: UserRole.ADMIN,
      type: 'NEW_BOOKING',
      title: `New Booking Received (${bookingCode})`,
      description: `Customer: ${customer.user.fullName} | Provider: ${svc.provider.businessName} | Amount: ₹${fin.totalCustomerPay}`,
      entityType: 'BOOKING',
      entityId: booking.id,
    });

    res.status(201).json({ success: true, data: booking });
  } catch (err) {
    next(err);
  }
});

router.get('/', authenticate, async (req, res, next) => {
  try {
    const { role, userId } = req.user!;
    let whereClause: any = {};

    if (role === UserRole.CUSTOMER) {
      const cust = await prisma.customer.findUnique({ where: { userId } });
      whereClause = { customerId: cust?.id || 'none' };
    } else if (role === UserRole.PROVIDER) {
      const prov = await prisma.provider.findUnique({ where: { userId } });
      whereClause = { providerId: prov?.id || 'none' };
    }

    const bookings = await prisma.booking.findMany({
      where: whereClause,
      include: {
        providerService: { select: { id: true, title: true, pricingType: true } },
        provider: { select: { id: true, userId: true, businessName: true, city: true, gstin: true } },
        customer: { include: { user: { select: { id: true, fullName: true, phone: true, email: true } } } },
        invoice: true,
        proofOfWork: true,
        review: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum([
        'ACCEPTED',
        'REJECTED',
        'CONFIRMED',
        'IN_PROGRESS',
        'COMPLETED',
        'CANCELLED',
      ]),
      note: z.string().optional(),
      scheduledDate: z.string().optional(),
      scheduledSlot: z.string().optional(),
    });
    const { status, note, scheduledDate, scheduledSlot } = schema.parse(req.body);

    const booking = await prisma.booking.findUnique({
      where: { id: req.params.id },
      include: {
        customer: { include: { user: true } },
        provider: { include: { user: true } },
        providerService: true,
      },
    });
    if (!booking) throw new AppError('Booking not found', 404);

    if (req.user!.role === UserRole.CUSTOMER && booking.customer.userId !== req.user!.userId) {
      throw new AppError('Not authorized for this booking', 403);
    }
    if (req.user!.role === UserRole.PROVIDER && booking.provider.userId !== req.user!.userId) {
      throw new AppError('Not authorized for this booking', 403);
    }
    if (req.user!.role === UserRole.CUSTOMER && status !== 'CANCELLED') {
      throw new AppError('Customers may only cancel or reschedule their bookings', 403);
    }

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: {
        status: status as BookingStatus,
        ...(scheduledDate ? { scheduledDate } : {}),
        ...(scheduledSlot ? { scheduledSlot } : {}),
        ...(status === 'CANCELLED' ? { cancellationReason: note || 'Cancelled by user' } : {}),
        statusHistory: {
          create: {
            status: status as BookingStatus,
            note: note || `Status updated to ${status}`,
            actorId: req.user!.userId,
            actorRole: req.user!.role,
          },
        },
      },
    });

    if (status === 'COMPLETED') {
      const existingInv = await prisma.invoice.findUnique({ where: { bookingId: booking.id } });
      if (!existingInv) {
        const invCount = await prisma.invoice.count();
        const invoiceNumber = `INV-2026-${String(invCount + 101).padStart(5, '0')}`;
        const taxable = Number(booking.baseAmount) + Number(booking.addonsAmount) - Number(booking.discountAmount);
        const gst = Number(booking.gstAmount);
        const cgst = Number((gst / 2).toFixed(2));
        const sgst = Number((gst - cgst).toFixed(2));

        await prisma.invoice.create({
          data: {
            invoiceNumber,
            bookingId: booking.id,
            customerId: booking.customerId,
            providerId: booking.providerId,
            providerGstin: booking.provider.gstin,
            placeOfSupply: booking.city,
            taxableAmount: taxable,
            cgstAmount: cgst,
            sgstAmount: sgst,
            igstAmount: 0,
            platformFee: booking.customerPlatformFee,
            grandTotal: booking.totalCustomerPay,
            paymentStatus: booking.paymentStatus,
          },
        });
      }
    }

    await createNotification({
      userId: booking.customer.userId,
      type: `BOOKING_${status}`,
      title: `Booking ${booking.bookingCode}: ${status}`,
      description: `${booking.providerService.title} with ${booking.provider.businessName} is now ${status}.`,
      entityType: 'BOOKING',
      entityId: booking.id,
    });

    await createNotification({
      targetRole: UserRole.ADMIN,
      type: `BOOKING_${status}`,
      title: `Booking ${booking.bookingCode} -> ${status}`,
      description: `${booking.provider.businessName} / ${booking.customer.user.fullName}`,
      entityType: 'BOOKING',
      entityId: booking.id,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/proof-of-work', authenticate, authorize(UserRole.PROVIDER), async (req, res, next) => {
  try {
    const provider = await prisma.provider.findUnique({ where: { userId: req.user!.userId } });
    const booking = await prisma.booking.findUnique({
      where: { id: req.params.id },
      include: { customer: true, providerService: true },
    });
    if (!booking || !provider || booking.providerId !== provider.id) {
      throw new AppError('Booking not found or unauthorized', 404);
    }

    const schema = z.object({
      beforePhotos: z.array(z.string()).default([]),
      afterPhotos: z.array(z.string()).min(1, 'At least one after-service photo is required'),
      workSummary: z.string().min(5),
      materialsUsed: z.string().optional(),
      completionNotes: z.string().optional(),
    });
    const data = schema.parse(req.body);

    const powCount = await prisma.proofOfWork.count();
    const reportCode = `POW-2026-${String(powCount + 101).padStart(5, '0')}`;

    const pow = await prisma.proofOfWork.upsert({
      where: { bookingId: booking.id },
      update: {
        beforePhotos: data.beforePhotos,
        afterPhotos: data.afterPhotos,
        workSummary: data.workSummary,
        materialsUsed: data.materialsUsed,
        completionNotes: data.completionNotes,
        completedAt: new Date(),
      },
      create: {
        reportCode,
        bookingId: booking.id,
        providerId: provider.id,
        beforePhotos: data.beforePhotos,
        afterPhotos: data.afterPhotos,
        workSummary: data.workSummary,
        materialsUsed: data.materialsUsed,
        completionNotes: data.completionNotes,
      },
    });

    await createNotification({
      userId: booking.customer.userId,
      type: 'PROOF_OF_WORK_READY',
      title: `Proof of Work Ready (${pow.reportCode})`,
      description: `${provider.businessName} uploaded verified before/after photos for ${booking.providerService.title}.`,
      entityType: 'PROOF_OF_WORK',
      entityId: pow.id,
    });

    await createNotification({
      targetRole: UserRole.ADMIN,
      type: 'PROOF_OF_WORK_UPLOADED',
      title: `Proof of Work Uploaded (${pow.reportCode})`,
      description: `Booking ${booking.bookingCode} | Provider: ${provider.businessName}`,
      entityType: 'PROOF_OF_WORK',
      entityId: pow.id,
    });

    res.status(201).json({ success: true, data: pow });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/review', authenticate, authorize(UserRole.CUSTOMER), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({ where: { userId: req.user!.userId } });
    const booking = await prisma.booking.findUnique({ where: { id: req.params.id } });
    if (!booking || !customer || booking.customerId !== customer.id) {
      throw new AppError('Booking not found', 404);
    }
    if (booking.status !== BookingStatus.COMPLETED) {
      throw new AppError('Reviews can only be submitted after service completion', 400);
    }

    const schema = z.object({
      rating: z.number().int().min(1).max(5),
      comment: z.string().max(1000).optional(),
    });
    const { rating, comment } = schema.parse(req.body);

    const review = await prisma.review.create({
      data: {
        bookingId: booking.id,
        customerId: customer.id,
        providerId: booking.providerId,
        rating,
        comment,
      },
    });

    const agg = await prisma.review.aggregate({
      where: { providerId: booking.providerId, isVisible: true },
      _avg: { rating: true },
      _count: { rating: true },
    });
    await prisma.provider.update({
      where: { id: booking.providerId },
      data: {
        ratingAvg: Number((agg._avg.rating || rating).toFixed(2)),
        ratingCount: agg._count.rating,
      },
    });

    res.status(201).json({ success: true, data: review });
  } catch (err) {
    next(err);
  }
});

router.post('/quotations/request', authenticate, authorize(UserRole.CUSTOMER), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({
      where: { userId: req.user!.userId },
      include: { user: true },
    });
    if (!customer) throw new AppError('Customer profile not found', 404);

    const schema = z.object({
      providerId: z.string().uuid(),
      serviceTitle: z.string().trim().min(2),
      workDescription: z.string().trim().min(5, 'Please describe the work needed (min 5 characters)'),
      serviceAddress: z.string().trim().min(5, 'Please enter your service address (min 5 characters)'),
      preferredDate: z.string().trim().min(6),
    });
    const data = schema.parse(req.body);

    const provider = await prisma.provider.findUnique({ where: { id: data.providerId } });
    if (!provider) throw new AppError('Provider not found', 404);

    const quotationCode = await generateQuotationCode();
    const quote = await prisma.quotation.create({
      data: {
        quotationCode,
        customerId: customer.id,
        providerId: provider.id,
        serviceTitle: data.serviceTitle,
        workDescription: data.workDescription,
        serviceAddress: data.serviceAddress,
        preferredDate: data.preferredDate,
        status: QuotationStatus.REQUEST_RECEIVED,
      },
    });

    await createNotification({
      userId: provider.userId,
      type: 'NEW_QUOTATION_REQUEST',
      title: `New Quotation Request (${quotationCode})`,
      description: `${customer.user.fullName} requested a custom quote for ${data.serviceTitle}.`,
      entityType: 'QUOTATION',
      entityId: quote.id,
    });

    res.status(201).json({ success: true, data: quote });
  } catch (err) {
    next(err);
  }
});

router.get('/quotations', authenticate, async (req, res, next) => {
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

    const list = await prisma.quotation.findMany({
      where: whereClause,
      include: {
        customer: { include: { user: { select: { id: true, fullName: true, phone: true } } } },
        provider: { select: { id: true, userId: true, businessName: true, city: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

router.patch('/quotations/:id/send', authenticate, authorize(UserRole.PROVIDER), async (req, res, next) => {
  try {
    const provider = await prisma.provider.findUnique({ where: { userId: req.user!.userId } });
    const quote = await prisma.quotation.findUnique({
      where: { id: req.params.id },
      include: { customer: true },
    });
    if (!quote || !provider || quote.providerId !== provider.id) {
      throw new AppError('Quotation not found', 404);
    }

    const schema = z.object({
      labourCharge: z.coerce.number().nonnegative(),
      materialCharge: z.coerce.number().nonnegative().default(0),
      additionalCharge: z.coerce.number().nonnegative().default(0),
      discount: z.coerce.number().nonnegative().default(0),
      estimatedDuration: z.string().optional(),
      validUntil: z.string().optional(),
      terms: z.string().optional(),
    });
    const d = schema.parse(req.body);

    const subtotal = Math.max(0, d.labourCharge + d.materialCharge + d.additionalCharge - d.discount);
    const gstAmount = Number((subtotal * 0.18).toFixed(2));
    const totalAmount = Number((subtotal + gstAmount).toFixed(2));
    const isRevision = quote.status === QuotationStatus.MODIFICATION_REQUESTED;

    const updated = await prisma.quotation.update({
      where: { id: quote.id },
      data: {
        labourCharge: d.labourCharge,
        materialCharge: d.materialCharge,
        additionalCharge: d.additionalCharge,
        discount: d.discount,
        gstAmount,
        totalAmount,
        estimatedDuration: d.estimatedDuration,
        validUntil: d.validUntil,
        terms: d.terms,
        revisionCount: isRevision ? { increment: 1 } : quote.revisionCount,
        status: isRevision ? QuotationStatus.REVISED_SENT : QuotationStatus.SENT,
      },
    });

    await createNotification({
      userId: quote.customer.userId,
      type: 'QUOTATION_SENT',
      title: `${isRevision ? 'Revised ' : ''}Quotation Ready (${quote.quotationCode})`,
      description: `${provider.businessName} sent a quote of ₹${totalAmount} for ${quote.serviceTitle}.`,
      entityType: 'QUOTATION',
      entityId: quote.id,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/quotations/:id/respond', authenticate, authorize(UserRole.CUSTOMER), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({ where: { userId: req.user!.userId } });
    const quote = await prisma.quotation.findUnique({
      where: { id: req.params.id },
      include: { provider: true },
    });
    if (!quote || !customer || quote.customerId !== customer.id) {
      throw new AppError('Quotation not found', 404);
    }

    const schema = z.object({
      action: z.enum(['ACCEPT', 'REJECT', 'REQUEST_MODIFICATION']),
      modificationNote: z.string().optional(),
    });
    const { action, modificationNote } = schema.parse(req.body);

    if (action === 'REQUEST_MODIFICATION') {
      const updated = await prisma.quotation.update({
        where: { id: quote.id },
        data: {
          status: QuotationStatus.MODIFICATION_REQUESTED,
          customerModNote: modificationNote || 'Customer requested a revision',
        },
      });
      return res.json({ success: true, data: updated });
    }

    if (action === 'REJECT') {
      const updated = await prisma.quotation.update({
        where: { id: quote.id },
        data: { status: QuotationStatus.REJECTED },
      });
      return res.json({ success: true, data: updated });
    }

    let providerSvc = await prisma.providerService.findFirst({
      where: { providerId: quote.providerId },
    });
    if (!providerSvc) {
      const defaultCat = await prisma.serviceCategory.findFirst();
      providerSvc = await prisma.providerService.create({
        data: {
          providerId: quote.providerId,
          categoryId: defaultCat!.id,
          title: quote.serviceTitle,
          description: quote.workDescription,
          pricingType: 'CUSTOM_QUOTATION',
          basePrice: Number(quote.totalAmount),
          isApproved: true,
          isActive: true,
        },
      });
    }

    const subtotal =
      Number(quote.labourCharge) +
      Number(quote.materialCharge) +
      Number(quote.additionalCharge) -
      Number(quote.discount);

    const fin = await calculateBookingFinancials({
      categoryId: providerSvc.categoryId,
      baseAmount: subtotal,
      addonsAmount: 0,
      discountAmount: 0,
    });

    const bookingCode = await generateBookingCode();
    const booking = await prisma.booking.create({
      data: {
        bookingCode,
        customerId: quote.customerId,
        providerId: quote.providerId,
        providerServiceId: providerSvc.id,
        quotationId: quote.id,
        scheduledDate: quote.preferredDate,
        scheduledSlot: '10:00 AM - 12:00 PM',
        serviceAddressText: quote.serviceAddress,
        city: quote.provider.city,
        customerNotes: quote.workDescription,
        baseAmount: subtotal,
        gstAmount: fin.gstAmount,
        customerPlatformFee: fin.customerPlatformFee,
        providerCommission: fin.providerCommission,
        totalCustomerPay: fin.totalCustomerPay,
        providerNetPayout: fin.providerNetPayout,
        status: BookingStatus.CONFIRMED,
        statusHistory: {
          create: {
            status: BookingStatus.CONFIRMED,
            note: `Converted from accepted quotation ${quote.quotationCode}`,
            actorId: req.user!.userId,
            actorRole: UserRole.CUSTOMER,
          },
        },
      },
    });

    const updatedQuote = await prisma.quotation.update({
      where: { id: quote.id },
      data: { status: QuotationStatus.CONVERTED_TO_BOOKING },
    });

    res.json({ success: true, data: { quotation: updatedQuote, booking } });
  } catch (err) {
    next(err);
  }
});

export default router;

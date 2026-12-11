import { Router } from 'express';
import { z } from 'zod';
import { UserRole, ProviderApprovalStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import { createNotification } from '../services/notification.service';

const router = Router();

router.get('/categories', async (_req, res, next) => {
  try {
    const categories = await prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      include: {
        subcategories: { where: { isActive: true } },
        services: { where: { isActive: true } },
      },
    });
    res.json({ success: true, data: categories });
  } catch (err) {
    next(err);
  }
});

router.get('/services', async (req, res, next) => {
  try {
    const { q, categoryId, city, minPrice, maxPrice, minRating } = req.query;

    const services = await prisma.providerService.findMany({
      where: {
        isActive: true,
        isApproved: true,
        provider: {
          approvalStatus: ProviderApprovalStatus.APPROVED,
          user: { status: 'ACTIVE' },
          ...(city ? { city: { contains: String(city), mode: 'insensitive' } } : {}),
          ...(minRating ? { ratingAvg: { gte: Number(minRating) } } : {}),
        },
        ...(categoryId ? { categoryId: String(categoryId) } : {}),
        ...(minPrice ? { basePrice: { gte: Number(minPrice) } } : {}),
        ...(maxPrice ? { basePrice: { lte: Number(maxPrice) } } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: String(q), mode: 'insensitive' } },
                { description: { contains: String(q), mode: 'insensitive' } },
                { provider: { businessName: { contains: String(q), mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        provider: {
          select: {
            id: true,
            userId: true,
            businessName: true,
            city: true,
            state: true,
            ratingAvg: true,
            ratingCount: true,
            yearsExperience: true,
            approvalStatus: true,
            verifiedAt: true,
            workingDays: true,
            workingHoursStart: true,
            workingHoursEnd: true,
          },
        },
        packages: true,
        addons: true,
      },
      orderBy: [{ provider: { ratingAvg: 'desc' } }, { createdAt: 'desc' }],
    });

    res.json({ success: true, data: services });
  } catch (err) {
    next(err);
  }
});

router.get('/services/:id', async (req, res, next) => {
  try {
    const svc = await prisma.providerService.findUnique({
      where: { id: req.params.id },
      include: {
        category: true,
        packages: true,
        addons: true,
        provider: {
          include: {
            reviews: {
              where: { isVisible: true },
              include: { customer: { include: { user: { select: { fullName: true } } } } },
              orderBy: { createdAt: 'desc' },
              take: 10,
            },
          },
        },
      },
    });
    if (!svc || !svc.isApproved || svc.provider.approvalStatus !== ProviderApprovalStatus.APPROVED) {
      throw new AppError('Service listing not found or unavailable.', 404);
    }
    res.json({ success: true, data: svc });
  } catch (err) {
    next(err);
  }
});

router.get('/provider/my-services', authenticate, authorize(UserRole.PROVIDER), async (req, res, next) => {
  try {
    const provider = await prisma.provider.findUnique({ where: { userId: req.user!.userId } });
    if (!provider) throw new AppError('Provider profile not found', 404);

    const services = await prisma.providerService.findMany({
      where: { providerId: provider.id },
      include: { category: true, packages: true, addons: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: services });
  } catch (err) {
    next(err);
  }
});

router.post('/provider/my-services', authenticate, authorize(UserRole.PROVIDER), async (req, res, next) => {
  try {
    const provider = await prisma.provider.findUnique({ where: { userId: req.user!.userId } });
    if (!provider) throw new AppError('Provider profile not found', 404);

    const schema = z.object({
      categoryId: z.string().uuid(),
      title: z.string().trim().min(3).max(150),
      description: z.string().trim().min(5),
      pricingType: z.enum([
        'FIXED',
        'STARTING_FROM',
        'PER_HOUR',
        'PER_VISIT',
        'PER_SQFT',
        'PER_UNIT',
        'PER_ITEM',
        'INSPECTION_FEE',
        'CUSTOM_QUOTATION',
      ]),
      basePrice: z.coerce.number().nonnegative(),
      visitCharge: z.coerce.number().nonnegative().default(0),
      durationMinutes: z.coerce.number().int().positive().default(60),
      materialsIncluded: z.boolean().default(false),
      termsConditions: z.string().optional(),
      imageUrl: z.string().optional(),
      serviceLocations: z.array(z.string()).default([]),
      packages: z
        .array(
          z.object({
            name: z.string().min(2),
            description: z.string().optional(),
            price: z.number().nonnegative(),
            durationMinutes: z.number().int().positive().default(60),
          })
        )
        .default([]),
      addons: z
        .array(
          z.object({
            name: z.string().min(2),
            price: z.number().nonnegative(),
          })
        )
        .default([]),
    });

    const data = schema.parse(req.body);
    const autoPublishSetting = await prisma.platformSetting.findUnique({
      where: { key: 'AUTO_PUBLISH_PROVIDER_SERVICES' },
    });
    const isApproved = autoPublishSetting?.value === 'true';

    const created = await prisma.providerService.create({
      data: {
        providerId: provider.id,
        categoryId: data.categoryId,
        title: data.title,
        description: data.description,
        pricingType: data.pricingType,
        basePrice: data.basePrice,
        visitCharge: data.visitCharge,
        durationMinutes: data.durationMinutes,
        materialsIncluded: data.materialsIncluded,
        termsConditions: data.termsConditions,
        imageUrl: data.imageUrl,
        serviceLocations: data.serviceLocations.length ? data.serviceLocations : provider.serviceAreas,
        isApproved,
        isActive: true,
        packages: { create: data.packages },
        addons: { create: data.addons },
      },
      include: { category: true, packages: true, addons: true },
    });

    await createNotification({
      targetRole: UserRole.ADMIN,
      type: 'NEW_SERVICE_LISTING',
      title: 'New Provider Service Created',
      description: `${provider.businessName} added "${created.title}" at ₹${created.basePrice}. Status: ${
        isApproved ? 'Published' : 'Pending Approval'
      }.`,
      entityType: 'PROVIDER_SERVICE',
      entityId: created.id,
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/provider/my-services/:id', authenticate, authorize(UserRole.PROVIDER), async (req, res, next) => {
  try {
    const provider = await prisma.provider.findUnique({ where: { userId: req.user!.userId } });
    if (!provider) throw new AppError('Provider not found', 404);

    const existing = await prisma.providerService.findFirst({
      where: { id: req.params.id, providerId: provider.id },
    });
    if (!existing) throw new AppError('Service listing not found', 404);

    const schema = z.object({
      categoryId: z.string().uuid().optional(),
      title: z.string().trim().min(3).optional(),
      description: z.string().trim().min(5).optional(),
      pricingType: z
        .enum([
          'FIXED',
          'STARTING_FROM',
          'PER_HOUR',
          'PER_VISIT',
          'PER_SQFT',
          'PER_UNIT',
          'PER_ITEM',
          'INSPECTION_FEE',
          'CUSTOM_QUOTATION',
        ])
        .optional(),
      basePrice: z.coerce.number().nonnegative().optional(),
      durationMinutes: z.coerce.number().int().positive().optional(),
      isActive: z.boolean().optional(),
    });
    const updates = schema.parse(req.body);

    const updated = await prisma.providerService.update({
      where: { id: existing.id },
      data: updates,
      include: { category: true },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;

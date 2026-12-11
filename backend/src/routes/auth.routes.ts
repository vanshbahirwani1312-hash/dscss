import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { UserRole, AccountStatus, ProviderApprovalStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { issueOtp, verifyOtp } from '../services/otp.service';
import { createNotification } from '../services/notification.service';
import { logAudit } from '../services/audit.service';

const router = Router();
const indianPhoneRegex = /^\+91[6-9]\d{9}$/;

function signTokens(user: { id: string; role: UserRole; email: string }) {
  const accessToken = jwt.sign(
    { userId: user.id, role: user.role, email: user.email },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as any }
  );
  const rawRefresh = crypto.randomBytes(40).toString('hex');
  return { accessToken, rawRefresh };
}

router.post('/otp/send', async (req, res, next) => {
  try {
    const schema = z.object({
      identifier: z.string().min(5),
      purpose: z.enum(['REGISTRATION', 'LOGIN', 'PASSWORD_RESET']),
    });
    const { identifier, purpose } = schema.parse(req.body);
    const result = await issueOtp(identifier.trim(), purpose);
    res.json({ success: true, message: 'OTP dispatched successfully', data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/otp/verify', async (req, res, next) => {
  try {
    const schema = z.object({
      identifier: z.string().min(5),
      purpose: z.enum(['REGISTRATION', 'LOGIN', 'PASSWORD_RESET']),
      code: z.string().length(6),
    });
    const { identifier, purpose, code } = schema.parse(req.body);
    await verifyOtp(identifier.trim(), purpose, code);
    res.json({ success: true, message: 'OTP verified successfully' });
  } catch (err) {
    next(err);
  }
});

router.post('/register/customer', async (req, res, next) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2).max(100),
      email: z.string().email(),
      phone: z.string().regex(indianPhoneRegex, 'Phone must be a valid Indian number (+91XXXXXXXXXX)'),
      password: z.string().min(8, 'Password must be at least 8 characters'),
      city: z.string().min(2),
      state: z.string().min(2),
      pincode: z.string().regex(/^\d{6}$/, 'Invalid 6-digit Indian PIN code'),
      otpCode: z.string().length(6),
    });

    const data = schema.parse(req.body);
    await verifyOtp(data.phone, 'REGISTRATION', data.otpCode);

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: data.email.toLowerCase() }, { phone: data.phone }] },
    });
    if (existing) {
      throw new AppError('An account with this email or mobile number already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(data.password, env.BCRYPT_SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        fullName: data.fullName,
        email: data.email.toLowerCase(),
        phone: data.phone,
        passwordHash,
        role: UserRole.CUSTOMER,
        status: AccountStatus.ACTIVE,
        isPhoneVerified: true,
        customerProfile: {
          create: {
            city: data.city,
            state: data.state,
            pincode: data.pincode,
          },
        },
      },
      include: { customerProfile: true },
    });

    await createNotification({
      targetRole: UserRole.ADMIN,
      type: 'NEW_CUSTOMER_REGISTRATION',
      title: 'New Customer Registered',
      description: `${user.fullName} (${data.city}) joined SevaSetu.`,
      entityType: 'CUSTOMER',
      entityId: user.customerProfile?.id,
    });

    const { accessToken, rawRefresh } = signTokens(user);
    await prisma.refreshToken.create({
      data: {
        tokenHash: crypto.createHash('sha256').update(rawRefresh).digest('hex'),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    res.status(201).json({
      success: true,
      message: 'Customer registration successful',
      data: {
        accessToken,
        refreshToken: rawRefresh,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          customerProfile: user.customerProfile,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/register/provider', async (req, res, next) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2),
      email: z.string().email(),
      phone: z.string().regex(indianPhoneRegex, 'Invalid Indian mobile number (+91...)'),
      password: z.string().min(8),
      otpCode: z.string().length(6),
      businessName: z.string().min(2),
      businessType: z.string().min(2),
      description: z.string().min(10),
      yearsExperience: z.number().int().min(0).max(70),
      employeeCount: z.number().int().min(1).max(5000).default(1),
      gstin: z.string().optional(),
      city: z.string().min(2),
      state: z.string().min(2),
      pincode: z.string().regex(/^\d{6}$/),
      addressLine: z.string().min(5),
      serviceAreas: z.array(z.string()).min(1),
      maxTravelKm: z.number().int().min(1).max(200).default(15),
      workingDays: z.array(z.string()).min(1),
      workingHoursStart: z.string().default('09:00'),
      workingHoursEnd: z.string().default('20:00'),
      kycDocUrl: z.string().optional(),
      gstCertUrl: z.string().optional(),
      initialServices: z
        .array(
          z.object({
            categoryId: z.string().uuid(),
            title: z.string().min(2),
            description: z.string().min(5),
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
            basePrice: z.number().nonnegative(),
            durationMinutes: z.number().int().positive().default(60),
            materialsIncluded: z.boolean().default(false),
          })
        )
        .min(1, 'At least one service listing is required'),
    });

    const data = schema.parse(req.body);
    await verifyOtp(data.phone, 'REGISTRATION', data.otpCode);

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: data.email.toLowerCase() }, { phone: data.phone }] },
    });
    if (existing) {
      throw new AppError('Email or mobile number is already registered.', 409);
    }

    const autoApproveSetting = await prisma.platformSetting.findUnique({
      where: { key: 'AUTO_APPROVE_PROVIDERS' },
    });
    const autoApprove = autoApproveSetting?.value === 'true';
    const passwordHash = await bcrypt.hash(data.password, env.BCRYPT_SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        fullName: data.fullName,
        email: data.email.toLowerCase(),
        phone: data.phone,
        passwordHash,
        role: UserRole.PROVIDER,
        status: AccountStatus.ACTIVE,
        isPhoneVerified: true,
        providerProfile: {
          create: {
            businessName: data.businessName,
            businessType: data.businessType,
            description: data.description,
            yearsExperience: data.yearsExperience,
            employeeCount: data.employeeCount,
            gstin: data.gstin || null,
            city: data.city,
            state: data.state,
            pincode: data.pincode,
            addressLine: data.addressLine,
            serviceAreas: data.serviceAreas,
            maxTravelKm: data.maxTravelKm,
            workingDays: data.workingDays,
            workingHoursStart: data.workingHoursStart,
            workingHoursEnd: data.workingHoursEnd,
            kycDocUrl: data.kycDocUrl || null,
            gstCertUrl: data.gstCertUrl || null,
            approvalStatus: autoApprove ? ProviderApprovalStatus.APPROVED : ProviderApprovalStatus.PENDING,
            verifiedAt: autoApprove ? new Date() : null,
            services: {
              create: data.initialServices.map((svc) => ({
                categoryId: svc.categoryId,
                title: svc.title,
                description: svc.description,
                pricingType: svc.pricingType,
                basePrice: svc.basePrice,
                durationMinutes: svc.durationMinutes,
                materialsIncluded: svc.materialsIncluded,
                serviceLocations: data.serviceAreas,
                isApproved: autoApprove,
                isActive: true,
              })),
            },
          },
        },
      },
      include: { providerProfile: { include: { services: true } } },
    });

    await createNotification({
      targetRole: UserRole.ADMIN,
      type: 'NEW_PROVIDER_REGISTRATION',
      title: 'New Service Provider Registration',
      description: `${data.businessName} (${data.city}) registered with ${data.initialServices.length} service(s). Status: ${
        autoApprove ? 'Approved' : 'Pending Approval'
      }.`,
      entityType: 'PROVIDER',
      entityId: user.providerProfile?.id,
    });

    const { accessToken, rawRefresh } = signTokens(user);
    await prisma.refreshToken.create({
      data: {
        tokenHash: crypto.createHash('sha256').update(rawRefresh).digest('hex'),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    res.status(201).json({
      success: true,
      message: autoApprove
        ? 'Provider registered and approved!'
        : 'Provider registration submitted. Pending Admin verification before marketplace listing.',
      data: {
        accessToken,
        refreshToken: rawRefresh,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          providerProfile: user.providerProfile,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const schema = z.object({
      identifier: z.string().min(3),
      password: z.string().min(6),
    });
    const { identifier, password } = schema.parse(req.body);
    const normalized = identifier.includes('@') ? identifier.toLowerCase().trim() : identifier.trim();

    const user = await prisma.user.findFirst({
      where: { OR: [{ email: normalized }, { phone: normalized }] },
      include: {
        customerProfile: true,
        providerProfile: true,
        adminProfile: true,
      },
    });

    if (!user) {
      throw new AppError('Invalid credentials.', 401);
    }
    if (user.status === AccountStatus.SUSPENDED || user.status === AccountStatus.DEACTIVATED) {
      throw new AppError('Account suspended or deactivated. Please contact SevaSetu Admin.', 403);
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw new AppError('Invalid credentials.', 401);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const { accessToken, rawRefresh } = signTokens(user);
    await prisma.refreshToken.create({
      data: {
        tokenHash: crypto.createHash('sha256').update(rawRefresh).digest('hex'),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    if (user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN) {
      await logAudit({
        actorId: user.id,
        actorRole: user.role,
        action: 'ADMIN_LOGIN',
        targetType: 'USER',
        targetId: user.id,
        ipAddress: req.ip,
      });
    }

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: rawRefresh,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          customerProfile: user.customerProfile,
          providerProfile: user.providerProfile,
          adminProfile: user.adminProfile,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/password/reset', async (req, res, next) => {
  try {
    const schema = z.object({
      identifier: z.string().min(5),
      otpCode: z.string().length(6),
      newPassword: z.string().min(8),
    });
    const { identifier, otpCode, newPassword } = schema.parse(req.body);
    await verifyOtp(identifier.trim(), 'PASSWORD_RESET', otpCode);

    const user = await prisma.user.findFirst({
      where: { OR: [{ email: identifier.toLowerCase().trim() }, { phone: identifier.trim() }] },
    });
    if (!user) throw new AppError('Account not found.', 404);

    const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await prisma.refreshToken.updateMany({ where: { userId: user.id }, data: { revokedAt: new Date() } });

    res.json({ success: true, message: 'Password updated successfully. Please log in with your new password.' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        preferredLanguage: true,
        customerProfile: true,
        providerProfile: true,
        adminProfile: true,
        addresses: true,
      },
    });
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

export default router;

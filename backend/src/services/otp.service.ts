import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';

export async function issueOtp(identifier: string, purpose: 'REGISTRATION' | 'LOGIN' | 'PASSWORD_RESET') {
  const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);
  const recentCount = await prisma.otpVerification.count({
    where: { identifier, createdAt: { gte: tenMinsAgo } },
  });
  if (recentCount >= 3) {
    throw new AppError('Too many OTP requests. Please wait 10 minutes before requesting again.', 429);
  }

  const rawOtp = String(crypto.randomInt(100000, 999999));
  const otpHash = await bcrypt.hash(rawOtp, 10);
  const expiresAt = new Date(Date.now() + env.OTP_EXPIRY_SECONDS * 1000);

  await prisma.otpVerification.create({
    data: { identifier, purpose, otpHash, expiresAt },
  });

  if (env.SMS_PROVIDER === 'msg91' && env.MSG91_AUTH_KEY) {
    await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: env.MSG91_AUTH_KEY,
      },
      body: JSON.stringify({
        template_id: env.MSG91_TEMPLATE_ID,
        mobile: identifier.replace('+', ''),
        otp: rawOtp,
      }),
    });
  } else {
    console.log(`[SEVASETU OTP - ${purpose}] Identifier: ${identifier} | OTP: ${rawOtp}`);
  }

  return {
    expiresInSeconds: env.OTP_EXPIRY_SECONDS,
    ...(env.NODE_ENV !== 'production' && env.SMS_PROVIDER === 'console' ? { devOtp: rawOtp } : {}),
  };
}

export async function verifyOtp(identifier: string, purpose: 'REGISTRATION' | 'LOGIN' | 'PASSWORD_RESET', code: string) {
  const record = await prisma.otpVerification.findFirst({
    where: {
      identifier,
      purpose,
      verifiedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw new AppError('OTP expired or not found. Please request a new OTP.', 400);
  }

  if (record.attempts >= env.OTP_MAX_ATTEMPTS) {
    throw new AppError('Maximum OTP verification attempts exceeded. Request a new OTP.', 429);
  }

  const isValid = await bcrypt.compare(code, record.otpHash);
  if (!isValid) {
    await prisma.otpVerification.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError('Invalid OTP code entered.', 400);
  }

  await prisma.otpVerification.update({
    where: { id: record.id },
    data: { verifiedAt: new Date() },
  });

  return true;
}

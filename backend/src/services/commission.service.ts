import { CommissionMode } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface CommissionBreakdown {
  serviceSubtotal: number;
  gstAmount: number;
  customerPlatformFee: number;
  providerCommission: number;
  totalCustomerPay: number;
  providerNetPayout: number;
  totalPlatformEarned: number;
  policyMode: CommissionMode;
}

export async function calculateBookingFinancials(params: {
  categoryId: string;
  baseAmount: number;
  addonsAmount: number;
  discountAmount: number;
  gstPercent?: number;
}): Promise<CommissionBreakdown> {
  const gstPercent = params.gstPercent ?? 18;
  const subtotal = Math.max(0, params.baseAmount + params.addonsAmount - params.discountAmount);
  const gstAmount = Number(((subtotal * gstPercent) / 100).toFixed(2));

  const policy =
    (await prisma.commissionPolicy.findFirst({
      where: { categoryId: params.categoryId, isActive: true },
    })) ||
    (await prisma.commissionPolicy.findFirst({
      where: { categoryId: null, isActive: true },
    }));

  let customerPlatformFee = 0;
  let providerCommission = 0;
  const mode = policy?.mode || CommissionMode.BOTH;

  if (policy) {
    const pct = Number(policy.providerPercent);
    const custFee = Number(policy.customerPlatformFee);
    const fixed = Number(policy.fixedFee);

    if (mode === CommissionMode.PROVIDER_PERCENT) {
      providerCommission = Number(((subtotal * pct) / 100).toFixed(2));
    } else if (mode === CommissionMode.CUSTOMER_FEE) {
      customerPlatformFee = custFee;
    } else if (mode === CommissionMode.BOTH) {
      providerCommission = Number(((subtotal * pct) / 100).toFixed(2));
      customerPlatformFee = custFee;
    } else if (mode === CommissionMode.FIXED_FEE) {
      providerCommission = fixed;
    }
  }

  const totalCustomerPay = Number((subtotal + gstAmount + customerPlatformFee).toFixed(2));
  const providerNetPayout = Number(Math.max(0, subtotal - providerCommission).toFixed(2));
  const totalPlatformEarned = Number((providerCommission + customerPlatformFee).toFixed(2));

  return {
    serviceSubtotal: subtotal,
    gstAmount,
    customerPlatformFee,
    providerCommission,
    totalCustomerPay,
    providerNetPayout,
    totalPlatformEarned,
    policyMode: mode,
  };
}

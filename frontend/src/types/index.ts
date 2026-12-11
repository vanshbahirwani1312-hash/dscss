export type UserRole = 'CUSTOMER' | 'PROVIDER' | 'ADMIN' | 'SUPER_ADMIN';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  customerProfile?: {
    id: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  providerProfile?: {
    id: string;
    businessName: string;
    city: string;
    approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED' | 'SUSPENDED';
    ratingAvg: string;
    totalEarnings: string;
    pendingPayout: string;
  };
  adminProfile?: {
    id: string;
    title: string;
    permissions: string[];
  };
}

export interface ServiceCategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  isActive?: boolean;
  services?: { id: string; name: string; suggestedPrice: string; pricingType: string }[];
}

export interface CommissionPolicyItem {
  id: string;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  mode: 'PROVIDER_PERCENT' | 'CUSTOMER_FEE' | 'BOTH' | 'FIXED_FEE';
  providerPercent: string;
  customerPlatformFee: string;
  fixedFee: string;
  isActive: boolean;
}

export interface ProviderServiceItem {
  id: string;
  title: string;
  description: string;
  pricingType: string;
  basePrice: string;
  durationMinutes: number;
  materialsIncluded: boolean;
  isApproved: boolean;
  isActive: boolean;
  bookingCount: number;
  category: { id: string; name: string };
  provider: {
    id: string;
    userId?: string;
    businessName: string;
    city: string;
    state: string;
    ratingAvg: string;
    ratingCount: number;
    yearsExperience: number;
    approvalStatus: string;
    verifiedAt?: string;
  };
  packages: { id: string; name: string; price: string; durationMinutes: number }[];
  addons: { id: string; name: string; price: string }[];
}

export interface BookingItem {
  id: string;
  bookingCode: string;
  scheduledDate: string;
  scheduledSlot: string;
  serviceAddressText: string;
  city: string;
  baseAmount: string;
  gstAmount: string;
  customerPlatformFee: string;
  providerCommission: string;
  totalCustomerPay: string;
  providerNetPayout: string;
  status: string;
  paymentStatus: string;
  providerService: { id: string; title: string };
  provider: { id: string; userId?: string; businessName: string; city: string; gstin?: string };
  customer: { user: { id?: string; fullName: string; phone: string } };
  invoice?: {
    id: string;
    invoiceNumber: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    grandTotal: string;
    paymentStatus: string;
  };
  proofOfWork?: {
    id: string;
    reportCode: string;
    beforePhotos: string[];
    afterPhotos: string[];
    workSummary: string;
    materialsUsed?: string;
    completedAt: string;
  };
}

export interface QuotationItem {
  id: string;
  quotationCode: string;
  serviceTitle: string;
  workDescription: string;
  serviceAddress: string;
  preferredDate: string;
  labourCharge: string;
  materialCharge: string;
  additionalCharge: string;
  discount: string;
  gstAmount: string;
  totalAmount: string;
  estimatedDuration?: string;
  validUntil?: string;
  terms?: string;
  customerModNote?: string;
  status: string;
  customer: { user: { id?: string; fullName: string; phone: string } };
  provider: { id: string; userId?: string; businessName: string; city: string };
}

export interface ConversationItem {
  id: string;
  participantA: string;
  participantB: string;
  otherParticipant?: { id: string; fullName: string; role: string } | null;
  subject?: string;
  lastMessageAt: string;
  booking?: { bookingCode: string; status: string };
  messages: { body: string; createdAt: string }[];
}

export interface MessageItem {
  id: string;
  body: string;
  attachmentUrl?: string;
  attachmentType?: 'IMAGE' | 'PDF';
  createdAt: string;
  sender: { id: string; fullName: string; role: string };
}

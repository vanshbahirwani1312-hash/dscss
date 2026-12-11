import { describe, it, expect } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../backend/src/server';
import {
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../backend/src/services/razorpay.service';

const app = createApp();

describe('SevaSetu Production Security & API Verification', () => {
  it('1. Rejects unauthenticated access to Admin Overview', async () => {
    const res = await request(app).get('/api/admin/overview');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('2. Rejects unauthenticated access to Protected Bookings API', async () => {
    const res = await request(app).get('/api/bookings');
    expect(res.status).toBe(401);
  });

  it('3. Validates Indian mobile (+91) & password rules on customer registration', async () => {
    const res = await request(app).post('/api/auth/register/customer').send({
      fullName: 'Test User',
      email: 'invalid-email',
      phone: '12345',
      password: '123',
      city: 'Ahmedabad',
      state: 'Gujarat',
      pincode: '3800',
      otpCode: '12',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('4. Verifies HMAC-SHA256 Razorpay Checkout & Webhook Signatures accurately', () => {
    process.env.RAZORPAY_KEY_SECRET = 'test_secret_key_123';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_456';

    const orderId = 'order_Test123';
    const paymentId = 'pay_Test456';
    const validSig = crypto
      .createHmac('sha256', 'test_secret_key_123')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
      })
    ).toBe(true);

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: '0000000000000000000000000000000000000000000000000000000000000000',
      })
    ).toBe(false);

    const webhookPayload = JSON.stringify({ event: 'payment.captured' });
    const webhookSig = crypto
      .createHmac('sha256', 'test_webhook_secret_456')
      .update(webhookPayload)
      .digest('hex');

    expect(verifyRazorpayWebhookSignature(webhookPayload, webhookSig)).toBe(true);
  });
});

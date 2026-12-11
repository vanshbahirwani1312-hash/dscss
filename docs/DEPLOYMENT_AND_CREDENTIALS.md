# SevaSetu Deployment & External Credentials Checklist

## 1. Remaining External Credentials Required for Commercial Launch
1. **PostgreSQL 15+ Database (`DATABASE_URL`)**: Managed PostgreSQL instance (AWS RDS, Supabase, or Neon) with SSL enabled (`?sslmode=require`) and automated daily snapshots.
2. **JWT Cryptographic Secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`)**: Generate two independent 64-character hex strings (`openssl rand -hex 32`).
3. **Bootstrap Super Admin (`INITIAL_SUPERADMIN_EMAIL`, `INITIAL_SUPERADMIN_PASSWORD`)**: Set a strong password (>=12 chars) in `.env` before running `npx prisma db seed`. No default password is hardcoded in source code.
4. **Razorpay Live Account (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`)**: Complete Razorpay KYC, switch from `rzp_test_` to `rzp_live_`, and configure webhook `https://api.yourdomain.com/api/webhooks/razorpay` for `payment.captured`.
5. **India DLT SMS OTP Gateway (`MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`)**: Register Sender ID and DLT OTP template on TRAI DLT portal and set `SMS_PROVIDER="msg91"`.
6. **Firebase Cloud Messaging (`FCM_*`)**: Add `google-services.json` (Android) and `GoogleService-Info.plist` (iOS) for native push notifications.
7. **Apple App Store & Google Play Store Accounts**: Apple Developer Program ($99/yr) for Xcode signing/App Store Connect and Google Play Console ($25 one-time) for signed `.aab` upload.

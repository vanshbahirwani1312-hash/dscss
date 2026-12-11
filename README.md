# SevaSetu – Complete Indian Service Marketplace & Business Platform
**Tagline:** India’s Services. All Connected.

## Project Structure
- `frontend/` — React 18, TypeScript, Tailwind CSS, Vite, Razorpay Checkout integration.
- `backend/` — Node.js, Express, TypeScript, Prisma ORM, Zod validation, JWT RBAC, Socket.IO realtime, Razorpay & Webhook verification.
- `database/` — PostgreSQL Prisma schema (`schema.prisma`) & baseline SQL migration.
- `mobile/` — Capacitor 6 Android & iOS project configuration and native permissions.
- `tests/` — Vitest + Supertest security and Razorpay signature verification suite.
- `docs/` — Production deployment & external credentials checklist.

## 1. Installation & Environment Setup
```bash
cp .env.example .env
# Edit .env and set DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, INITIAL_SUPERADMIN_PASSWORD, and Razorpay test keys
npm run install:all
```

## 2. Database Migration & Super Admin Bootstrap
```bash
cd backend
npx prisma generate
npx prisma migrate dev --name init
npx prisma db seed
```

## 3. Start Backend & Frontend
```bash
# Terminal 1 (API + Socket.IO on http://localhost:5000)
npm run dev:backend

# Terminal 2 (Frontend on http://localhost:5173)
npm run dev:frontend
```

## 4. Android & iOS Builds (Capacitor)
```bash
npm run build:frontend
cd mobile
npm install
npx cap add android
npx cap add ios
npx cap sync
```
- **Android**: Run `npx cap open android` -> Android Studio -> *Build > Generate Signed Bundle / APK*.
- **iOS**: Run `npx cap open ios` -> Xcode -> configure Signing & Capabilities -> *Product > Archive*.

## 5. Run Automated Tests
```bash
cd backend
npm test
```

import { PrismaClient, UserRole, AccountStatus, PricingType, CommissionMode } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding SevaSetu service categories, commission policies, and bootstrap Super Admin...');

  const superAdminEmail = process.env.INITIAL_SUPERADMIN_EMAIL || 'owner@sevasetu.in';
  const superAdminPhone = process.env.INITIAL_SUPERADMIN_PHONE || '+919999999999';
  const superAdminPass = process.env.INITIAL_SUPERADMIN_PASSWORD;

  if (!superAdminPass || superAdminPass.length < 10) {
    throw new Error(
      'INITIAL_SUPERADMIN_PASSWORD must be set in .env (minimum 10 characters) before running prisma db seed.'
    );
  }

  const passwordHash = await bcrypt.hash(superAdminPass, 12);

  const adminUser = await prisma.user.upsert({
    where: { email: superAdminEmail },
    update: {},
    create: {
      fullName: 'SevaSetu Platform Owner',
      email: superAdminEmail,
      phone: superAdminPhone,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      status: AccountStatus.ACTIVE,
      isEmailVerified: true,
      isPhoneVerified: true,
      adminProfile: {
        create: {
          title: 'Founder & Super Admin',
          permissions: ['ALL'],
        },
      },
    },
  });

  await prisma.commissionPolicy.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      mode: CommissionMode.BOTH,
      providerPercent: 10.0,
      customerPlatformFee: 49.0,
      fixedFee: 0,
      isActive: true,
    },
  });

  const defaultSettings = [
    { key: 'AUTO_APPROVE_PROVIDERS', value: 'false' },
    { key: 'AUTO_PUBLISH_PROVIDER_SERVICES', value: 'false' },
    { key: 'DEFAULT_GST_PERCENT', value: '18' },
    { key: 'SUPPORT_PHONE', value: '+91-79-4000-7382' },
    { key: 'SUPPORT_EMAIL', value: 'support@sevasetu.in' },
  ];
  for (const s of defaultSettings) {
    await prisma.platformSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }

  const categoriesData = [
    {
      name: 'Plumbing',
      slug: 'plumbing',
      icon: 'wrench',
      description: 'Tap repair, pipe leakage, bathroom fittings, motor & water tank services',
      services: [
        { name: 'Pipe Leakage Repair', suggestedPrice: 399, pricingType: PricingType.STARTING_FROM },
        { name: 'Tap & Mixer Installation', suggestedPrice: 299, pricingType: PricingType.STARTING_FROM },
        { name: 'Bathroom Pipeline Fitting', suggestedPrice: 1499, pricingType: PricingType.STARTING_FROM },
      ],
    },
    {
      name: 'Electrical Services',
      slug: 'electrical',
      icon: 'zap',
      description: 'MCB/DB box repair, inverter wiring, fan & geyser installation',
      services: [
        { name: 'MCB & Short Circuit Troubleshooting', suggestedPrice: 349, pricingType: PricingType.PER_VISIT },
        { name: 'Ceiling Fan & Chandelier Installation', suggestedPrice: 249, pricingType: PricingType.PER_UNIT },
      ],
    },
    {
      name: 'AC & HVAC Services',
      slug: 'ac-hvac',
      icon: 'wind',
      description: 'Split/Window AC foam-jet servicing, gas refill, installation & PCB repair',
      services: [
        { name: 'Foam-Jet Split AC Deep Service', suggestedPrice: 599, pricingType: PricingType.FIXED },
        { name: 'Split AC Installation', suggestedPrice: 1499, pricingType: PricingType.FIXED },
      ],
    },
    {
      name: 'Home & Deep Cleaning',
      slug: 'home-cleaning',
      icon: 'sparkles',
      description: 'Full home deep sanitization, sofa shampooing, kitchen & bathroom descaling',
      services: [
        { name: '2BHK Full Home Deep Cleaning', suggestedPrice: 2999, pricingType: PricingType.FIXED },
      ],
    },
    {
      name: 'Carpentry & Interior Work',
      slug: 'carpentry-interior',
      icon: 'hammer',
      description: 'Modular furniture repair, door locks, laminate & plywood woodwork',
      services: [
        { name: 'Door Lock & Hinge Repair', suggestedPrice: 299, pricingType: PricingType.STARTING_FROM },
      ],
    },
    {
      name: 'Appliance Repair',
      slug: 'appliance-repair',
      icon: 'cpu',
      description: 'Washing machine, refrigerator, microwave & RO water purifier servicing',
      services: [
        { name: 'RO Water Purifier Service', suggestedPrice: 450, pricingType: PricingType.PER_VISIT },
      ],
    },
    {
      name: 'Pest Control',
      slug: 'pest-control',
      icon: 'shield',
      description: 'Herbal cockroach gel treatment, termite barrier & rodent control',
      services: [
        { name: 'Odourless Kitchen Cockroach Control', suggestedPrice: 799, pricingType: PricingType.FIXED },
      ],
    },
    {
      name: 'Painting & Waterproofing',
      slug: 'painting-waterproofing',
      icon: 'paintbrush',
      description: 'Interior/exterior emulsion painting & terrace damp-proofing',
      services: [
        { name: 'Terrace & Bathroom Waterproofing', suggestedPrice: 45, pricingType: PricingType.PER_SQFT },
      ],
    },
  ];

  for (let i = 0; i < categoriesData.length; i++) {
    const cat = categoriesData[i];
    const createdCat = await prisma.serviceCategory.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, description: cat.description, icon: cat.icon, sortOrder: i },
      create: {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        icon: cat.icon,
        sortOrder: i,
        isActive: true,
      },
    });

    for (const svc of cat.services) {
      const existing = await prisma.service.findFirst({
        where: { categoryId: createdCat.id, name: svc.name },
      });
      if (!existing) {
        await prisma.service.create({
          data: {
            categoryId: createdCat.id,
            name: svc.name,
            suggestedPrice: svc.suggestedPrice,
            pricingType: svc.pricingType,
            isActive: true,
          },
        });
      }
    }
  }

  console.log(`Seed complete. Super Admin ID: ${adminUser.id} (${superAdminEmail})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

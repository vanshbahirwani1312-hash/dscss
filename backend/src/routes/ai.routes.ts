import { Router } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { ProviderApprovalStatus, UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';

const router = Router();

function getOptionalUser(authHeader?: string): { userId: string; role: UserRole } | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  try {
    return jwt.verify(authHeader.slice(7), env.JWT_ACCESS_SECRET) as { userId: string; role: UserRole };
  } catch {
    return null;
  }
}

async function callExternalLlm(prompt: string): Promise<string | null> {
  if (env.GEMINI_API_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (res.ok) {
        const json: any = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === 'string' && text.trim()) return text.trim();
      }
    } catch {
      // Fallback to built-in catalog-aware AI engine
    }
  }

  if (env.OPENAI_API_KEY) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.4,
        }),
      });
      if (res.ok) {
        const json: any = await res.json();
        const text = json?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) return text.trim();
      }
    } catch {
      // Fallback to built-in catalog-aware AI engine
    }
  }

  return null;
}

router.post('/assist', async (req, res, next) => {
  try {
    const schema = z.object({
      mode: z.enum(['CUSTOMER_FIND', 'PROVIDER_DRAFT', 'ADMIN_INSIGHTS']).default('CUSTOMER_FIND'),
      prompt: z.string().trim().min(2).max(1000),
      city: z.string().trim().optional(),
      categoryId: z.string().uuid().optional(),
    });
    const { mode, prompt, city, categoryId } = schema.parse(req.body);
    const caller = getOptionalUser(req.headers.authorization);

    const [categories, approvedServices] = await Promise.all([
      prisma.serviceCategory.findMany({
        where: { isActive: true },
        include: { services: { where: { isActive: true } } },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.providerService.findMany({
        where: {
          isActive: true,
          isApproved: true,
          provider: { approvalStatus: ProviderApprovalStatus.APPROVED },
        },
        include: {
          category: { select: { id: true, name: true } },
          provider: { select: { id: true, businessName: true, city: true, ratingAvg: true } },
        },
        take: 40,
      }),
    ]);

    const tokens = prompt
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2);

    const matchedCategories = categories
      .map((cat) => {
        const text = `${cat.name} ${cat.description || ''} ${cat.services.map((s) => s.name).join(' ')}`.toLowerCase();
        const score = tokens.reduce((acc, t) => acc + (text.includes(t) ? 1 : 0), 0) + (cat.id === categoryId ? 3 : 0);
        return { cat, score };
      })
      .sort((a, b) => b.score - a.score);

    const topCategory = matchedCategories[0]?.score > 0 ? matchedCategories[0].cat : categories[0];

    const matchedServices = approvedServices
      .map((svc) => {
        const text = `${svc.title} ${svc.description} ${svc.category.name} ${svc.provider.businessName} ${svc.provider.city}`.toLowerCase();
        let score = tokens.reduce((acc, t) => acc + (text.includes(t) ? 2 : 0), 0);
        if (city && svc.provider.city.toLowerCase().includes(city.toLowerCase())) score += 2;
        if (topCategory && svc.categoryId === topCategory.id) score += 1;
        return { svc, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => ({
        id: x.svc.id,
        title: x.svc.title,
        basePrice: Number(x.svc.basePrice),
        categoryName: x.svc.category.name,
        categoryId: x.svc.categoryId,
        businessName: x.svc.provider.businessName,
        city: x.svc.provider.city,
        ratingAvg: Number(x.svc.provider.ratingAvg || 5),
      }));

    if (mode === 'PROVIDER_DRAFT') {
      const refPrices = topCategory?.services.map((s) => Number(s.suggestedPrice)).filter((p) => p > 0) || [499];
      const suggestedBasePrice = refPrices.length
        ? Math.round(refPrices.reduce((a, b) => a + b, 0) / refPrices.length)
        : 499;
      const cleanTitle = prompt.length > 60 ? prompt.slice(0, 60).trim() : prompt.trim();
      const draftDescription = `Professional ${cleanTitle} by trained technicians. Includes full inspection, standard tools, transparent INR pricing, safety check, and post-service cleanup with warranty on workmanship.`;

      const llmText = await callExternalLlm(
        `You are SevaSetu AI for Indian service providers. Category: ${topCategory?.name || 'General'}. User idea: "${prompt}". Write a crisp 2-sentence professional service description with scope, inclusions, and warranty in plain text.`
      );

      return res.json({
        success: true,
        data: {
          mode,
          engine: llmText ? 'llm' : 'sevasetu-smart',
          reply:
            llmText ||
            `Suggested ${topCategory?.name || 'Service'} listing ready at ₹${suggestedBasePrice} based on SevaSetu catalog benchmarks.`,
          suggestedDraft: {
            categoryId: topCategory?.id || '',
            categoryName: topCategory?.name || '',
            title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
            description: llmText || draftDescription,
            suggestedPrice: suggestedBasePrice,
          },
        },
      });
    }

    if (mode === 'ADMIN_INSIGHTS') {
      if (!caller || (caller.role !== UserRole.ADMIN && caller.role !== UserRole.SUPER_ADMIN)) {
        return res.status(403).json({ success: false, message: 'Admin access required for AI insights.' });
      }
      const [pendingProviders, pendingServices, totalBookings, policy] = await Promise.all([
        prisma.provider.count({ where: { approvalStatus: ProviderApprovalStatus.PENDING } }),
        prisma.providerService.count({ where: { isApproved: false } }),
        prisma.booking.count(),
        prisma.commissionPolicy.findFirst({ where: { categoryId: null, isActive: true } }),
      ]);

      const contextSummary = `Platform Status: ${categories.length} active categories, ${approvedServices.length} live approved services, ${pendingProviders} pending provider verification(s), ${pendingServices} pending catalog service(s), ${totalBookings} total bookings. Active fee policy: ${policy?.mode || 'BOTH'} (Provider ${policy?.providerPercent || 10}%, Customer Fee ₹${policy?.customerPlatformFee || 49}).`;

      const llmText = await callExternalLlm(
        `You are SevaSetu Operations AI. Analyze these live marketplace metrics and give 3 concise action recommendations for the Super Admin:\n${contextSummary}\nAdmin question: ${prompt}`
      );

      const fallbackReply = `${contextSummary}\n\nRecommended Actions:\n1. ${
        pendingProviders > 0
          ? `Review ${pendingProviders} pending provider verification(s) to grow verified supply.`
          : 'All registered providers are reviewed.'
      }\n2. ${
        pendingServices > 0
          ? `Approve or reject ${pendingServices} pending service catalog item(s) waiting in the queue.`
          : 'Service catalog queue is clear.'
      }\n3. Monitor top categories (${categories.slice(0, 3).map((c) => c.name).join(', ')}) and tune provider % vs customer fee to balance conversion.`;

      return res.json({
        success: true,
        data: {
          mode,
          engine: llmText ? 'llm' : 'sevasetu-smart',
          reply: llmText || fallbackReply,
        },
      });
    }

    // CUSTOMER_FIND
    const catalogBenchmarks = (topCategory?.services || [])
      .map((s) => `${s.name} (~₹${Number(s.suggestedPrice)})`)
      .slice(0, 3)
      .join(', ');

    const llmPrompt = `You are SevaSetu AI, an Indian home & business services advisor. User request: "${prompt}"${
      city ? ` in ${city}` : ''
    }. Best matching category: ${topCategory?.name || 'General'} (${catalogBenchmarks || 'standard INR pricing'}). Live matching listings: ${
      matchedServices.map((s) => `${s.title} by ${s.businessName} in ${s.city} at ₹${s.basePrice}`).join('; ') || 'none approved yet'
    }. Reply in 2-3 concise sentences helping the customer choose or request a custom quotation.`;

    const llmText = await callExternalLlm(llmPrompt);
    const fallbackReply = matchedServices.length
      ? `Found ${matchedServices.length} matching service(s) under ${topCategory?.name || 'SevaSetu'}: ${matchedServices
          .map((s) => `${s.title} (${s.businessName}, ${s.city}) from ₹${s.basePrice}`)
          .join(' • ')}. You can book directly or click Request Quote for a custom estimate.`
      : `Best category match: ${topCategory?.name || 'Service Catalog'}${
          catalogBenchmarks ? ` (typical rates: ${catalogBenchmarks})` : ''
        }. No approved live providers matched "${prompt}"${city ? ` in ${city}` : ''} yet — try clearing the city filter or request a custom quotation once providers are approved.`;

    return res.json({
      success: true,
      data: {
        mode,
        engine: llmText ? 'llm' : 'sevasetu-smart',
        reply: llmText || fallbackReply,
        recommendedCategoryId: topCategory?.id || null,
        recommendedCategoryName: topCategory?.name || null,
        matchedServices,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

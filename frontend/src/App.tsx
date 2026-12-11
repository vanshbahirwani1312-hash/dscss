import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  MapPin,
  ShieldCheck,
  Wrench,
  FileCheck2,
  MessageSquare,
  LogOut,
  Server,
  Star,
  Send,
  FileText,
  Sparkles,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import { apiRequest, getAccessToken, setAccessToken } from './services/api';
import {
  AuthUser,
  ServiceCategory,
  ProviderServiceItem,
  BookingItem,
  QuotationItem,
  ConversationItem,
  MessageItem,
  CommissionPolicyItem,
} from './types';
import { AuthModal } from './components/AuthModal';

declare global {
  interface Window {
    Razorpay: any;
  }
}

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const SOCKET_ORIGIN = API_BASE.startsWith('http') ? API_BASE.replace(/\/api\/?$/, '') : window.location.origin;

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'LOGIN' | 'REGISTER_CUSTOMER' | 'REGISTER_PROVIDER'>('LOGIN');
  const [activeTab, setActiveTab] = useState<
    'MARKETPLACE' | 'BOOKINGS' | 'QUOTATIONS' | 'CHAT' | 'PROVIDER_SERVICES' | 'ADMIN'
  >('MARKETPLACE');

  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ProviderServiceItem[]>([]);
  const [myServices, setMyServices] = useState<ProviderServiceItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [quotations, setQuotations] = useState<QuotationItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvoId, setActiveConvoId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const socketRef = useRef<Socket | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Admin states
  const [adminOverview, setAdminOverview] = useState<any>(null);
  const [pendingProviders, setPendingProviders] = useState<any[]>([]);
  const [adminServices, setAdminServices] = useState<any[]>([]);
  const [adminCategories, setAdminCategories] = useState<ServiceCategory[]>([]);
  const [commissionPolicies, setCommissionPolicies] = useState<CommissionPolicyItem[]>([]);
  const [serverHealth, setServerHealth] = useState<any>(null);

  // Commission Policy Editor state
  const [policyCategoryId, setPolicyCategoryId] = useState<string>('');
  const [policyMode, setPolicyMode] = useState<'BOTH' | 'PROVIDER_PERCENT' | 'CUSTOMER_FEE' | 'FIXED_FEE'>('BOTH');
  const [policyProviderPercent, setPolicyProviderPercent] = useState<number>(10);
  const [policyCustomerFee, setPolicyCustomerFee] = useState<number>(49);
  const [policyFixedFee, setPolicyFixedFee] = useState<number>(0);

  // Category Creation state
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Marketplace Filters
  const [searchQ, setSearchQ] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [cityFilter, setCityFilter] = useState('');

  // Booking Modal
  const [bookingTarget, setBookingTarget] = useState<ProviderServiceItem | null>(null);
  const [bookingDate, setBookingDate] = useState('2026-12-12');
  const [bookingSlot, setBookingSlot] = useState('10:00 AM - 12:00 PM');
  const [bookingAddress, setBookingAddress] = useState('');

  // Quotation Request Modal (Customer)
  const [quoteTarget, setQuoteTarget] = useState<ProviderServiceItem | null>(null);
  const [quoteTitle, setQuoteTitle] = useState('');
  const [quoteWorkDesc, setQuoteWorkDesc] = useState('');
  const [quoteAddress, setQuoteAddress] = useState('');
  const [quoteDate, setQuoteDate] = useState('2026-12-15');

  // Quotation Send/Revise Modal (Provider)
  const [sendQuoteTarget, setSendQuoteTarget] = useState<QuotationItem | null>(null);
  const [qLabour, setQLabour] = useState(500);
  const [qMaterial, setQMaterial] = useState(0);
  const [qAdditional, setQAdditional] = useState(0);
  const [qDiscount, setQDiscount] = useState(0);
  const [qDuration, setQDuration] = useState('2 Hours');
  const [qTerms, setQTerms] = useState('Standard 30-day service warranty included.');

  // Banners
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Proof of Work Modal
  const [powTargetBooking, setPowTargetBooking] = useState<BookingItem | null>(null);
  const [powSummary, setPowSummary] = useState('');
  const [powMaterials, setPowMaterials] = useState('');
  const [powAfterPhotoUrl, setPowAfterPhotoUrl] = useState('');

  // Provider New Service Form & Edit Form
  const [newSvcTitle, setNewSvcTitle] = useState('');
  const [newSvcCategory, setNewSvcCategory] = useState('');
  const [newSvcDesc, setNewSvcDesc] = useState('');
  const [newSvcPrice, setNewSvcPrice] = useState(499);
  const [newSvcPricingType, setNewSvcPricingType] = useState('STARTING_FROM');

  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editSvcTitle, setEditSvcTitle] = useState('');
  const [editSvcDesc, setEditSvcDesc] = useState('');
  const [editSvcPrice, setEditSvcPrice] = useState(0);
  const [editSvcPricingType, setEditSvcPricingType] = useState('STARTING_FROM');
  const [editSvcActive, setEditSvcActive] = useState(true);

  // AI Assistant States
  const [showAiBox, setShowAiBox] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<{
    reply: string;
    recommendedCategoryId?: string | null;
    recommendedCategoryName?: string | null;
    marketComparison?: {
      categoryName: string;
      unitLabel: string;
      outsideMarketMin: number;
      outsideMarketMax: number;
      outsideMarketAverage: number;
      platformAverage: number;
      platformSource: string;
      savingsAmount: number;
      savingsPercent: number;
      marketNote: string;
      verdict: string;
    };
    matchedServices?: Array<{
      id: string;
      title: string;
      basePrice: number;
      categoryName: string;
      businessName: string;
      city: string;
      ratingAvg: number;
    }>;
  } | null>(null);
  const [adminAiPrompt, setAdminAiPrompt] = useState('Analyze pending approvals, categories, and commission health.');
  const [adminAiReply, setAdminAiReply] = useState<string | null>(null);
  const [adminAiLoading, setAdminAiLoading] = useState(false);

  async function loadPublicCatalog() {
    try {
      const [catRes, svcRes] = await Promise.all([
        apiRequest<ServiceCategory[]>('/marketplace/categories'),
        apiRequest<ProviderServiceItem[]>(
          `/marketplace/services?q=${encodeURIComponent(searchQ)}&categoryId=${encodeURIComponent(selectedCategory)}&city=${encodeURIComponent(cityFilter)}`
        ),
      ]);
      setCategories(catRes.data);
      setServices(svcRes.data);
      if (!newSvcCategory && catRes.data[0]) {
        setNewSvcCategory(catRes.data[0].id);
      }
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function loadAuthenticatedData(currentUser: AuthUser) {
    try {
      const [meRes, bRes, qRes, cRes] = await Promise.all([
        apiRequest<AuthUser>('/auth/me'),
        apiRequest<BookingItem[]>('/bookings'),
        apiRequest<QuotationItem[]>('/bookings/quotations'),
        apiRequest<ConversationItem[]>('/chat/conversations'),
      ]);
      const freshUser = meRes.data || currentUser;
      setUser(freshUser);
      setBookings(bRes.data);
      setQuotations(qRes.data);
      setConversations(cRes.data);

      if (freshUser.role === 'PROVIDER') {
        const mySvcRes = await apiRequest<ProviderServiceItem[]>('/marketplace/provider/my-services');
        setMyServices(mySvcRes.data);
      }

      if (freshUser.role === 'ADMIN' || freshUser.role === 'SUPER_ADMIN') {
        const [ovRes, provRes, healthRes, svcRes, catRes, polRes] = await Promise.all([
          apiRequest('/admin/overview'),
          apiRequest('/admin/providers'),
          apiRequest('/admin/server-health'),
          apiRequest<any[]>('/admin/provider-services'),
          apiRequest<ServiceCategory[]>('/admin/categories'),
          apiRequest<CommissionPolicyItem[]>('/admin/commission-policies'),
        ]);
        setAdminOverview(ovRes.data);
        setPendingProviders(provRes.data);
        setServerHealth(healthRes.data);
        setAdminServices(svcRes.data);
        setAdminCategories(catRes.data);
        setCommissionPolicies(polRes.data);

        const globalPol = polRes.data.find((p) => !p.categoryId) || polRes.data[0];
        if (globalPol) {
          setPolicyCategoryId(globalPol.categoryId || '');
          setPolicyMode(globalPol.mode);
          setPolicyProviderPercent(Number(globalPol.providerPercent));
          setPolicyCustomerFee(Number(globalPol.customerPlatformFee));
          setPolicyFixedFee(Number(globalPol.fixedFee));
        }
      }
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  useEffect(() => {
    loadPublicCatalog();
    if (getAccessToken()) {
      apiRequest<AuthUser>('/auth/me')
        .then((res) => {
          setUser(res.data);
          loadAuthenticatedData(res.data);
          if (res.data.role === 'ADMIN' || res.data.role === 'SUPER_ADMIN') {
            setActiveTab('ADMIN');
          }
        })
        .catch(() => setAccessToken(null));
    }
  }, []);

  useEffect(() => {
    loadPublicCatalog();
  }, [searchQ, selectedCategory, cityFilter]);

  // Socket.IO connection for live chat recording
  useEffect(() => {
    const token = getAccessToken();
    if (!user || !token) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }

    const socket = io(SOCKET_ORIGIN, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('message:received', (incoming: MessageItem) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [...prev, incoming];
      });
    });

    socket.on('notification:new', () => {
      loadAuthenticatedData(user);
      loadPublicCatalog();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?.id]);

  useEffect(() => {
    if (activeConvoId && socketRef.current) {
      socketRef.current.emit('conversation:join', activeConvoId);
    }
  }, [activeConvoId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleLogout() {
    setAccessToken(null);
    setUser(null);
    setBookings([]);
    setQuotations([]);
    setConversations([]);
    setMessages([]);
    setActiveConvoId(null);
    setMyServices([]);
    setAdminOverview(null);
    setActiveTab('MARKETPLACE');
  }

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!bookingTarget) return;
    setErrorBanner(null);
    try {
      const res = await apiRequest<BookingItem>('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          providerServiceId: bookingTarget.id,
          scheduledDate: bookingDate,
          scheduledSlot: bookingSlot,
          serviceAddressText: bookingAddress,
          city: bookingTarget.provider.city,
        }),
      });
      setStatusBanner(`Booking ${res.data.bookingCode} created! Total Payable: ₹${res.data.totalCustomerPay}`);
      setBookingTarget(null);
      setBookingAddress('');
      if (user) loadAuthenticatedData(user);
      setActiveTab('BOOKINGS');
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleRequestQuotation(e: React.FormEvent) {
    e.preventDefault();
    if (!quoteTarget) return;
    setErrorBanner(null);
    try {
      const res = await apiRequest<QuotationItem>('/bookings/quotations/request', {
        method: 'POST',
        body: JSON.stringify({
          providerId: quoteTarget.provider.id,
          serviceTitle: quoteTitle.trim(),
          workDescription: quoteWorkDesc.trim(),
          serviceAddress: quoteAddress.trim(),
          preferredDate: quoteDate,
        }),
      });
      setStatusBanner(`Quotation request ${res.data.quotationCode} sent to ${quoteTarget.provider.businessName}!`);
      setQuoteTarget(null);
      setQuoteWorkDesc('');
      setQuoteAddress('');
      if (user) await loadAuthenticatedData(user);
      setActiveTab('QUOTATIONS');
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleSendQuotation(e: React.FormEvent) {
    e.preventDefault();
    if (!sendQuoteTarget) return;
    setErrorBanner(null);
    try {
      await apiRequest(`/bookings/quotations/${sendQuoteTarget.id}/send`, {
        method: 'PATCH',
        body: JSON.stringify({
          labourCharge: Number(qLabour),
          materialCharge: Number(qMaterial),
          additionalCharge: Number(qAdditional),
          discount: Number(qDiscount),
          estimatedDuration: qDuration,
          terms: qTerms,
        }),
      });
      setStatusBanner(`Quotation ${sendQuoteTarget.quotationCode} sent to customer!`);
      setSendQuoteTarget(null);
      if (user) loadAuthenticatedData(user);
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleRespondQuotation(
    quotationId: string,
    action: 'ACCEPT' | 'REJECT' | 'REQUEST_MODIFICATION'
  ) {
    setErrorBanner(null);
    try {
      let modificationNote: string | undefined;
      if (action === 'REQUEST_MODIFICATION') {
        modificationNote = window.prompt('Enter your modification / price revision note:') || undefined;
        if (!modificationNote) return;
      }
      await apiRequest(`/bookings/quotations/${quotationId}/respond`, {
        method: 'PATCH',
        body: JSON.stringify({ action, modificationNote }),
      });
      setStatusBanner(
        action === 'ACCEPT'
          ? 'Quotation accepted & converted into a confirmed booking!'
          : `Quotation updated (${action.replace('_', ' ')}).`
      );
      if (user) await loadAuthenticatedData(user);
      if (action === 'ACCEPT') setActiveTab('BOOKINGS');
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleRazorpayCheckout(booking: BookingItem) {
    setErrorBanner(null);
    try {
      const orderRes = await apiRequest<{ orderId: string; amount: number; currency: string; keyId: string }>(
        '/payments/razorpay/order',
        {
          method: 'POST',
          body: JSON.stringify({ bookingId: booking.id }),
        }
      );

      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout SDK failed to load. Check internet connectivity.');
      }

      const rzp = new window.Razorpay({
        key: orderRes.data.keyId,
        amount: orderRes.data.amount,
        currency: orderRes.data.currency,
        name: 'SevaSetu India',
        description: `Service Booking ${booking.bookingCode}`,
        order_id: orderRes.data.orderId,
        handler: async (response: any) => {
          await apiRequest('/payments/razorpay/verify', {
            method: 'POST',
            body: JSON.stringify({
              bookingId: booking.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          });
          setStatusBanner(`Payment verified for ${booking.bookingCode}!`);
          if (user) loadAuthenticatedData(user);
        },
        theme: { color: '#1D4ED8' },
      });
      rzp.open();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleBookingTransition(bookingId: string, status: string) {
    setErrorBanner(null);
    try {
      await apiRequest(`/bookings/${bookingId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setStatusBanner(`Booking updated to ${status}`);
      if (user) loadAuthenticatedData(user);
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleSubmitPow(e: React.FormEvent) {
    e.preventDefault();
    if (!powTargetBooking) return;
    setErrorBanner(null);
    try {
      await apiRequest(`/bookings/${powTargetBooking.id}/proof-of-work`, {
        method: 'POST',
        body: JSON.stringify({
          afterPhotos: [powAfterPhotoUrl],
          workSummary: powSummary,
          materialsUsed: powMaterials,
        }),
      });
      setStatusBanner(`Proof of Work report published for ${powTargetBooking.bookingCode}!`);
      setPowTargetBooking(null);
      setPowSummary('');
      setPowMaterials('');
      setPowAfterPhotoUrl('');
      if (user) loadAuthenticatedData(user);
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleCreateProviderService(e: React.FormEvent) {
    e.preventDefault();
    setErrorBanner(null);
    try {
      await apiRequest('/marketplace/provider/my-services', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: newSvcCategory,
          title: newSvcTitle.trim(),
          description: newSvcDesc.trim(),
          pricingType: newSvcPricingType,
          basePrice: Number(newSvcPrice),
          durationMinutes: 60,
        }),
      });
      setNewSvcTitle('');
      setNewSvcDesc('');
      setStatusBanner('New service added! Submitted to Admin for catalog approval.');
      if (user) await loadAuthenticatedData(user);
      loadPublicCatalog();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  function startEditingService(svc: ProviderServiceItem) {
    setEditingServiceId(svc.id);
    setEditSvcTitle(svc.title);
    setEditSvcDesc(svc.description);
    setEditSvcPrice(Number(svc.basePrice));
    setEditSvcPricingType(svc.pricingType || 'STARTING_FROM');
    setEditSvcActive(svc.isActive);
  }

  async function handleSaveServiceEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingServiceId) return;
    setErrorBanner(null);
    try {
      await apiRequest(`/marketplace/provider/my-services/${editingServiceId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editSvcTitle.trim(),
          description: editSvcDesc.trim(),
          basePrice: Number(editSvcPrice),
          pricingType: editSvcPricingType,
          isActive: editSvcActive,
        }),
      });
      setStatusBanner('Service price and details updated!');
      setEditingServiceId(null);
      if (user) await loadAuthenticatedData(user);
      loadPublicCatalog();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleApproveProvider(providerId: string, approvalStatus: 'APPROVED' | 'REJECTED') {
    setErrorBanner(null);
    try {
      await apiRequest(`/admin/providers/${providerId}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ approvalStatus, approveAllServices: true }),
      });
      setStatusBanner(`Provider status updated to ${approvalStatus}`);
      if (user) loadAuthenticatedData(user);
      loadPublicCatalog();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleAdminServiceApproval(serviceId: string, approve: boolean) {
    setErrorBanner(null);
    try {
      await apiRequest(`/admin/provider-services/${serviceId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isApproved: approve, isActive: approve }),
      });
      setStatusBanner(approve ? 'Service approved and published to Marketplace!' : 'Service rejected and hidden from Marketplace.');
      if (user) await loadAuthenticatedData(user);
      loadPublicCatalog();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleSaveCommissionPolicy(e: React.FormEvent) {
    e.preventDefault();
    setErrorBanner(null);
    try {
      await apiRequest('/admin/commission-policies', {
        method: 'PUT',
        body: JSON.stringify({
          categoryId: policyCategoryId || null,
          mode: policyMode,
          providerPercent: Number(policyProviderPercent),
          customerPlatformFee: Number(policyCustomerFee),
          fixedFee: Number(policyFixedFee),
        }),
      });
      setStatusBanner('Commission & Customer Platform Fee policy updated!');
      if (user) await loadAuthenticatedData(user);
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setErrorBanner(null);
    try {
      await apiRequest('/admin/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: newCatName.trim(),
          description: newCatDesc.trim() || undefined,
        }),
      });
      setNewCatName('');
      setNewCatDesc('');
      setStatusBanner('New service category created!');
      if (user) await loadAuthenticatedData(user);
      loadPublicCatalog();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleToggleCategory(cat: ServiceCategory) {
    setErrorBanner(null);
    try {
      await apiRequest(`/admin/categories/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      setStatusBanner(`Category "${cat.name}" ${!cat.isActive ? 'activated' : 'disabled'}.`);
      if (user) await loadAuthenticatedData(user);
      loadPublicCatalog();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function openConversation(convoId: string) {
    setActiveConvoId(convoId);
    setErrorBanner(null);
    try {
      const res = await apiRequest<MessageItem[]>(`/chat/conversations/${convoId}/messages`);
      setMessages(res.data);
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function startChat(recipientId: string | undefined, subject: string, bookingId?: string) {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (!recipientId) {
      setErrorBanner('Unable to open chat: recipient account ID unavailable.');
      return;
    }
    setErrorBanner(null);
    try {
      const res = await apiRequest<ConversationItem>('/chat/conversations', {
        method: 'POST',
        body: JSON.stringify({ recipientId, subject, bookingId }),
      });
      await loadAuthenticatedData(user);
      setActiveTab('CHAT');
      await openConversation(res.data.id);
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function sendChatMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConvoId || !chatInput.trim()) return;
    setErrorBanner(null);
    try {
      const res = await apiRequest<MessageItem>(`/chat/conversations/${activeConvoId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: chatInput.trim() }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]));
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConvoId
            ? { ...c, messages: [{ body: res.data.body, createdAt: res.data.createdAt }], lastMessageAt: res.data.createdAt }
            : c
        )
      );
      socketRef.current?.emit('message:sent', {
        conversationId: activeConvoId,
        message: res.data,
      });
      setChatInput('');
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleAskCustomerAi(e: React.FormEvent) {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<any>('/ai/assist', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'CUSTOMER_FIND',
          prompt: aiPrompt.trim(),
          city: cityFilter || undefined,
          categoryId: selectedCategory || undefined,
        }),
      });
      setAiResponse(res.data);
    } catch (e: any) {
      setErrorBanner(e.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleProviderAiDraft() {
    const idea = newSvcTitle.trim() || newSvcDesc.trim() || 'Home repair service';
    setAiLoading(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<any>('/ai/assist', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'PROVIDER_DRAFT',
          prompt: idea,
          categoryId: newSvcCategory || undefined,
        }),
      });
      const draft = res.data?.suggestedDraft;
      const mc = res.data?.marketComparison;
      if (draft) {
        if (draft.categoryId) setNewSvcCategory(draft.categoryId);
        if (draft.title && !newSvcTitle.trim()) setNewSvcTitle(draft.title);
        if (draft.description) setNewSvcDesc(draft.description);
        if (draft.suggestedPrice) setNewSvcPrice(draft.suggestedPrice);
        setStatusBanner(
          mc
            ? `AI drafted listing at ₹${draft.suggestedPrice} (Outside market avg: ₹${mc.outsideMarketAverage}, range ₹${mc.outsideMarketMin}–₹${mc.outsideMarketMax}).`
            : 'SevaSetu AI drafted your service details and suggested INR pricing!'
        );
      }
    } catch (e: any) {
      setErrorBanner(e.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleAdminAiInsights(e: React.FormEvent) {
    e.preventDefault();
    setAdminAiLoading(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<any>('/ai/assist', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'ADMIN_INSIGHTS',
          prompt: adminAiPrompt.trim() || 'Summarize platform status',
        }),
      });
      setAdminAiReply(res.data?.reply || null);
    } catch (e: any) {
      setErrorBanner(e.message);
    } finally {
      setAdminAiLoading(false);
    }
  }

  const pendingProviderRequestsCount = bookings.filter(
    (b) => b.status === 'REQUEST_RECEIVED' || b.status === 'AWAITING_PROVIDER'
  ).length;
  const pendingCatalogServicesCount = adminServices.filter((s) => !s.isApproved).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 font-black text-white shadow">
              SS
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">SevaSetu</span>
              <p className="text-[11px] font-medium text-blue-700">India’s Services. All Connected.</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setActiveTab('MARKETPLACE')}
              className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'MARKETPLACE' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              Marketplace
            </button>
            <button
              onClick={() => {
                setActiveTab('MARKETPLACE');
                setShowAiBox((v) => !v);
              }}
              className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold ${showAiBox ? 'bg-purple-100 text-purple-800' : 'text-purple-700 hover:bg-purple-50'}`}
            >
              <Sparkles className="h-3.5 w-3.5" /> SevaSetu AI
            </button>
            {user && (
              <>
                <button
                  onClick={() => setActiveTab('BOOKINGS')}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'BOOKINGS' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Bookings ({bookings.length})
                  {user.role === 'PROVIDER' && pendingProviderRequestsCount > 0 && (
                    <span className="ml-1 rounded-full bg-orange-500 px-1.5 py-0.5 text-[10px] text-white">
                      {pendingProviderRequestsCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('QUOTATIONS')}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'QUOTATIONS' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Quotations ({quotations.length})
                </button>
                <button
                  onClick={() => {
                    setActiveTab('CHAT');
                    if (user) loadAuthenticatedData(user);
                  }}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'CHAT' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Messages ({conversations.length})
                </button>
              </>
            )}
            {user?.role === 'PROVIDER' && (
              <button
                onClick={() => {
                  setActiveTab('PROVIDER_SERVICES');
                  loadAuthenticatedData(user);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'PROVIDER_SERVICES' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                My Services ({myServices.length})
              </button>
            )}
            {(user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') && (
              <button
                onClick={() => {
                  setActiveTab('ADMIN');
                  if (user) loadAuthenticatedData(user);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'ADMIN' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
              >
                Admin Panel
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <div className="text-right hidden sm:block">
                  <p className="text-xs font-bold text-slate-900">{user.fullName}</p>
                  <p className="text-[10px] font-semibold uppercase text-blue-700">{user.role}</p>
                </div>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <LogOut className="h-3.5 w-3.5" /> Logout
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setAuthInitialMode('LOGIN');
                    setShowAuthModal(true);
                  }}
                  className="rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 shadow-sm"
                >
                  Sign In
                </button>
                <button
                  onClick={() => {
                    setAuthInitialMode('REGISTER_CUSTOMER');
                    setShowAuthModal(true);
                  }}
                  className="rounded-xl border border-blue-700 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                >
                  Register
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 space-y-6">
        {statusBanner && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
            <span>{statusBanner}</span>
            <button onClick={() => setStatusBanner(null)} className="font-bold">✕</button>
          </div>
        )}
        {errorBanner && (
          <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner(null)} className="font-bold">✕</button>
          </div>
        )}

        {activeTab === 'MARKETPLACE' && (
          <section className="space-y-6">
            <div className="rounded-3xl bg-gradient-to-r from-blue-700 to-blue-900 p-6 text-white shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-2xl font-extrabold sm:text-3xl">Book Verified Indian Home & Business Professionals</h1>
                  <p className="mt-1 text-sm text-blue-100">Transparent INR pricing, custom quotations, Razorpay protection & verified Proof of Work reports.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAiBox((v) => !v)}
                  className="flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25"
                >
                  <Sparkles className="h-4 w-4" /> {showAiBox ? 'Hide AI Advisor' : 'Ask SevaSetu AI'}
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Search plumbing, AC repair, wiring..."
                    className="w-full rounded-xl bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:outline-none"
                  />
                </div>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    value={cityFilter}
                    onChange={(e) => setCityFilter(e.target.value)}
                    placeholder="Filter by Indian City (e.g. Ahmedabad)"
                    className="w-full rounded-xl bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:outline-none"
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none"
                >
                  <option value="">All Service Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {showAiBox && (
              <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-purple-900 flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-purple-600" /> SevaSetu AI Service & Price Advisor
                  </h2>
                </div>
                <form onSubmit={handleAskCustomerAi} className="flex flex-wrap gap-2">
                  <input
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Describe your issue (e.g. Split AC cooling issue in Ahmedabad, or tap leakage cost)..."
                    className="flex-1 min-w-[220px] rounded-xl border border-purple-200 px-3 py-2 text-sm focus:border-purple-600 focus:outline-none"
                  />
                  <button
                    disabled={aiLoading}
                    type="submit"
                    className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
                  >
                    {aiLoading ? 'Thinking...' : 'Ask AI'}
                  </button>
                </form>

                {aiResponse && (
                  <div className="rounded-xl bg-purple-50 p-4 text-xs text-slate-800 space-y-3">
                    <p className="leading-relaxed whitespace-pre-line">{aiResponse.reply}</p>

                    {aiResponse.marketComparison && (
                      <div className="rounded-xl border border-purple-200 bg-white p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            Market Rate Comparison ({aiResponse.marketComparison.categoryName})
                          </span>
                          {aiResponse.marketComparison.savingsAmount > 0 && (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              Save ~₹{aiResponse.marketComparison.savingsAmount} ({aiResponse.marketComparison.savingsPercent}% vs outside market)
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="rounded-lg bg-blue-50 p-2.5">
                            <p className="text-[11px] font-semibold text-blue-800">
                              {aiResponse.marketComparison.platformSource === 'live_providers'
                                ? 'SevaSetu Live Providers Avg'
                                : 'SevaSetu Platform Benchmark'}
                            </p>
                            <p className="text-base font-extrabold text-blue-900">
                              ₹{aiResponse.marketComparison.platformAverage}{' '}
                              <span className="text-[11px] font-normal">({aiResponse.marketComparison.unitLabel})</span>
                            </p>
                          </div>
                          <div className="rounded-lg bg-slate-100 p-2.5">
                            <p className="text-[11px] font-semibold text-slate-700">Outside Market Average</p>
                            <p className="text-base font-extrabold text-slate-900">
                              ₹{aiResponse.marketComparison.outsideMarketAverage}{' '}
                              <span className="text-[11px] font-normal text-slate-600">
                                (Range ₹{aiResponse.marketComparison.outsideMarketMin}–₹{aiResponse.marketComparison.outsideMarketMax})
                              </span>
                            </p>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-600">{aiResponse.marketComparison.marketNote}</p>
                      </div>
                    )}

                    {aiResponse.recommendedCategoryId && (
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(aiResponse.recommendedCategoryId || '')}
                        className="rounded-lg bg-white border border-purple-300 px-3 py-1 font-semibold text-purple-800 hover:bg-purple-100"
                      >
                        Filter Category: {aiResponse.recommendedCategoryName}
                      </button>
                    )}
                    {aiResponse.matchedServices && aiResponse.matchedServices.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                        {aiResponse.matchedServices.map((ms) => (
                          <div key={ms.id} className="rounded-lg bg-white border border-purple-200 p-2.5 flex items-center justify-between">
                            <div>
                              <p className="font-bold text-slate-900">{ms.title}</p>
                              <p className="text-[11px] text-slate-500">{ms.businessName} • {ms.city}</p>
                            </div>
                            <span className="font-bold text-blue-700">₹{ms.basePrice}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {services.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <Wrench className="mx-auto h-10 w-10 text-slate-400" />
                <h3 className="mt-3 text-base font-bold text-slate-900">No Approved Services Match Your Filter</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Register as a Service Provider and get approved by the Admin to publish live listings here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {services.map((svc) => (
                  <div key={svc.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                          {svc.category.name}
                        </span>
                        <span className="flex items-center gap-1 text-xs font-bold text-amber-600">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {Number(svc.provider.ratingAvg || 5).toFixed(1)} ({svc.provider.ratingCount})
                        </span>
                      </div>
                      <h3 className="mt-3 text-base font-bold text-slate-900">{svc.title}</h3>
                      <p className="mt-1 text-xs font-semibold text-slate-700 flex items-center gap-1">
                        {svc.provider.businessName}
                        {svc.provider.verifiedAt && <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />}
                        <span className="text-slate-400">• {svc.provider.city}</span>
                      </p>
                      <p className="mt-2 text-xs text-slate-600 line-clamp-2">{svc.description}</p>
                    </div>

                    <div className="mt-4 border-t pt-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-[11px] text-slate-400">{svc.pricingType.replace(/_/g, ' ')}</p>
                          <p className="text-lg font-extrabold text-slate-900">₹{svc.basePrice}</p>
                        </div>
                        <button
                          onClick={() => {
                            if (!user) return setShowAuthModal(true);
                            setBookingTarget(svc);
                          }}
                          className="rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Book Service
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (!user) return setShowAuthModal(true);
                            setQuoteTarget(svc);
                            setQuoteTitle(svc.title);
                          }}
                          className="flex-1 rounded-xl border border-blue-700 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          Request Quotation
                        </button>
                        <button
                          type="button"
                          onClick={() => startChat(svc.provider.userId, `Inquiry: ${svc.title}`)}
                          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                        >
                          <MessageSquare className="h-3.5 w-3.5" /> Chat
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'BOOKINGS' && user && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Bookings, Acceptances, GST Invoices & Proof of Work</h2>
              <button
                type="button"
                onClick={() => loadAuthenticatedData(user)}
                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>

            {user.role === 'PROVIDER' && pendingProviderRequestsCount > 0 && (
              <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs font-semibold text-orange-900">
                You have {pendingProviderRequestsCount} pending booking request(s) awaiting your acceptance below.
              </div>
            )}

            {bookings.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">No bookings found for your account yet.</div>
            ) : (
              bookings.map((b) => (
                <div key={b.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <span className="font-mono text-xs font-bold text-blue-700">{b.bookingCode}</span>
                      <h3 className="text-base font-bold text-slate-900">{b.providerService.title}</h3>
                      <p className="text-xs text-slate-500">
                        Provider: {b.provider.businessName} | Customer: {b.customer.user.fullName} ({b.customer.user.phone}) | {b.scheduledDate} ({b.scheduledSlot})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800">{b.status}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${b.paymentStatus === 'CAPTURED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {b.paymentStatus}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="text-slate-500">Address: <span className="font-medium text-slate-800">{b.serviceAddressText}</span></p>
                      <p className="mt-1 text-slate-600">
                        Total Customer Payable: <strong>₹{b.totalCustomerPay}</strong> (GST ₹{b.gstAmount} + Platform Fee ₹{b.customerPlatformFee})
                      </p>
                      {user.role === 'PROVIDER' && (
                        <p className="mt-1 text-emerald-700 font-semibold">
                          Your Net Payout: ₹{b.providerNetPayout} (Platform Commission: ₹{b.providerCommission})
                        </p>
                      )}
                      {b.invoice && (
                        <p className="mt-1 text-blue-700 font-semibold flex items-center gap-1">
                          <FileText className="h-3.5 w-3.5" /> GST Invoice: {b.invoice.invoiceNumber}
                        </p>
                      )}
                      {b.proofOfWork && (
                        <p className="mt-1 text-emerald-700 font-semibold flex items-center gap-1">
                          <FileCheck2 className="h-3.5 w-3.5" /> Proof of Work: {b.proofOfWork.reportCode} — {b.proofOfWork.workSummary}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          startChat(
                            user.role === 'PROVIDER' ? b.customer.user.id : b.provider.userId,
                            `Booking ${b.bookingCode}: ${b.providerService.title}`,
                            b.id
                          )
                        }
                        className="rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Chat
                      </button>

                      {user.role === 'CUSTOMER' && b.paymentStatus !== 'CAPTURED' && b.status !== 'CANCELLED' && b.status !== 'REJECTED' && (
                        <button
                          onClick={() => handleRazorpayCheckout(b)}
                          className="rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
                        >
                          Pay ₹{b.totalCustomerPay} via Razorpay
                        </button>
                      )}

                      {user.role === 'PROVIDER' && (b.status === 'REQUEST_RECEIVED' || b.status === 'AWAITING_PROVIDER') && (
                        <>
                          <button
                            onClick={() => handleBookingTransition(b.id, 'CONFIRMED')}
                            className="rounded-xl bg-blue-700 px-3.5 py-2 font-semibold text-white hover:bg-blue-800"
                          >
                            Accept & Confirm
                          </button>
                          <button
                            onClick={() => handleBookingTransition(b.id, 'REJECTED')}
                            className="rounded-xl bg-red-600 px-3.5 py-2 font-semibold text-white hover:bg-red-700"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {user.role === 'PROVIDER' && b.status === 'CONFIRMED' && (
                        <button
                          onClick={() => handleBookingTransition(b.id, 'IN_PROGRESS')}
                          className="rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white"
                        >
                          Start Job
                        </button>
                      )}

                      {user.role === 'PROVIDER' && (b.status === 'CONFIRMED' || b.status === 'IN_PROGRESS') && (
                        <>
                          <button
                            onClick={() => setPowTargetBooking(b)}
                            className="rounded-xl bg-orange-500 px-3.5 py-2 font-semibold text-white"
                          >
                            Upload Proof of Work
                          </button>
                          <button
                            onClick={() => handleBookingTransition(b.id, 'COMPLETED')}
                            className="rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white"
                          >
                            Mark Completed & Issue Invoice
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === 'QUOTATIONS' && user && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Custom Quotations</h2>
                <p className="text-xs text-slate-500">Customers can request custom quotes from Marketplace listings; Providers can send INR estimates.</p>
              </div>
              <button
                type="button"
                onClick={() => loadAuthenticatedData(user)}
                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>

            {quotations.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">
                No quotations found yet. Customers can click <strong>Request Quotation</strong> on any Marketplace service card.
              </div>
            ) : (
              quotations.map((q) => (
                <div key={q.id} className="rounded-2xl border border-slate-200 bg-white p-5 text-xs space-y-3 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-blue-700">{q.quotationCode}</span>
                      <h3 className="text-sm font-bold text-slate-900">{q.serviceTitle}</h3>
                      <p className="text-slate-500">
                        Provider: {q.provider.businessName} ({q.provider.city}) • Customer: {q.customer.user.fullName} • Date: {q.preferredDate}
                      </p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 font-bold text-slate-800">{q.status}</span>
                  </div>

                  <p className="text-slate-700">{q.workDescription}</p>
                  <p className="text-slate-500">Address: {q.serviceAddress}</p>
                  {q.customerModNote && (
                    <p className="rounded-lg bg-amber-50 p-2 text-amber-800">Revision Note: {q.customerModNote}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                    <div>
                      <p className="font-bold text-slate-900">
                        Quoted Total: ₹{q.totalAmount} (Labour ₹{q.labourCharge} + Material ₹{q.materialCharge} + GST ₹{q.gstAmount})
                      </p>
                      {q.terms && <p className="text-slate-500">Terms: {q.terms}</p>}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          startChat(
                            user.role === 'PROVIDER' ? q.customer.user.id : q.provider.userId,
                            `Quote ${q.quotationCode}: ${q.serviceTitle}`
                          )
                        }
                        className="rounded-xl border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Chat
                      </button>

                      {user.role === 'PROVIDER' &&
                        (q.status === 'REQUEST_RECEIVED' || q.status === 'MODIFICATION_REQUESTED') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSendQuoteTarget(q);
                              setQLabour(Number(q.labourCharge) || 500);
                              setQMaterial(Number(q.materialCharge) || 0);
                              setQAdditional(Number(q.additionalCharge) || 0);
                              setQDiscount(Number(q.discount) || 0);
                            }}
                            className="rounded-xl bg-blue-700 px-3.5 py-1.5 font-semibold text-white hover:bg-blue-800"
                          >
                            {q.status === 'MODIFICATION_REQUESTED' ? 'Send Revised Quote' : 'Send Quote'}
                          </button>
                        )}

                      {user.role === 'CUSTOMER' && (q.status === 'SENT' || q.status === 'REVISED_SENT') && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRespondQuotation(q.id, 'ACCEPT')}
                            className="rounded-xl bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                          >
                            Accept & Confirm Booking
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondQuotation(q.id, 'REQUEST_MODIFICATION')}
                            className="rounded-xl bg-amber-500 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-600"
                          >
                            Request Revision
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondQuotation(q.id, 'REJECT')}
                            className="rounded-xl bg-red-600 px-3.5 py-1.5 font-semibold text-white hover:bg-red-700"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === 'CHAT' && user && (
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <MessageSquare className="h-4 w-4 text-blue-700" /> Recorded Conversations
                </h3>
                <button
                  type="button"
                  onClick={() => loadAuthenticatedData(user)}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Refresh
                </button>
              </div>
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No conversations yet. Click <strong>Chat</strong> on any service, booking, or quotation to start messaging.
                </p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => openConversation(c.id)}
                    className={`w-full rounded-xl p-3 text-left text-xs transition ${
                      activeConvoId === c.id ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-200' : 'hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <p className="font-bold">
                      {c.otherParticipant ? `${c.otherParticipant.fullName} (${c.otherParticipant.role})` : c.subject || 'Service Thread'}
                    </p>
                    {c.subject && <p className="text-[11px] text-slate-600 truncate">{c.subject}</p>}
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{c.messages[0]?.body || 'Open thread'}</p>
                  </button>
                ))
              )}
            </div>

            <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between min-h-[380px]">
              <div className="space-y-2 overflow-y-auto max-h-80 pr-1">
                {!activeConvoId ? (
                  <p className="text-xs text-slate-500">Select a conversation to view and record messages.</p>
                ) : messages.length === 0 ? (
                  <p className="text-xs text-slate-500">No messages yet. Say hello below — all messages are saved in the chat box.</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`rounded-xl p-2.5 text-xs ${m.sender.id === user.id ? 'bg-blue-700 text-white ml-12' : 'bg-slate-100 text-slate-900 mr-12'}`}>
                      <div className="flex items-center justify-between gap-2 text-[10px] opacity-80 font-semibold">
                        <span>{m.sender.fullName} ({m.sender.role})</span>
                        <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      <p className="mt-0.5">{m.body}</p>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>
              {activeConvoId && (
                <form onSubmit={sendChatMessage} className="mt-3 flex gap-2 border-t pt-3">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type message to record in chat..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white flex items-center gap-1 hover:bg-blue-800">
                    <Send className="h-3.5 w-3.5" /> Send
                  </button>
                </form>
              )}
            </div>
          </section>
        )}

        {activeTab === 'PROVIDER_SERVICES' && user?.role === 'PROVIDER' && (
          <section className="space-y-4">
            {user.providerProfile && user.providerProfile.approvalStatus !== 'APPROVED' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                Business Account Status: <strong>{user.providerProfile.approvalStatus}</strong>. Your business must be approved in Admin Panel before your approved services appear publicly in Marketplace.
              </div>
            )}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">My Listed Services ({myServices.length})</h2>
                  <p className="text-xs text-slate-500">Edit prices, descriptions, or availability for your listed services.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    loadAuthenticatedData(user);
                    loadPublicCatalog();
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Refresh
                </button>
              </div>

              {myServices.length === 0 ? (
                <p className="text-xs text-slate-500">You have not listed any services yet.</p>
              ) : (
                <div className="space-y-3">
                  {myServices.map((svc) => (
                    <div key={svc.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                      {editingServiceId === svc.id ? (
                        <form onSubmit={handleSaveServiceEdit} className="space-y-2.5">
                          <input
                            required
                            value={editSvcTitle}
                            onChange={(e) => setEditSvcTitle(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold"
                          />
                          <textarea
                            required
                            value={editSvcDesc}
                            onChange={(e) => setEditSvcDesc(e.target.value)}
                            rows={2}
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">Price (₹)</label>
                              <input
                                required
                                type="number"
                                min={0}
                                value={editSvcPrice}
                                onChange={(e) => setEditSvcPrice(Number(e.target.value))}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">Pricing Type</label>
                              <select
                                value={editSvcPricingType}
                                onChange={(e) => setEditSvcPricingType(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                              >
                                <option value="STARTING_FROM">STARTING FROM</option>
                                <option value="FIXED">FIXED</option>
                                <option value="PER_HOUR">PER HOUR</option>
                                <option value="PER_VISIT">PER VISIT</option>
                                <option value="PER_SQFT">PER SQFT</option>
                                <option value="PER_UNIT">PER UNIT</option>
                              </select>
                            </div>
                          </div>
                          <label className="flex items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              checked={editSvcActive}
                              onChange={(e) => setEditSvcActive(e.target.checked)}
                            />
                            Active / Available for booking
                          </label>
                          <div className="flex gap-2">
                            <button type="submit" className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingServiceId(null)}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[11px] font-semibold text-blue-700">{svc.category?.name}</span>
                              <h3 className="text-sm font-bold text-slate-900">{svc.title}</h3>
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                svc.isApproved && svc.isActive
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : !svc.isActive
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {svc.isApproved && svc.isActive
                                ? 'Approved & Live'
                                : !svc.isActive
                                ? 'Hidden / Inactive'
                                : 'Pending Admin Approval'}
                            </span>
                          </div>
                          <p className="text-slate-600">{svc.description}</p>
                          <div className="flex items-center justify-between pt-2 border-t">
                            <span className="text-base font-extrabold text-slate-900">
                              ₹{svc.basePrice}{' '}
                              <span className="text-[11px] font-normal text-slate-500">({svc.pricingType.replace(/_/g, ' ')})</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => startEditingService(svc)}
                              className="flex items-center gap-1 rounded-lg border border-blue-700 px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-50"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit Price / Details
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm h-fit">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Add New Service to Catalog</h2>
                  <p className="text-xs text-slate-500">New listings are submitted to Admin for approval before going live.</p>
                </div>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={handleProviderAiDraft}
                  className="flex items-center gap-1 rounded-xl bg-purple-700 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" /> {aiLoading ? 'Drafting...' : 'AI Draft'}
                </button>
              </div>
              <form onSubmit={handleCreateProviderService} className="mt-4 space-y-3">
                <select
                  value={newSvcCategory}
                  onChange={(e) => setNewSvcCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input
                  required
                  value={newSvcTitle}
                  onChange={(e) => setNewSvcTitle(e.target.value)}
                  placeholder="Service Name (e.g. Bathroom Pipeline Fitting)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  required
                  value={newSvcDesc}
                  onChange={(e) => setNewSvcDesc(e.target.value)}
                  placeholder="Detailed service description, inclusions & terms..."
                  rows={3}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Price (INR ₹)</label>
                    <input
                      required
                      type="number"
                      min={0}
                      value={newSvcPrice}
                      onChange={(e) => setNewSvcPrice(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Pricing Type</label>
                    <select
                      value={newSvcPricingType}
                      onChange={(e) => setNewSvcPricingType(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="STARTING_FROM">STARTING FROM</option>
                      <option value="FIXED">FIXED</option>
                      <option value="PER_HOUR">PER HOUR</option>
                      <option value="PER_VISIT">PER VISIT</option>
                      <option value="PER_SQFT">PER SQFT</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="w-full rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800">
                  Submit Service for Admin Approval
                </button>
              </form>
            </div>
            </div>
          </section>
        )}

        {activeTab === 'ADMIN' && (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') && adminOverview && (
          <section className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Registered Customers</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">{adminOverview.totalCustomers}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Active / Total Providers</p>
                <p className="mt-1 text-2xl font-extrabold text-blue-700">
                  {adminOverview.activeProviders} / {adminOverview.totalProviders}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Customer Payments</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700">₹{adminOverview.totalCustomerPayments}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200">
                <p className="text-xs text-slate-500">Platform Commission</p>
                <p className="mt-1 text-2xl font-extrabold text-orange-600">₹{adminOverview.totalCommissionEarned}</p>
              </div>
            </div>

            {serverHealth && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <Server className="h-4 w-4 text-blue-700" />
                  <span>Backend & PostgreSQL Health</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-800">
                    API: {serverHealth.apiStatus}
                  </span>
                  <span className={`rounded-full px-3 py-1 font-semibold ${serverHealth.dbStatus === 'CONNECTED' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                    DB: {serverHealth.dbStatus} ({serverHealth.dbLatencyMs}ms)
                  </span>
                  <span className="rounded-full bg-blue-100 px-3 py-1 font-semibold text-blue-800">
                    Razorpay: {serverHealth.razorpayStatus}
                  </span>
                </div>
              </div>
            )}

            {/* AI Operations Assistant */}
            <div className="rounded-2xl border border-purple-200 bg-white p-5 space-y-3">
              <h3 className="text-base font-bold text-purple-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-purple-600" /> SevaSetu AI Operations Insights
              </h3>
              <form onSubmit={handleAdminAiInsights} className="flex flex-wrap gap-2">
                <input
                  value={adminAiPrompt}
                  onChange={(e) => setAdminAiPrompt(e.target.value)}
                  className="flex-1 min-w-[240px] rounded-xl border border-purple-200 px-3 py-2 text-xs"
                  placeholder="Ask AI about supply, pending approvals, or commission balance..."
                />
                <button
                  disabled={adminAiLoading}
                  type="submit"
                  className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
                >
                  {adminAiLoading ? 'Analyzing...' : 'Generate AI Insights'}
                </button>
              </form>
              {adminAiReply && (
                <div className="rounded-xl bg-purple-50 p-3 text-xs text-slate-800 whitespace-pre-line">
                  {adminAiReply}
                </div>
              )}
            </div>

            {/* Commission & Platform Fee Settings (Super Admin) */}
            {user.role === 'SUPER_ADMIN' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Commission & Platform Fee Settings</h3>
                  <p className="text-xs text-slate-500">Adjust provider/supplier commission percentage and customer platform fee globally or per category.</p>
                </div>

                <form onSubmit={handleSaveCommissionPolicy} className="grid grid-cols-1 gap-3 sm:grid-cols-5 text-xs items-end">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Scope</label>
                    <select
                      value={policyCategoryId}
                      onChange={(e) => setPolicyCategoryId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    >
                      <option value="">Global Default</option>
                      {adminCategories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Fee Mode</label>
                    <select
                      value={policyMode}
                      onChange={(e) => setPolicyMode(e.target.value as any)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    >
                      <option value="BOTH">BOTH (Provider % + Customer ₹)</option>
                      <option value="PROVIDER_PERCENT">PROVIDER % ONLY</option>
                      <option value="CUSTOMER_FEE">CUSTOMER FEE ONLY</option>
                      <option value="FIXED_FEE">FIXED PROVIDER FEE</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Provider Commission (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={50}
                      value={policyProviderPercent}
                      onChange={(e) => setPolicyProviderPercent(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Customer Platform Fee (₹)</label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={policyCustomerFee}
                      onChange={(e) => setPolicyCustomerFee(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
                  >
                    Save Fee Policy
                  </button>
                </form>

                {commissionPolicies.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {commissionPolicies.map((p) => (
                      <span key={p.id} className="rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-700">
                        <strong>{p.category?.name || 'Global Default'}</strong>: {p.mode} • Provider {p.providerPercent}% • Customer ₹{p.customerPlatformFee}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Service Categories Manager */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Service Categories Management</h3>
              <form onSubmit={handleCreateCategory} className="grid grid-cols-1 gap-2 sm:grid-cols-4 text-xs">
                <input
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="New Category Name (e.g. Solar Installation)"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Category Description (optional)"
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2"
                />
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Category
                </button>
              </form>

              <div className="flex flex-wrap gap-2">
                {adminCategories.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-xs">
                    <span className={`font-semibold ${c.isActive === false ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                      {c.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(c)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        c.isActive === false ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {c.isActive === false ? 'Enable' : 'Disable'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Provider Verification Queue */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">Service Provider Verification Queue</h3>
                <button
                  type="button"
                  onClick={() => user && loadAuthenticatedData(user)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Refresh Queue
                </button>
              </div>
              <div className="mt-3 divide-y">
                {pendingProviders.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No service providers registered yet.</p>
                ) : (
                  pendingProviders.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">{p.businessName} ({p.city})</p>
                        <p className="text-slate-500">Owner: {p.user.fullName} • {p.user.phone} • GSTIN: {p.gstin || 'N/A'}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold">{p.approvalStatus}</span>
                        {p.approvalStatus !== 'APPROVED' && (
                          <button
                            onClick={() => handleApproveProvider(p.id, 'APPROVED')}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                          >
                            Approve
                          </button>
                        )}
                        {p.approvalStatus !== 'REJECTED' && (
                          <button
                            onClick={() => handleApproveProvider(p.id, 'REJECTED')}
                            className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Service Catalog Approval Queue */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Service Catalog Approval Queue ({pendingCatalogServicesCount} Pending)
                  </h3>
                  <p className="text-xs text-slate-500">Approve or reject individual services added by providers to the catalog.</p>
                </div>
                <button
                  type="button"
                  onClick={() => user && loadAuthenticatedData(user)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Refresh
                </button>
              </div>
              <div className="mt-3 divide-y">
                {adminServices.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No catalog services submitted yet.</p>
                ) : (
                  adminServices.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">
                          {s.title} <span className="text-blue-700">• ₹{s.basePrice}</span>
                        </p>
                        <p className="text-slate-500">
                          {s.provider?.businessName} ({s.provider?.city}) • Provider Status: <strong>{s.provider?.approvalStatus}</strong> • Category: {s.category?.name}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 font-semibold ${
                            s.isApproved && s.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : !s.isActive
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {s.isApproved && s.isActive ? 'APPROVED' : !s.isActive ? 'REJECTED' : 'PENDING'}
                        </span>
                        {(!s.isApproved || !s.isActive) && (
                          <button
                            type="button"
                            onClick={() => handleAdminServiceApproval(s.id, true)}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                          >
                            Approve
                          </button>
                        )}
                        {(s.isApproved || s.isActive) && (
                          <button
                            type="button"
                            onClick={() => handleAdminServiceApproval(s.id, false)}
                            className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      {bookingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleConfirmBooking} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Book {bookingTarget.title}</h3>
            <p className="text-xs text-slate-500">Provider: {bookingTarget.provider.businessName} • Base Price: ₹{bookingTarget.basePrice}</p>
            <input required type="date" value={bookingDate} onChange={(e) => setBookingDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <select value={bookingSlot} onChange={(e) => setBookingSlot(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
              <option>09:00 AM - 11:00 AM</option>
              <option>10:00 AM - 12:00 PM</option>
              <option>02:00 PM - 04:00 PM</option>
              <option>05:00 PM - 07:00 PM</option>
            </select>
            <textarea required value={bookingAddress} onChange={(e) => setBookingAddress(e.target.value)} placeholder="Complete Indian Service Address with Landmark & PIN" rows={2} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBookingTarget(null)} className="rounded-xl border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Confirm Booking</button>
            </div>
          </form>
        </div>
      )}

      {quoteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleRequestQuotation} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Request Custom Quotation</h3>
            <p className="text-xs text-slate-500">Provider: {quoteTarget.provider.businessName} ({quoteTarget.provider.city})</p>
            <input
              required
              value={quoteTitle}
              onChange={(e) => setQuoteTitle(e.target.value)}
              placeholder="Service Title"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="date"
              value={quoteDate}
              onChange={(e) => setQuoteDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              required
              value={quoteWorkDesc}
              onChange={(e) => setQuoteWorkDesc(e.target.value)}
              placeholder="Describe exact work required, dimensions, or issues (min 5 chars)..."
              rows={3}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              required
              value={quoteAddress}
              onChange={(e) => setQuoteAddress(e.target.value)}
              placeholder="Service Address with Landmark & PIN"
              rows={2}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setQuoteTarget(null)} className="rounded-xl border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Submit Quote Request</button>
            </div>
          </form>
        </div>
      )}

      {sendQuoteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleSendQuotation} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-3 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Send Quotation ({sendQuoteTarget.quotationCode})</h3>
            <p className="text-xs text-slate-500">{sendQuoteTarget.serviceTitle} for {sendQuoteTarget.customer.user.fullName}</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Labour Charge (₹)</label>
                <input required type="number" min={0} value={qLabour} onChange={(e) => setQLabour(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Material Charge (₹)</label>
                <input type="number" min={0} value={qMaterial} onChange={(e) => setQMaterial(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Additional (₹)</label>
                <input type="number" min={0} value={qAdditional} onChange={(e) => setQAdditional(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Discount (₹)</label>
                <input type="number" min={0} value={qDiscount} onChange={(e) => setQDiscount(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <input value={qDuration} onChange={(e) => setQDuration(e.target.value)} placeholder="Estimated Duration (e.g. 2 Hours)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <textarea value={qTerms} onChange={(e) => setQTerms(e.target.value)} placeholder="Terms & Warranty" rows={2} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSendQuoteTarget(null)} className="rounded-xl border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Send Quote (+18% GST)</button>
            </div>
          </form>
        </div>
      )}

      {powTargetBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleSubmitPow} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Upload Proof of Work ({powTargetBooking.bookingCode})</h3>
            <input
              required
              value={powAfterPhotoUrl}
              onChange={(e) => setPowAfterPhotoUrl(e.target.value)}
              placeholder="After-Service Photo URL (from /api/upload)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              required
              value={powSummary}
              onChange={(e) => setPowSummary(e.target.value)}
              placeholder="Work Completed Summary..."
              rows={2}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={powMaterials}
              onChange={(e) => setPowMaterials(e.target.value)}
              placeholder="Materials Used (Optional)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPowTargetBooking(null)} className="rounded-xl border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white">Publish Report</button>
            </div>
          </form>
        </div>
      )}

      {showAuthModal && (
        <AuthModal
          categories={categories}
          initialMode={authInitialMode}
          onAuthenticated={(u) => {
            setErrorBanner(null);
            setAdminOverview(null);
            setPendingProviders([]);
            setAdminServices([]);
            setMyServices([]);
            setBookings([]);
            setQuotations([]);
            setConversations([]);
            setUser(u);
            loadAuthenticatedData(u);
            if (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN') {
              setActiveTab('ADMIN');
            } else if (u.role === 'PROVIDER') {
              setActiveTab('PROVIDER_SERVICES');
            } else {
              setActiveTab('MARKETPLACE');
            }
          }}
          onClose={() => setShowAuthModal(false)}
        />
      )}
    </div>
  );
}

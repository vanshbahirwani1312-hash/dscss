import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { apiRequest, getAccessToken, setAccessToken } from './services/api';
import {
  AuthUser,
  ServiceCategory,
  ProviderServiceItem,
  BookingItem,
  QuotationItem,
  ConversationItem,
  MessageItem,
} from './types';
import { AuthModal } from './components/AuthModal';

declare global {
  interface Window {
    Razorpay: any;
  }
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'MARKETPLACE' | 'BOOKINGS' | 'QUOTATIONS' | 'CHAT' | 'PROVIDER_SERVICES' | 'ADMIN'>('MARKETPLACE');

  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ProviderServiceItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [quotations, setQuotations] = useState<QuotationItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvoId, setActiveConvoId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');

  const [adminOverview, setAdminOverview] = useState<any>(null);
  const [pendingProviders, setPendingProviders] = useState<any[]>([]);
  const [serverHealth, setServerHealth] = useState<any>(null);

  const [searchQ, setSearchQ] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [bookingTarget, setBookingTarget] = useState<ProviderServiceItem | null>(null);
  const [bookingDate, setBookingDate] = useState('2026-12-12');
  const [bookingSlot, setBookingSlot] = useState('10:00 AM - 12:00 PM');
  const [bookingAddress, setBookingAddress] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Proof of Work Modal
  const [powTargetBooking, setPowTargetBooking] = useState<BookingItem | null>(null);
  const [powSummary, setPowSummary] = useState('');
  const [powMaterials, setPowMaterials] = useState('');
  const [powAfterPhotoUrl, setPowAfterPhotoUrl] = useState('');

  // Provider New Service Form
  const [newSvcTitle, setNewSvcTitle] = useState('');
  const [newSvcCategory, setNewSvcCategory] = useState('');
  const [newSvcDesc, setNewSvcDesc] = useState('');
  const [newSvcPrice, setNewSvcPrice] = useState(499);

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
      const [bRes, qRes, cRes] = await Promise.all([
        apiRequest<BookingItem[]>('/bookings'),
        apiRequest<QuotationItem[]>('/bookings/quotations'),
        apiRequest<ConversationItem[]>('/chat/conversations'),
      ]);
      setBookings(bRes.data);
      setQuotations(qRes.data);
      setConversations(cRes.data);

      if (currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN') {
        const [ovRes, provRes, healthRes] = await Promise.all([
          apiRequest('/admin/overview'),
          apiRequest('/admin/providers'),
          apiRequest('/admin/server-health'),
        ]);
        setAdminOverview(ovRes.data);
        setPendingProviders(provRes.data);
        setServerHealth(healthRes.data);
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

  function handleLogout() {
    setAccessToken(null);
    setUser(null);
    setBookings([]);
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
      if (user) loadAuthenticatedData(user);
      setActiveTab('BOOKINGS');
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
    try {
      await apiRequest('/marketplace/provider/my-services', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: newSvcCategory,
          title: newSvcTitle,
          description: newSvcDesc,
          pricingType: 'STARTING_FROM',
          basePrice: Number(newSvcPrice),
          durationMinutes: 60,
        }),
      });
      setNewSvcTitle('');
      setNewSvcDesc('');
      setStatusBanner('New service created and submitted to SevaSetu Marketplace!');
      loadPublicCatalog();
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function handleApproveProvider(providerId: string, approvalStatus: 'APPROVED' | 'REJECTED') {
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

  async function openConversation(convoId: string) {
    setActiveConvoId(convoId);
    try {
      const res = await apiRequest<MessageItem[]>(`/chat/conversations/${convoId}/messages`);
      setMessages(res.data);
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

  async function sendChatMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConvoId || !chatInput.trim()) return;
    try {
      const res = await apiRequest<MessageItem>(`/chat/conversations/${activeConvoId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: chatInput.trim() }),
      });
      setMessages((prev) => [...prev, res.data]);
      setChatInput('');
    } catch (e: any) {
      setErrorBanner(e.message);
    }
  }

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
            {user && (
              <>
                <button
                  onClick={() => setActiveTab('BOOKINGS')}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'BOOKINGS' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Bookings ({bookings.length})
                </button>
                <button
                  onClick={() => setActiveTab('QUOTATIONS')}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'QUOTATIONS' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Quotations ({quotations.length})
                </button>
                <button
                  onClick={() => setActiveTab('CHAT')}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'CHAT' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Messages ({conversations.length})
                </button>
              </>
            )}
            {user?.role === 'PROVIDER' && (
              <button
                onClick={() => setActiveTab('PROVIDER_SERVICES')}
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === 'PROVIDER_SERVICES' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                My Services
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
              <button
                onClick={() => setShowAuthModal(true)}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-800"
              >
                Login / Register
              </button>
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
              <h1 className="text-2xl font-extrabold sm:text-3xl">Book Verified Indian Home & Business Professionals</h1>
              <p className="mt-1 text-sm text-blue-100">Transparent INR pricing, GST invoices, Razorpay escrow protection & verified Proof of Work reports.</p>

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

                    <div className="mt-4 border-t pt-3 flex items-center justify-between">
                      <div>
                        <p className="text-[11px] text-slate-400">{svc.pricingType.replace('_', ' ')}</p>
                        <p className="text-lg font-extrabold text-slate-900">₹{svc.basePrice}</p>
                      </div>
                      <button
                        onClick={() => {
                          if (!user) return setShowAuthModal(true);
                          setBookingTarget(svc);
                        }}
                        className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        Book Service
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'BOOKINGS' && user && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Bookings, GST Invoices & Proof of Work</h2>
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
                        Provider: {b.provider.businessName} | Customer: {b.customer.user.fullName} | {b.scheduledDate} ({b.scheduledSlot})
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
                      {user.role === 'CUSTOMER' && b.paymentStatus !== 'CAPTURED' && b.status !== 'CANCELLED' && (
                        <button
                          onClick={() => handleRazorpayCheckout(b)}
                          className="rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
                        >
                          Pay ₹{b.totalCustomerPay} via Razorpay
                        </button>
                      )}
                      {user.role === 'PROVIDER' && b.status === 'REQUEST_RECEIVED' && (
                        <button
                          onClick={() => handleBookingTransition(b.id, 'CONFIRMED')}
                          className="rounded-xl bg-blue-700 px-3.5 py-2 font-semibold text-white"
                        >
                          Accept & Confirm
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
            <h2 className="text-lg font-bold text-slate-900">Custom Quotations</h2>
            {quotations.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">No quotations found.</div>
            ) : (
              quotations.map((q) => (
                <div key={q.id} className="rounded-2xl border border-slate-200 bg-white p-5 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-blue-700">{q.quotationCode}</span>
                    <span className="rounded-full bg-slate-100 px-3 py-1 font-bold">{q.status}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{q.serviceTitle}</h3>
                  <p className="text-slate-600">{q.workDescription}</p>
                  <p className="font-semibold text-slate-800">Total Amount: ₹{q.totalAmount} (incl. GST ₹{q.gstAmount})</p>
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === 'CHAT' && user && (
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-blue-700" /> Conversations
              </h3>
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-500">No active conversations yet.</p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => openConversation(c.id)}
                    className={`w-full rounded-xl p-3 text-left text-xs transition ${
                      activeConvoId === c.id ? 'bg-blue-50 text-blue-800 font-semibold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-bold">{c.subject || 'Service Thread'}</p>
                    <p className="text-[11px] text-slate-500 truncate">{c.messages[0]?.body || 'Open thread'}</p>
                  </button>
                ))
              )}
            </div>

            <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between min-h-[320px]">
              <div className="space-y-2 overflow-y-auto max-h-72">
                {!activeConvoId ? (
                  <p className="text-xs text-slate-500">Select a conversation to view real-time messages.</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`rounded-xl p-2.5 text-xs ${m.sender.id === user.id ? 'bg-blue-700 text-white ml-12' : 'bg-slate-100 text-slate-900 mr-12'}`}>
                      <p className="text-[10px] opacity-75 font-semibold">{m.sender.fullName} ({m.sender.role})</p>
                      <p className="mt-0.5">{m.body}</p>
                    </div>
                  ))
                )}
              </div>
              {activeConvoId && (
                <form onSubmit={sendChatMessage} className="mt-3 flex gap-2 border-t pt-3">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type message..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white flex items-center gap-1">
                    <Send className="h-3.5 w-3.5" /> Send
                  </button>
                </form>
              )}
            </div>
          </section>
        )}

        {activeTab === 'PROVIDER_SERVICES' && user?.role === 'PROVIDER' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm max-w-2xl">
            <h2 className="text-lg font-bold text-slate-900">Add New Service to SevaSetu Catalogue</h2>
            <p className="text-xs text-slate-500">Create custom services with your own INR pricing.</p>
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
              <input
                required
                type="number"
                min={0}
                value={newSvcPrice}
                onChange={(e) => setNewSvcPrice(Number(e.target.value))}
                placeholder="Price in INR (₹)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white">
                Publish Service Listing
              </button>
            </form>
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
          onAuthenticated={(u) => {
            setUser(u);
            loadAuthenticatedData(u);
          }}
          onClose={() => setShowAuthModal(false)}
        />
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { ShieldCheck, Phone, Lock, Building2, User, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiRequest, setAccessToken } from '../services/api';
import { AuthUser, ServiceCategory } from '../types';

interface Props {
  categories: ServiceCategory[];
  initialMode?: 'LOGIN' | 'REGISTER_CUSTOMER' | 'REGISTER_PROVIDER';
  onAuthenticated: (user: AuthUser) => void;
  onClose: () => void;
}

const INDIAN_PHONE_REGEX = /^\+91[6-9]\d{9}$/;

function normalizeIndianPhone(input: string): string {
  const cleaned = input.replace(/[\s()-]/g, '').trim();
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  return cleaned;
}

export const AuthModal: React.FC<Props> = ({ categories, initialMode = 'LOGIN', onAuthenticated, onClose }) => {
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER_CUSTOMER' | 'REGISTER_PROVIDER'>(initialMode);
  const [loginMethod, setLoginMethod] = useState<'PASSWORD' | 'OTP' | 'RESET'>('PASSWORD');
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginOtp, setLoginOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91');
  const [otpCode, setOtpCode] = useState('');
  const [city, setCity] = useState('Ahmedabad');
  const [state, setState] = useState('Gujarat');
  const [pincode, setPincode] = useState('380009');

  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('Sole Proprietorship');
  const [description, setDescription] = useState('');
  const [yearsExperience, setYearsExperience] = useState(3);
  const [gstin, setGstin] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [serviceAreas, setServiceAreas] = useState('Ahmedabad, Gandhinagar');
  const [selectedCategoryId, setSelectedCategoryId] = useState(categories[0]?.id || '');
  const [serviceTitle, setServiceTitle] = useState('');
  const [serviceDesc, setServiceDesc] = useState('');
  const [basePrice, setBasePrice] = useState(499);

  useEffect(() => {
    if (!selectedCategoryId && categories[0]?.id) {
      setSelectedCategoryId(categories[0].id);
    }
  }, [categories, selectedCategoryId]);

  function validateStep1(): string | null {
    if (fullName.trim().length < 2) return 'Full name must be at least 2 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Please enter a valid business email.';
    const normPhone = normalizeIndianPhone(phone);
    if (!INDIAN_PHONE_REGEX.test(normPhone)) return 'Enter a valid 10-digit Indian mobile number (e.g. +919876543210).';
    if (otpCode.trim().length !== 6) return 'Please send and enter the 6-digit mobile OTP.';
    if (password.length < 8) return 'Password must be at least 8 characters.';
    return null;
  }

  function validateStep2(): string | null {
    if (businessName.trim().length < 2) return 'Business name must be at least 2 characters.';
    if (description.trim().length < 5) return 'Business description must be at least 5 characters.';
    if (addressLine.trim().length < 5) return 'Shop / Office address must be at least 5 characters.';
    if (city.trim().length < 2) return 'City must be at least 2 characters.';
    if (state.trim().length < 2) return 'State must be at least 2 characters.';
    if (!/^\d{6}$/.test(pincode.trim())) return 'PIN code must be 6 digits.';
    const areas = serviceAreas.split(',').map((s) => s.trim()).filter(Boolean);
    if (areas.length === 0) return 'Please enter at least one service locality.';
    return null;
  }

  async function handleSendOtp() {
    setError(null);
    setInfo(null);
    const normPhone = normalizeIndianPhone(phone);
    if (!INDIAN_PHONE_REGEX.test(normPhone)) {
      setError('Enter a valid 10-digit Indian mobile number (e.g. +919876543210) before requesting OTP.');
      return;
    }
    setPhone(normPhone);
    setLoading(true);
    try {
      const res = await apiRequest<{ devOtp?: string }>('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ identifier: normPhone, purpose: 'REGISTRATION' }),
      });
      setInfo(
        res.data?.devOtp
          ? `OTP dispatched to ${normPhone}. (Dev Sandbox OTP: ${res.data.devOtp})`
          : `6-digit OTP sent via SMS to ${normPhone}`
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSendLoginOtp(purpose: 'LOGIN' | 'PASSWORD_RESET') {
    setError(null);
    setInfo(null);
    const trimmed = identifier.trim();
    if (trimmed.length < 5) {
      setError('Enter your registered email or 10-digit Indian mobile number first.');
      return;
    }
    const norm = trimmed.includes('@') ? trimmed.toLowerCase() : normalizeIndianPhone(trimmed);
    setIdentifier(norm);
    setLoading(true);
    try {
      const res = await apiRequest<{ devOtp?: string }>('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ identifier: norm, purpose }),
      });
      setInfo(
        res.data?.devOtp
          ? `OTP dispatched to ${norm}. (Dev Sandbox OTP: ${res.data.devOtp})`
          : `6-digit OTP sent to ${norm}`
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleOtpLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/login/otp', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), otpCode: loginOtp.trim() }),
      });
      setAccessToken(res.data.accessToken);
      onAuthenticated(res.data.user);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifier.trim(),
          otpCode: loginOtp.trim(),
          newPassword,
        }),
      });
      setInfo('Password updated! You can now sign in with your new password.');
      setLoginMethod('PASSWORD');
      setPassword('');
      setLoginOtp('');
      setNewPassword('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAccessToken(res.data.accessToken);
      onAuthenticated(res.data.user);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomerRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const normPhone = normalizeIndianPhone(phone);
    if (!INDIAN_PHONE_REGEX.test(normPhone)) {
      setError('Enter a valid 10-digit Indian mobile number (e.g. +919876543210).');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/register/customer', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: normPhone,
          password,
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
          otpCode: otpCode.trim(),
        }),
      });
      setAccessToken(res.data.accessToken);
      onAuthenticated(res.data.user);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleProviderRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const step1Err = validateStep1();
    if (step1Err) {
      setStep(1);
      setError(step1Err);
      return;
    }
    const step2Err = validateStep2();
    if (step2Err) {
      setStep(2);
      setError(step2Err);
      return;
    }
    const catId = selectedCategoryId || categories[0]?.id;
    if (!catId) {
      setError('Service categories are still loading. Please try again in a moment.');
      return;
    }
    if (serviceTitle.trim().length < 2) {
      setError('Service title must be at least 2 characters.');
      return;
    }
    if (serviceDesc.trim().length < 5) {
      setError('Service description must be at least 5 characters.');
      return;
    }
    const normPhone = normalizeIndianPhone(phone);
    setLoading(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/register/provider', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: normPhone,
          password,
          otpCode: otpCode.trim(),
          businessName: businessName.trim(),
          businessType,
          description: description.trim(),
          yearsExperience: Number(yearsExperience) || 0,
          employeeCount: 1,
          gstin: gstin.trim() || undefined,
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
          addressLine: addressLine.trim(),
          serviceAreas: serviceAreas.split(',').map((s) => s.trim()).filter(Boolean),
          workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
          initialServices: [
            {
              categoryId: catId,
              title: serviceTitle.trim(),
              description: serviceDesc.trim(),
              pricingType: 'STARTING_FROM',
              basePrice: Number(basePrice) || 0,
              durationMinutes: 60,
              materialsIncluded: false,
            },
          ],
        }),
      });
      setAccessToken(res.data.accessToken);
      onAuthenticated(res.data.user);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-blue-700" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">SevaSetu Account Access</h2>
              <p className="text-xs text-slate-500">Customer, Service Provider & Admin Authentication</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg px-2.5 py-1 text-sm font-medium text-slate-500 hover:bg-slate-100">
            ✕
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => { setMode('LOGIN'); setError(null); }}
            className={`rounded-lg py-2 transition ${mode === 'LOGIN' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('REGISTER_CUSTOMER'); setError(null); }}
            className={`rounded-lg py-2 transition ${mode === 'REGISTER_CUSTOMER' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
          >
            Customer Sign Up
          </button>
          <button
            type="button"
            onClick={() => { setMode('REGISTER_PROVIDER'); setStep(1); setError(null); }}
            className={`rounded-lg py-2 transition ${mode === 'REGISTER_PROVIDER' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
          >
            Partner Sign Up
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {info && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{info}</span>
          </div>
        )}

        {mode === 'LOGIN' && (
          <div className="mt-4 space-y-4">
            <div className="flex gap-1.5 rounded-lg bg-slate-100 p-1 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => { setLoginMethod('PASSWORD'); setError(null); }}
                className={`flex-1 rounded-md py-1.5 ${loginMethod === 'PASSWORD' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
              >
                Password Login
              </button>
              <button
                type="button"
                onClick={() => { setLoginMethod('OTP'); setError(null); }}
                className={`flex-1 rounded-md py-1.5 ${loginMethod === 'OTP' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
              >
                Mobile OTP Login
              </button>
              <button
                type="button"
                onClick={() => { setLoginMethod('RESET'); setError(null); }}
                className={`flex-1 rounded-md py-1.5 ${loginMethod === 'RESET' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
              >
                Reset Password
              </button>
            </div>

            {loginMethod === 'PASSWORD' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <p className="text-[11px] text-slate-500">
                  Existing Customers, Service Partners, and Admins: sign in anytime with your registered email or mobile number.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Email or Indian Mobile (+91 or 10 digits)</label>
                  <div className="relative mt-1">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. user@example.com or 9876543210"
                      className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Password</label>
                  <div className="relative mt-1">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      required
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  disabled={loading}
                  type="submit"
                  className="w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {loading ? 'Authenticating...' : 'Sign In to Existing Account'}
                </button>
              </form>
            )}

            {loginMethod === 'OTP' && (
              <form onSubmit={handleOtpLogin} className="space-y-3">
                <p className="text-[11px] text-slate-500">
                  Sign back into your existing Customer or Partner account using a 6-digit OTP.
                </p>
                <div className="flex gap-2">
                  <input
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Registered Mobile (+91...) or Email"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleSendLoginOtp('LOGIN')}
                    className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-600"
                  >
                    Send OTP
                  </button>
                </div>
                <input
                  required
                  maxLength={6}
                  value={loginOtp}
                  onChange={(e) => setLoginOtp(e.target.value)}
                  placeholder="Enter 6-digit Login OTP"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  disabled={loading}
                  type="submit"
                  className="w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {loading ? 'Verifying OTP...' : 'Sign In with OTP'}
                </button>
              </form>
            )}

            {loginMethod === 'RESET' && (
              <form onSubmit={handleResetPassword} className="space-y-3">
                <div className="flex gap-2">
                  <input
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Registered Mobile (+91...) or Email"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleSendLoginOtp('PASSWORD_RESET')}
                    className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-600"
                  >
                    Send OTP
                  </button>
                </div>
                <input
                  required
                  maxLength={6}
                  value={loginOtp}
                  onChange={(e) => setLoginOtp(e.target.value)}
                  placeholder="6-digit Reset OTP"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New Password (min 8 chars)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  disabled={loading}
                  type="submit"
                  className="w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {loading ? 'Updating...' : 'Reset Password'}
                </button>
              </form>
            )}
          </div>
        )}

        {mode === 'REGISTER_CUSTOMER' && (
          <form onSubmit={handleCustomerRegister} className="mt-4 space-y-3">
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Address" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Phone className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm" />
              </div>
              <button type="button" onClick={handleSendOtp} className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-600">
                Send OTP
              </button>
            </div>
            <input required maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="Enter 6-digit OTP" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <div className="grid grid-cols-3 gap-2">
              <input required value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              <input required value={state} onChange={(e) => setState(e.target.value)} placeholder="State" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              <input required value={pincode} onChange={(e) => setPincode(e.target.value)} placeholder="PIN (6 digits)" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create Password (min 8 chars)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <button disabled={loading} type="submit" className="w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">
              {loading ? 'Creating Account...' : 'Register Customer Account'}
            </button>
          </form>
        )}

        {mode === 'REGISTER_PROVIDER' && (
          <form onSubmit={handleProviderRegister} className="mt-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-blue-700">
              <span>Step {step} of 3: {step === 1 ? 'Owner & OTP' : step === 2 ? 'Business & GSTIN' : 'Initial Service Catalogue'}</span>
              <Building2 className="h-4 w-4" />
            </div>

            {step === 1 && (
              <>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Proprietor / Contact Full Name" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Business Email" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <div className="flex gap-2">
                  <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <button type="button" onClick={handleSendOtp} className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-semibold text-white">Send OTP</button>
                </div>
                <input required maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="6-digit Mobile OTP" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 8 chars)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <button
                  type="button"
                  onClick={() => {
                    const err = validateStep1();
                    if (err) {
                      setError(err);
                      return;
                    }
                    setError(null);
                    setStep(2);
                  }}
                  className="w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white"
                >
                  Next: Business Profile →
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <input required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Registered Business Name" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <select value={businessType} onChange={(e) => setBusinessType(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
                    <option>Individual Professional</option>
                    <option>Sole Proprietorship</option>
                    <option>Partnership</option>
                    <option>Private Limited</option>
                    <option>Service Agency</option>
                  </select>
                  <input type="number" min={0} value={yearsExperience} onChange={(e) => setYearsExperience(Number(e.target.value))} placeholder="Years Exp." className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <input value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="GSTIN (Optional, e.g. 24AABCS1429B1Z5)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <textarea required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your business expertise (min 5 chars)..." rows={2} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <input required value={addressLine} onChange={(e) => setAddressLine(e.target.value)} placeholder="Shop / Office Street Address (min 5 chars)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <div className="grid grid-cols-3 gap-2">
                  <input required value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <input required value={state} onChange={(e) => setState(e.target.value)} placeholder="State" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <input required value={pincode} onChange={(e) => setPincode(e.target.value)} placeholder="6-digit PIN" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <input required value={serviceAreas} onChange={(e) => setServiceAreas(e.target.value)} placeholder="Service Localities (comma-separated)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setError(null); setStep(1); }} className="w-1/3 rounded-xl border border-slate-300 py-2 text-sm font-semibold">← Back</button>
                  <button
                    type="button"
                    onClick={() => {
                      const err = validateStep2();
                      if (err) {
                        setError(err);
                        return;
                      }
                      setError(null);
                      setStep(3);
                    }}
                    className="w-2/3 rounded-xl bg-blue-700 py-2 text-sm font-semibold text-white"
                  >
                    Next: Add Service →
                  </button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <select value={selectedCategoryId} onChange={(e) => setSelectedCategoryId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input required value={serviceTitle} onChange={(e) => setServiceTitle(e.target.value)} placeholder="Primary Service Title (e.g. Pipe Leakage Repair)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <textarea required value={serviceDesc} onChange={(e) => setServiceDesc(e.target.value)} placeholder="Service scope, inclusions & warranty..." rows={2} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Starting Price (INR ₹)</label>
                  <input required type="number" min={0} value={basePrice} onChange={(e) => setBasePrice(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setStep(2)} className="w-1/3 rounded-xl border border-slate-300 py-2 text-sm font-semibold">← Back</button>
                  <button disabled={loading} type="submit" className="w-2/3 rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white">
                    {loading ? 'Submitting...' : 'Submit for Admin Verification'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
};

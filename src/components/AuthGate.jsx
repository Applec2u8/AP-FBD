import React, { useState, useMemo, useEffect } from 'react';
import {
  Lock,
  Mail,
  LogIn,
  UserPlus,
  ShieldCheck,
  X,
  Eye,
  EyeOff,
  Check,
  Sparkles,
  Copy,
  AlertCircle,
  CheckCircle2,
  MailCheck,
  RefreshCw,
  ArrowLeft,
  Clock,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import LanguageSwitcher from './LanguageSwitcher';
import ActionButton from './ActionButton';

function evaluatePasswordStrength(pw = '') {
  const checks = {
    length: pw.length >= 8,
    caseMix: /[a-z]/.test(pw) && /[A-Z]/.test(pw),
    number: /\d/.test(pw),
    special: /[^A-Za-z0-9]/.test(pw),
  };
  const score = Object.values(checks).filter(Boolean).length;
  let level = 'weak';
  if (checks.length && score >= 4 && pw.length >= 10) {
    level = 'strong';
  } else if (checks.length && score >= 2) {
    level = 'medium';
  }
  return { checks, score, level };
}

function generateStrongPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const specials = '!@#$%^&*_-+=';
  const all = upper + lower + digits + specials;

  const pick = (pool) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return pool[arr[0] % pool.length];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(specials)];
  for (let i = chars.length; i < 14; i++) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const j = arr[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function isUnconfirmedEmailError(err) {
  const msg = String(err?.message || err?.code || '').toLowerCase();
  return (
    msg.includes('email not confirmed') ||
    msg.includes('email_not_confirmed') ||
    msg.includes('confirm your email')
  );
}

function isSendEmailError(err) {
  const msg = String(err?.message || err?.code || '').toLowerCase();
  return (
    msg.includes('error sending confirmation email') ||
    msg.includes('sending email') ||
    msg.includes('rate limit') ||
    msg.includes('over_email_send_rate_limit')
  );
}

function isEmailRateLimitError(err) {
  const msg = String(err?.message || err?.code || '').toLowerCase();
  const status = Number(err?.status || 0);
  return (
    status === 429 ||
    msg.includes('over_email_send_rate_limit') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('email rate limit') ||
    msg.includes('quota')
  );
}

function parseWaitSecondsFromError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const secMatch = msg.match(/(?:after|in|wait)\s+(\d+)\s*(?:s|sec|second)/i);
  if (secMatch) return Math.max(60, Number(secMatch[1]));
  const minMatch = msg.match(/(?:after|in|wait)\s+(\d+)\s*(?:m|min|minute)/i);
  if (minMatch) return Math.max(60, Number(minMatch[1]) * 60);
  const hrMatch = msg.match(/(?:after|in|wait)\s+(\d+)\s*(?:h|hr|hour)/i);
  if (hrMatch) return Math.max(60, Number(hrMatch[1]) * 3600);
  // Supabase built-in SMTP free tier resets roughly every 1 hour
  return 3600;
}

function formatDuration(seconds, locale) {
  const safe = Math.max(0, Math.ceil(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.ceil((safe % 3600) / 60);

  if (locale === 'en') {
    if (hrs > 0 && mins > 0 && mins < 60) return `${hrs} hr ${mins} min`;
    if (hrs > 0) return `${hrs} hour${hrs > 1 ? 's' : ''}`;
    return `${Math.max(1, mins)} min`;
  }
  if (locale === 'lo') {
    if (hrs > 0 && mins > 0 && mins < 60) return `${hrs} ຊົ່ວໂມງ ${mins} ນາທີ`;
    if (hrs > 0) return `${hrs} ຊົ່ວໂມງ`;
    return `${Math.max(1, mins)} ນາທີ`;
  }
  if (hrs > 0 && mins > 0 && mins < 60) return `${hrs} ชั่วโมง ${mins} นาที`;
  if (hrs > 0) return `${hrs} ชั่วโมง`;
  return `${Math.max(1, mins)} นาที`;
}

export default function AuthGate({ isOpen = true, onClose, onSuccess }) {
  const { signIn, signUp, resendConfirmationEmail } = useAuth();
  const { t, locale } = useI18n();
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'verify'
  const [email, setEmail] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showGeneratorBar, setShowGeneratorBar] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [rateLimitInfo, setRateLimitInfo] = useState(null); // { resetAt, waitSeconds, rawMessage }
  const [nowTs, setNowTs] = useState(() => Date.now());

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;
  const canSubmitRegister =
    strength.level !== 'weak' && password.length > 0 && password === confirmPassword;

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!rateLimitInfo) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNowTs(current);
      if (current >= rateLimitInfo.resetAt) {
        setRateLimitInfo(null);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [rateLimitInfo]);

  if (!isOpen) return null;

  const applyRateLimit = (err) => {
    const waitSeconds = parseWaitSecondsFromError(err);
    const resetAt = Date.now() + waitSeconds * 1000;
    setNowTs(Date.now());
    setRateLimitInfo({
      resetAt,
      waitSeconds,
      rawMessage: err?.message || String(err),
    });
  };

  const renderRateLimitCard = () => {
    if (!rateLimitInfo) return null;
    const remainingSec = Math.max(0, Math.round((rateLimitInfo.resetAt - nowTs) / 1000));
    const waitLabel = formatDuration(rateLimitInfo.waitSeconds, locale);
    const remainingLabel = formatDuration(remainingSec, locale);
    const resetTimeLabel = new Date(rateLimitInfo.resetAt).toLocaleTimeString(
      locale === 'th' ? 'th-TH' : locale === 'lo' ? 'lo-LA' : 'en-US',
      { hour: '2-digit', minute: '2-digit' }
    );
    return (
      <div className="space-y-2 rounded-2xl border border-[#f5b914]/60 bg-[#fff8e1] p-3.5 text-xs text-[#6e4c00] shadow-xs">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#f5b914]/25 text-[#9a6b00]">
            <Clock className="h-4 w-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="font-bold text-[#5c3e00]">{t('auth.rateLimitTitle')}</p>
            <p className="leading-relaxed">
              {t('auth.rateLimitDesc', { wait: waitLabel })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pl-9">
          <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#7a5400] ring-1 ring-[#f5b914]/40">
            {t('auth.rateLimitResetAt', { time: resetTimeLabel })}
          </span>
          <span className="rounded-full bg-[#f5b914]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#6e4c00]">
            {t('auth.rateLimitRemaining', { remaining: remainingLabel })}
          </span>
        </div>
        {rateLimitInfo.rawMessage && (
          <p className="break-words pl-9 text-[10px] text-[#8a6816]">
            {t('auth.rateLimitRaw')} {rateLimitInfo.rawMessage}
          </p>
        )}
      </div>
    );
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrorMsg('');
    setInfoMsg('');
    setCopiedPw(false);
    if (nextMode === 'login') {
      setRateLimitInfo(null);
    }
  };

  const enterVerifyView = (targetEmail, { info = '', error = '', cooldown = 60 } = {}) => {
    setPendingEmail(targetEmail);
    setMode('verify');
    setInfoMsg(info);
    setErrorMsg(error);
    setResendCooldown(cooldown);
  };

  const handleGenerate = async () => {
    const pw = generateStrongPassword();
    setPassword(pw);
    setConfirmPassword(pw);
    setShowPassword(true);
    setShowConfirm(true);
    setErrorMsg('');
    try {
      await navigator.clipboard.writeText(pw);
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyPassword = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleResend = async () => {
    const target = (pendingEmail || email).trim();
    if (!target || resending || resendCooldown > 0) return;
    setResending(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await resendConfirmationEmail(target);
      setRateLimitInfo(null);
      setInfoMsg(t('auth.resendSuccess'));
      setResendCooldown(60);
    } catch (err) {
      if (isEmailRateLimitError(err)) {
        applyRateLimit(err);
        setResendCooldown(60);
      } else {
        setErrorMsg(err?.message || String(err));
      }
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim();

    if (mode === 'register') {
      if (strength.level === 'weak') {
        setErrorMsg(t('auth.strengthBlocked'));
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg(t('auth.confirmMismatch'));
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await signIn(cleanEmail, password);
        onSuccess?.(res);
        onClose?.();
      } else {
        const res = await signUp(cleanEmail, password);
        if (!res.session) {
          enterVerifyView(cleanEmail, { info: t('auth.checkEmail'), cooldown: 60 });
        } else {
          onSuccess?.(res);
          onClose?.();
        }
      }
    } catch (err) {
      if (mode === 'login' && isUnconfirmedEmailError(err)) {
        enterVerifyView(cleanEmail, {
          error: t('auth.verifyNotConfirmedLogin'),
          cooldown: 0,
        });
      } else if (mode === 'register' && isEmailRateLimitError(err)) {
        applyRateLimit(err);
        enterVerifyView(cleanEmail, {
          error: '',
          cooldown: 60,
        });
      } else if (mode === 'register' && isSendEmailError(err)) {
        enterVerifyView(cleanEmail, {
          error: t('auth.verifySendFailed', { reason: err?.message || 'SMTP Error' }),
          cooldown: 0,
        });
      } else {
        setErrorMsg(err?.message || String(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const strengthColor =
    strength.level === 'strong'
      ? 'bg-[#31a24c]'
      : strength.level === 'medium'
        ? 'bg-[#f5b914]'
        : 'bg-[#e41e3f]';

  const strengthTextColor =
    strength.level === 'strong'
      ? 'text-[#31a24c]'
      : strength.level === 'medium'
        ? 'text-[#f5b914]'
        : 'text-[#e41e3f]';

  const strengthWidth =
    password.length === 0
      ? '0%'
      : strength.level === 'strong'
        ? '100%'
        : strength.level === 'medium'
          ? '66%'
          : '30%';

  const checklistItems = [
    { ok: strength.checks.length, label: t('auth.checkLength') },
    { ok: strength.checks.caseMix, label: t('auth.checkCase') },
    { ok: strength.checks.number, label: t('auth.checkNumber') },
    { ok: strength.checks.special, label: t('auth.checkSpecial') },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      {/* Blurred dark premium gradient backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-gradient-to-br from-[#0b1526]/80 via-[#0f2547]/75 to-[#0b1120]/85 backdrop-blur-md"
      />

      {/* Decorative ambient glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[#1877f2]/30 blur-3xl" />
        <div className="absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-[#31a24c]/20 blur-3xl" />
      </div>

      {/* Glassmorphic Auth Card */}
      <div className="relative z-10 my-auto w-full max-w-md overflow-hidden rounded-[28px] border border-white/20 bg-white/90 shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        {/* Premium Dark Gradient Header */}
        <div className="relative bg-gradient-to-br from-[#0b1d3a] via-[#13428c] to-[#1877f2] px-6 pt-5 pb-6 text-white">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white p-1 shadow-sm">
                <img
                  src="/logo.png"
                  alt="AP-FBD"
                  className="h-full w-full object-contain"
                />
              </div>
              <span className="text-sm font-bold tracking-tight">AP-FBD</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="rounded-full bg-white/10 p-0.5 text-[#050505]">
                <LanguageSwitcher />
              </div>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  title={t('auth.close')}
                  className="rounded-full bg-white/10 p-1.5 text-white/85 transition hover:bg-white/20 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white/95 ring-1 ring-white/20">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t('auth.isolationBadge')}</span>
          </div>

          <h1 className="mt-2.5 text-xl font-bold tracking-tight">
            {mode === 'verify'
              ? t('auth.verifyTitle')
              : mode === 'login'
                ? t('auth.loginTitle')
                : t('auth.registerTitle')}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-white/80">
            {mode === 'verify' ? t('auth.verifySubtitle') : t('auth.subtitle')}
          </p>

          {/* Animated Sliding Tab Switcher (hidden on verify screen) */}
          {mode !== 'verify' && (
            <div className="relative mt-5 grid grid-cols-2 rounded-full bg-black/25 p-1 ring-1 ring-white/15">
              <div
                className={`pointer-events-none absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full bg-white shadow-md transition-transform duration-300 ease-out ${
                  mode === 'register' ? 'translate-x-[calc(100%+4px)]' : 'translate-x-0'
                }`}
                style={{ left: '4px' }}
              />
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`relative z-10 rounded-full py-1.5 text-xs font-bold transition-colors ${
                  mode === 'login' ? 'text-[#0b1d3a]' : 'text-white/85 hover:text-white'
                }`}
              >
                {t('auth.tabLogin')}
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`relative z-10 rounded-full py-1.5 text-xs font-bold transition-colors ${
                  mode === 'register' ? 'text-[#0b1d3a]' : 'text-white/85 hover:text-white'
                }`}
              >
                {t('auth.tabRegister')}
              </button>
            </div>
          )}
        </div>

        {/* Dedicated Email Verification Pending Screen */}
        {mode === 'verify' ? (
          <div
            key="verify"
            className="animate-auth-swap space-y-4 bg-white/95 p-5 sm:p-6"
          >
            <div className="flex flex-col items-center rounded-2xl border border-[#1877f2]/20 bg-[#e7f3ff]/60 p-5 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1877f2] text-white shadow-md">
                <MailCheck className="h-7 w-7" />
              </div>
              <p className="mt-3 text-xs font-medium text-[#65676b]">
                {t('auth.verifySentTo')}
              </p>
              <p className="mt-0.5 break-all text-sm font-bold text-[#050505]">
                {pendingEmail || email}
              </p>
              <p className="mt-2.5 text-xs leading-relaxed text-[#3d4147]">
                {t('auth.verifyTip')}
              </p>
            </div>

            {renderRateLimitCard()}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-[#e41e3f]/30 bg-[#e41e3f]/10 p-3 text-xs text-[#e41e3f]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-[#31a24c]/30 bg-[#31a24c]/10 p-3 text-xs text-[#1b6e2d]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            <ActionButton
              type="button"
              loading={resending}
              disabled={resendCooldown > 0}
              progressText={t('auth.resendSending')}
              onClick={handleResend}
              className="w-full rounded-full bg-gradient-to-r from-[#0b1d3a] via-[#13428c] to-[#1877f2] py-2.5 text-sm font-semibold text-white shadow-md hover:brightness-110"
            >
              <RefreshCw className="mr-1.5 inline h-4 w-4" />
              {resendCooldown > 0
                ? t('auth.resendCooldown', { sec: resendCooldown })
                : t('auth.resendBtn')}
            </ActionButton>

            <div className="flex flex-col gap-2 border-t border-[#dadde1] pt-3 text-center text-xs">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#dadde1] bg-[#f0f2f5] py-2 font-semibold text-[#050505] transition hover:bg-[#e4e6eb]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t('auth.backToLogin')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail('');
                  setPassword('');
                  setConfirmPassword('');
                  switchMode('register');
                }}
                className="font-medium text-[#1877f2] hover:underline"
              >
                {t('auth.changeEmail')}
              </button>
            </div>
          </div>
        ) : (
          /* Login / Register Form Body with Mode Swap Animation */
          <form
            key={mode}
            onSubmit={handleSubmit}
            className="animate-auth-swap space-y-4 bg-white/95 p-5 sm:p-6"
          >
            {renderRateLimitCard()}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-[#e41e3f]/30 bg-[#e41e3f]/10 p-3 text-xs text-[#e41e3f]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-[#31a24c]/30 bg-[#31a24c]/10 p-3 text-xs text-[#1b6e2d]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            {/* Email */}
            <div>
              <label className="text-xs font-semibold text-[#050505]">
                {t('auth.emailLabel')}
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#65676b]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-[#dadde1] bg-[#f0f2f5]/70 py-2.5 pr-3.5 pl-10 text-sm text-[#050505] outline-none transition focus:border-[#1877f2] focus:bg-white focus:ring-2 focus:ring-[#1877f2]/15"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="text-xs font-semibold text-[#050505]">
                {t('auth.passwordLabel')}
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#65676b]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onFocus={() => mode === 'register' && setShowGeneratorBar(true)}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#dadde1] bg-[#f0f2f5]/70 py-2.5 pr-10 pl-10 text-sm text-[#050505] outline-none transition focus:border-[#1877f2] focus:bg-white focus:ring-2 focus:ring-[#1877f2]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-[#65676b] hover:text-[#050505]"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {mode === 'register' && showGeneratorBar && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1877f2]/25 bg-[#e7f3ff]/70 px-3 py-2">
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1877f2] px-3 py-1 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-[#166fe5]"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{t('auth.generateBtn')}</span>
                  </button>
                  {password && (
                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#050505] hover:bg-[#f0f2f5]"
                    >
                      {copiedPw ? (
                        <>
                          <Check className="h-3 w-3 text-[#31a24c]" />
                          <span className="text-[#31a24c]">{t('auth.copiedPassword')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>{t('auth.copyPassword')}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label className="text-xs font-semibold text-[#050505]">
                    {t('auth.confirmPasswordLabel')}
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#65676b]" />
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`w-full rounded-xl border bg-[#f0f2f5]/70 py-2.5 pr-10 pl-10 text-sm text-[#050505] outline-none transition focus:bg-white ${
                        confirmPassword.length === 0
                          ? 'border-[#dadde1] focus:border-[#1877f2]'
                          : passwordsMatch
                            ? 'border-[#31a24c] focus:border-[#31a24c]'
                            : 'border-[#e41e3f] focus:border-[#e41e3f]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-[#65676b] hover:text-[#050505]"
                      aria-label="Toggle confirm password visibility"
                    >
                      {showConfirm ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {confirmPassword.length > 0 && (
                    <p
                      className={`mt-1 flex items-center gap-1 text-[11px] font-medium ${
                        passwordsMatch ? 'text-[#31a24c]' : 'text-[#e41e3f]'
                      }`}
                    >
                      {passwordsMatch ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{t('auth.confirmMatch')}</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-3.5 w-3.5" />
                          <span>{t('auth.confirmMismatch')}</span>
                        </>
                      )}
                    </p>
                  )}
                </div>

                <div className="space-y-2 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#050505]">
                      {t('auth.strengthLabel')}
                    </span>
                    {password.length > 0 && (
                      <span className={`font-bold ${strengthTextColor}`}>
                        {strength.level === 'strong'
                          ? t('auth.strengthStrong')
                          : strength.level === 'medium'
                            ? t('auth.strengthMedium')
                            : t('auth.strengthWeak')}
                      </span>
                    )}
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#dadde1]/70">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${strengthColor}`}
                      style={{ width: strengthWidth }}
                    />
                  </div>
                  <ul className="grid grid-cols-1 gap-1 pt-1 text-[11px] sm:grid-cols-2">
                    {checklistItems.map((item, idx) => (
                      <li
                        key={idx}
                        className={`flex items-center gap-1.5 transition-colors ${
                          item.ok ? 'font-medium text-[#1b6e2d]' : 'text-[#65676b]'
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                            item.ok
                              ? 'bg-[#31a24c] text-white'
                              : 'border border-[#bcc0c4] bg-white'
                          }`}
                        >
                          {item.ok && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className="leading-tight">{item.label}</span>
                      </li>
                    ))}
                  </ul>
                  {password.length > 0 && strength.level === 'weak' && (
                    <p className="pt-0.5 text-[11px] font-medium text-[#e41e3f]">
                      {t('auth.strengthBlocked')}
                    </p>
                  )}
                </div>
              </>
            )}

            <ActionButton
              type="submit"
              loading={loading}
              disabled={mode === 'register' && !canSubmitRegister}
              progressText={t('auth.submitting')}
              className="w-full rounded-full bg-gradient-to-r from-[#0b1d3a] via-[#13428c] to-[#1877f2] py-2.5 text-sm font-semibold text-white shadow-md hover:brightness-110"
            >
              {mode === 'login' ? (
                <>
                  <LogIn className="mr-1 inline h-4 w-4" />
                  {t('auth.loginBtn')}
                </>
              ) : (
                <>
                  <UserPlus className="mr-1 inline h-4 w-4" />
                  {t('auth.registerBtn')}
                </>
              )}
            </ActionButton>

            <div className="border-t border-[#dadde1] pt-3 text-center text-xs text-[#65676b]">
              <button
                type="button"
                onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                className="font-semibold text-[#1877f2] hover:underline"
              >
                {mode === 'login' ? t('auth.switchToRegister') : t('auth.switchToLogin')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

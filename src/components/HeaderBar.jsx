import React, { useEffect, useState, useRef } from 'react';
import {
  FileText,
  Users,
  Rocket,
  Repeat,
  Puzzle,
  CheckCircle2,
  Database,
  RefreshCw,
  LogOut,
  LogIn,
  BookOpen,
  AlertTriangle,
} from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher';
import DeviceIdentityBadge from './DeviceIdentityBadge';
import { useI18n } from '../contexts/I18nContext';
import { LATEST_EXTENSION_VERSION, compareVersions } from '../config/extension';

const TAB_ITEMS = [
  { id: 'templates', key: 'header.nav.templates', icon: FileText },
  { id: 'groups', key: 'header.nav.groups', icon: Users },
  { id: 'campaigns', key: 'header.nav.campaigns', icon: Rocket },
  { id: 'relay', key: 'header.nav.relay', icon: Repeat },
  { id: 'guide', key: 'header.nav.guide', icon: BookOpen },
];

export default function HeaderBar({
  activeTab,
  onTabChange,
  extensionConnected,
  extensionVersion,
  onOpenExtensionModal,
  syncStatus,
  onTestDbConnection,
  testingDb,
  userEmail,
  onOpenAuthModal,
  onSignOut,
}) {
  const { t } = useI18n();
  const [scrolled, setScrolled] = useState(false);
  const [hoveredTabId, setHoveredTabId] = useState(null);
  const headerRef = useRef(null);
  const hoverOpenTimerRef = useRef(null);
  const hoverCloseTimerRef = useRef(null);

  // Publish exact rendered HeaderBar height to --app-header-offset for true sticky positioning
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof window === 'undefined') return;
    const syncOffset = () => {
      const rect = el.getBoundingClientRect();
      const h = Math.ceil(rect.bottom || rect.height);
      if (h > 0) {
        document.documentElement.style.setProperty('--site-header-height', `${h}px`);
        document.documentElement.style.setProperty('--app-header-offset', `${h}px`);
      }
    };
    syncOffset();
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncOffset);
      ro.observe(el);
    }
    window.addEventListener('resize', syncOffset);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncOffset);
    };
  }, [scrolled]);

  const handleNavEnter = (tabId) => {
    clearTimeout(hoverCloseTimerRef.current);
    clearTimeout(hoverOpenTimerRef.current);
    // Open immediately on hover — smooth CSS grid-cols slide animation handles the glide!
    setHoveredTabId(tabId);
  };

  const handleNavLeave = () => {
    clearTimeout(hoverOpenTimerRef.current);
    clearTimeout(hoverCloseTimerRef.current);
    setHoveredTabId(null);
  };

  useEffect(() => {
    return () => {
      clearTimeout(hoverOpenTimerRef.current);
      clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let ticking = false;
    const updateScrolled = () => {
      const y = window.scrollY || 0;
      setScrolled((prev) => {
        if (prev) return y > 12;
        return y > 60;
      });
      ticking = false;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateScrolled);
      }
    };
    updateScrolled();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <header
        ref={headerRef}
        className={`fixed inset-x-0 top-0 z-[55] px-2 sm:px-3.5 lg:px-4 transition-[padding] duration-200 ease-out ${scrolled ? 'pt-1.5 lg:pt-2' : 'pt-2 sm:pt-2.5'
          }`}
      >
        <div
          className={`mx-auto flex max-w-[1320px] items-center justify-between gap-1.5 overflow-visible rounded-2xl border bg-white/95 backdrop-blur-md transition-[shadow,border-color,padding,background-color] duration-200 ease-out sm:gap-2 lg:rounded-full ${scrolled
            ? 'border-[#dadde1] px-2.5 py-1.5 shadow-md lg:px-3 lg:py-1.5'
            : 'border-[#dadde1] px-2.5 py-1.5 shadow-sm sm:px-3 sm:py-2 lg:px-3.5 lg:py-1.5'
            }`}
        >
          {/* Left: AP-FBD Logo Mark + Wordmark + DB Badge */}
          <div className="relative z-10 flex min-w-0 items-center gap-2 sm:gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f0f2f5] p-1 ring-1 ring-[#dadde1] sm:h-9 sm:w-9 sm:rounded-2xl xl:h-10 xl:w-10">
              <img
                src="/logo.png"
                alt="AP-FBD"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="shrink-0 whitespace-nowrap text-[13px] font-bold tracking-tight text-[#050505] sm:text-[15px] xl:text-base">
                  AP-FBD
                </span>
                <span
                  title={
                    syncStatus === 'connected'
                      ? t('header.dbConnected')
                      : syncStatus === 'error'
                        ? t('header.dbError')
                        : syncStatus === 'connecting'
                          ? t('header.dbConnecting')
                          : t('header.dbLocal')
                  }
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium sm:px-2 sm:text-[11px] ${syncStatus === 'connected'
                    ? 'bg-[#31a24c]/10 text-[#31a24c]'
                    : syncStatus === 'error'
                      ? 'bg-[#e41e3f]/10 text-[#e41e3f]'
                      : 'bg-[#f5b914]/15 text-[#9a6b00]'
                    }`}
                >
                  <Database className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline lg:hidden 2xl:inline">
                    {syncStatus === 'connected'
                      ? t('header.dbConnected')
                      : syncStatus === 'error'
                        ? t('header.dbError')
                        : syncStatus === 'connecting'
                          ? t('header.dbConnecting')
                          : t('header.dbLocal')}
                  </span>
                </span>

                <button
                  type="button"
                  disabled={testingDb}
                  onClick={onTestDbConnection}
                  title={t('header.testDb')}
                  className="hidden shrink-0 items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] p-1 text-[11px] font-semibold text-[#050505] transition hover:bg-[#e4e6eb] disabled:opacity-50 sm:inline-flex 2xl:px-2 2xl:py-0.5"
                >
                  <RefreshCw className={`h-3 w-3 ${testingDb ? 'animate-spin' : ''}`} />
                  <span className="hidden whitespace-nowrap 2xl:inline">
                    {testingDb ? t('header.testingDb') : t('header.testDb')}
                  </span>
                </button>
              </div>
              <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                <DeviceIdentityBadge />
                <p
                  className={`hidden max-w-[180px] truncate overflow-hidden whitespace-nowrap text-[11px] leading-tight text-[#65676b] transition-[max-height,opacity] duration-200 2xl:block ${scrolled ? 'max-h-0 opacity-0' : 'max-h-4 opacity-100'
                    }`}
                >
                  {t('header.subtitle')}
                </p>
              </div>
            </div>
          </div>

          {/* Center: Floating Nav Pill (Desktop lg+):
              - Medium Desktop (lg to <xl): Icon-only that smoothly slides out label on hover (or active)
              - Wide Desktop (xl+): Full icon + label always visible */}
          <nav
            aria-label="Primary navigation"
            onMouseLeave={handleNavLeave}
            className="hidden min-w-0 shrink items-center justify-center gap-0.5 overflow-hidden rounded-full border border-[#dadde1] bg-[#f0f2f5] p-1 lg:flex"
          >
            {TAB_ITEMS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const isHovered = hoveredTabId === tab.id;
              const expanded = isActive || isHovered;
              return (
                <button
                  key={tab.id}
                  type="button"
                  title={t(tab.key)}
                  onMouseEnter={() => handleNavEnter(tab.id)}
                  onFocus={() => setHoveredTabId(tab.id)}
                  onBlur={handleNavLeave}
                  onClick={() => onTabChange(tab.id, true)}
                  className={`flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-1.5 text-[12px] font-medium transition-[background-color,color,padding,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] xl:px-2.5 xl:text-[13px] ${isActive
                    ? 'bg-[#1877f2] text-white shadow-sm'
                    : isHovered
                      ? 'bg-white text-[#050505] shadow-xs'
                      : 'text-[#65676b] hover:bg-white/80 hover:text-[#050505]'
                    }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" />
                  <span
                    className={`grid transition-[grid-template-columns,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${expanded
                      ? 'ml-1 grid-cols-[1fr] opacity-100'
                      : 'ml-0 grid-cols-[0fr] opacity-0 xl:ml-1 xl:grid-cols-[1fr] xl:opacity-100'
                      }`}
                  >
                    <span className="overflow-hidden whitespace-nowrap">
                      {t(tab.key)}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Right: Language Switcher + Extension Status Dot + Login/Logout */}
          <div className="relative z-20 flex shrink-0 items-center gap-1 sm:gap-1.5">
            <LanguageSwitcher />

            {extensionConnected ? (() => {
              const extOutdated =
                compareVersions(extensionVersion, LATEST_EXTENSION_VERSION) < 0;
              return (
                <button
                  type="button"
                  onClick={onOpenExtensionModal}
                  title={
                    extOutdated
                      ? t('extensionModal.versionOutdatedTitle', {
                          current: extensionVersion || '?',
                          latest: LATEST_EXTENSION_VERSION,
                        })
                      : `${t('header.extConnected')}${extensionVersion ? ` (v${extensionVersion})` : ''}`
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-1.5 text-xs font-semibold transition sm:px-2.5 ${
                    extOutdated
                      ? 'border-[#f59e0b]/50 bg-[#fffbeb] text-[#b45309] hover:bg-[#fef3c7]'
                      : 'border-[#31a24c]/30 bg-[#31a24c]/10 text-[#1b7a34] hover:bg-[#31a24c]/15'
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      extOutdated ? 'bg-[#d97706]' : 'bg-[#31a24c]'
                    }`}
                  />
                  <span className="hidden whitespace-nowrap sm:inline">Extension</span>
                  <Puzzle className="h-3.5 w-3.5 shrink-0 sm:hidden" />
                </button>
              );
            })() : (
              <button
                type="button"
                onClick={onOpenExtensionModal}
                title={`${t('header.extAdd')} (${t('header.extOneTime')})`}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#dadde1] bg-[#f8fafc] px-2 py-1.5 text-xs font-semibold text-[#4b5563] transition hover:bg-[#e4e6eb] hover:text-[#050505] sm:px-2.5"
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#9ca3af]" />
                <span className="hidden whitespace-nowrap sm:inline">Extension</span>
                <Puzzle className="h-3.5 w-3.5 shrink-0 sm:hidden" />
              </button>
            )}

            {userEmail ? (
              <button
                type="button"
                onClick={onSignOut}
                title={`${t('auth.signOut')} (${userEmail})`}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#dadde1] bg-[#f0f2f5] p-1.5 text-xs font-semibold text-[#65676b] transition hover:bg-[#e41e3f]/10 hover:text-[#e41e3f] 2xl:px-2.5"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden 2xl:inline">{t('auth.signOut')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#0b1d3a] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#13428c] sm:px-3"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline lg:hidden 2xl:inline">{t('auth.signInNav')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (< lg) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-[#dadde1] bg-white/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {TAB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id, true)}
                className={`flex touch-manipulation flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-medium transition active:scale-95 ${isActive
                  ? 'bg-[#e7f3ff] font-semibold text-[#1877f2]'
                  : 'text-[#65676b] hover:bg-[#f0f2f5]'
                  }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="max-w-full truncate">{t(tab.key)}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}

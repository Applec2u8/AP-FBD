import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher';
import { useI18n } from '../contexts/I18nContext';

const TAB_ITEMS = [
  { id: 'templates', key: 'header.nav.templates', icon: FileText },
  { id: 'groups', key: 'header.nav.groups', icon: Users },
  { id: 'campaigns', key: 'header.nav.campaigns', icon: Rocket },
  { id: 'relay', key: 'header.nav.relay', icon: Repeat },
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
        className={`fixed inset-x-0 top-0 z-40 px-2.5 sm:px-4 lg:px-5 transition-[padding] duration-200 ease-out ${scrolled ? 'pt-1.5 lg:pt-2' : 'pt-2.5 sm:pt-3'
          }`}
      >
        <div
          className={`mx-auto flex max-w-[1320px] items-center justify-between gap-2 rounded-2xl border bg-white/95 backdrop-blur-md transition-[shadow,border-color,padding,background-color] duration-200 ease-out lg:rounded-full ${scrolled
            ? 'border-[#dadde1] px-3 py-1.5 shadow-md lg:px-3.5 lg:py-1.5'
            : 'border-[#dadde1] px-3 py-2 shadow-sm lg:px-4 lg:py-2'
            }`}
        >
          {/* Left: AP-FBD Logo Mark + Wordmark + DB Badge */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f0f2f5] p-1 ring-1 ring-[#dadde1] sm:h-10 sm:w-10 sm:rounded-2xl">
              <img
                src="/logo.png"
                alt="AP-FBD"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="shrink-0 whitespace-nowrap text-[13px] font-bold tracking-tight text-[#050505] sm:text-base">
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
                  <span className="hidden xs:inline sm:inline">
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
                  className="hidden shrink-0 items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-2 py-0.5 text-[11px] font-semibold text-[#050505] transition hover:bg-[#e4e6eb] disabled:opacity-50 sm:inline-flex"
                >
                  <RefreshCw className={`h-3 w-3 sm:hidden ${testingDb ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">
                    {testingDb ? t('header.testingDb') : t('header.testDb')}
                  </span>
                </button>
              </div>
              <p
                className={`hidden overflow-hidden text-[11px] leading-tight text-[#65676b] transition-[max-height,opacity] duration-200 sm:block ${scrolled ? 'max-h-0 opacity-0' : 'max-h-4 opacity-100'
                  }`}
              >
                {t('header.subtitle')}
              </p>
            </div>
          </div>

          {/* Center: Floating Nav Pill (Desktop lg+) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center justify-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] p-1 lg:flex"
          >
            {TAB_ITEMS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id, true)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${isActive
                    ? 'bg-[#1877f2] text-white shadow-sm'
                    : 'text-[#65676b] hover:bg-white/70 hover:text-[#050505]'
                    }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{t(tab.key)}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Language Switcher + Extension Button + Login/Logout */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher />

            {extensionConnected ? (
              <button
                type="button"
                onClick={onOpenExtensionModal}
                title={t('header.extConnected')}
                className="inline-flex items-center gap-1 rounded-full border border-[#31a24c]/30 bg-[#31a24c]/10 px-2.5 py-1.5 text-xs font-semibold text-[#31a24c] transition hover:bg-[#31a24c]/15 sm:gap-1.5 sm:px-3"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="hidden md:inline">{t('header.extConnected')}</span>
                {extensionVersion && (
                  <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[10px]">
                    v{extensionVersion}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenExtensionModal}
                className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#166fe5] sm:gap-1.5 sm:px-3"
              >
                <Puzzle className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{t('header.extAdd')}</span>
                <span className="sm:hidden">Ext</span>
                <span className="hidden rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium xl:inline">
                  {t('header.extOneTime')}
                </span>
              </button>
            )}

            {userEmail ? (
              <button
                type="button"
                onClick={onSignOut}
                title={`${t('auth.signOut')} (${userEmail})`}
                className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] p-1.5 text-xs font-semibold text-[#65676b] transition hover:bg-[#e41e3f]/10 hover:text-[#e41e3f] sm:px-2.5"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">{t('auth.signOut')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex items-center gap-1 rounded-full bg-[#0b1d3a] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#13428c]"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{t('auth.signInNav')}</span>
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
        <div className="mx-auto grid max-w-lg grid-cols-4 gap-1">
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

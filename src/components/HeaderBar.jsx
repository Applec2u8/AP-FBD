import React from 'react';
import {
  FileText,
  Users,
  Rocket,
  Repeat,
  Puzzle,
  CheckCircle2,
  Database,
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
}) {
  const { t } = useI18n();

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5">
      <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2.5 rounded-full border border-[#dadde1] bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-md">
        {/* Left: AP-FBD Logo Mark + Wordmark */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#f0f2f5] p-1 ring-1 ring-[#dadde1]">
            <img
              src="/logo.png"
              alt="AP-FBD"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-[#050505]">
                AP-FBD
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  syncStatus === 'connected'
                    ? 'bg-[#31a24c]/10 text-[#31a24c]'
                    : syncStatus === 'error'
                      ? 'bg-[#e41e3f]/10 text-[#e41e3f]'
                      : 'bg-[#f5b914]/15 text-[#9a6b00]'
                }`}
              >
                <Database className="h-3 w-3" />
                {syncStatus === 'connected'
                  ? t('header.dbConnected')
                  : syncStatus === 'error'
                    ? t('header.dbError')
                    : syncStatus === 'connecting'
                      ? t('header.dbConnecting')
                      : t('header.dbLocal')}
              </span>
              <button
                type="button"
                disabled={testingDb}
                onClick={onTestDbConnection}
                className="hidden rounded-full border border-[#dadde1] bg-[#f0f2f5] px-2.5 py-0.5 text-[11px] font-semibold text-[#050505] transition hover:bg-[#e4e6eb] disabled:opacity-50 sm:inline-block"
              >
                {testingDb ? t('header.testingDb') : t('header.testDb')}
              </button>
            </div>
            <p className="hidden text-[11px] text-[#65676b] sm:block">
              {t('header.subtitle')}
            </p>
          </div>
        </div>

        {/* Center: Floating Nav Pill */}
        <nav
          aria-label="Primary navigation"
          className="order-3 flex w-full items-center justify-center gap-1 overflow-x-auto rounded-full border border-[#dadde1] bg-[#f0f2f5] p-1 lg:order-2 lg:w-auto"
        >
          {TAB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[#1877f2] text-white shadow-sm'
                    : 'text-[#65676b] hover:bg-white/70 hover:text-[#050505]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t(tab.key)}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Language Switcher + Extension Button */}
        <div className="order-2 flex items-center gap-2 lg:order-3">
          <LanguageSwitcher />

          {extensionConnected ? (
            <button
              type="button"
              onClick={onOpenExtensionModal}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#31a24c]/30 bg-[#31a24c]/10 px-3.5 py-1.5 text-xs font-semibold text-[#31a24c] transition hover:bg-[#31a24c]/15"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{t('header.extConnected')}</span>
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1877f2] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#166fe5]"
            >
              <Puzzle className="h-4 w-4 shrink-0" />
              <span>{t('header.extAdd')}</span>
              <span className="hidden rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium xl:inline">
                {t('header.extOneTime')}
              </span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

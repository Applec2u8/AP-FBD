import React from 'react';
import {
  ShieldCheck,
  Rocket,
  Layers,
  Users,
  Activity,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

export default function HeroBanner({
  templatesCount,
  enabledGroupsCount,
  totalGroupsCount,
  activeRunsCount,
  todayPostedCount,
  dailyQuota = 15,
  extensionConnected,
  onQuickLaunch,
}) {
  const { t } = useI18n();
  const quotaPct = Math.min(100, Math.round((todayPostedCount / dailyQuota) * 100));
  const marqueeItems = t('hero.marquee');
  const marqueeList = Array.isArray(marqueeItems) ? marqueeItems : [];

  return (
    <section className="mx-auto max-w-[1320px] px-2 pt-2 sm:px-5 sm:pt-3">
      <div className="relative overflow-hidden rounded-[18px] bg-[#1877f2] p-1.5 shadow-sm sm:rounded-[24px] sm:p-2.5">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 px-1.5 sm:mb-1.5 sm:px-2">
          <div className="inline-flex min-w-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs sm:px-2.5 sm:py-0.5 sm:text-[11px]">
            <ShieldCheck className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
            <span className="truncate">{t('hero.ribbon')}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-medium text-white/90 sm:text-[11px]">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full sm:h-2 sm:w-2 ${
                extensionConnected ? 'bg-[#31a24c] ring-2 ring-[#31a24c]/30' : 'bg-[#f5b914]'
              }`}
            />
            <span className="truncate">
              {extensionConnected ? t('hero.extReady') : t('hero.extNotReady')}
            </span>
          </div>
        </div>

        <div className="relative rounded-[14px] bg-[#e7f3ff] p-3 sm:rounded-[18px] sm:px-5 sm:py-4">
          <div className="mb-2.5 flex flex-col justify-between gap-2 sm:mb-3 sm:gap-3 lg:flex-row lg:items-center">
            <div className="max-w-2xl space-y-1">
              <div className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#1877f2] shadow-2xs sm:text-[11px]">
                <Activity className="h-3 w-3 shrink-0" />
                <span className="leading-tight">{t('hero.badge')}</span>
              </div>
              <h1 className="text-[15px] font-bold leading-snug tracking-tight text-[#050505] sm:text-lg lg:text-[21px]">
                {t('hero.title')}
              </h1>
              <p className="text-[11px] leading-snug text-[#65676b] sm:text-xs">
                {t('hero.desc')}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onQuickLaunch}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1877f2] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#166fe5] sm:w-auto sm:px-5 sm:py-2.5 sm:text-xs"
              >
                <Rocket className="h-3.5 w-3.5" />
                <span>{t('hero.cta')}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4">
            <div className="min-w-0 overflow-hidden rounded-xl border border-[#dadde1] bg-white p-2.5 sm:px-3.5 sm:py-2.5">
              <div className="flex items-start justify-between gap-1 text-[10px] font-medium leading-tight text-[#65676b] sm:text-[11px]">
                <span className="min-w-0 break-words">{t('hero.stats.quotaTitle')}</span>
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#1877f2]" />
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-1 gap-y-0 sm:mt-1.5">
                <span className="text-lg font-bold leading-none text-[#050505] sm:text-xl">{todayPostedCount}</span>
                <span className="min-w-0 break-words text-[9.5px] leading-tight text-[#65676b] sm:text-[11px]">
                  {t('hero.stats.quotaUnit', { cap: dailyQuota })}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#f0f2f5] sm:mt-2">
                <div
                  className={`h-full rounded-full transition-all ${
                    quotaPct > 90
                      ? 'bg-[#e41e3f]'
                      : quotaPct > 70
                        ? 'bg-[#f5b914]'
                        : 'bg-[#31a24c]'
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            </div>

            <div className="min-w-0 overflow-hidden rounded-xl border border-[#dadde1] bg-white p-2.5 sm:px-3.5 sm:py-2.5">
              <div className="flex items-start justify-between gap-1 text-[10px] font-medium leading-tight text-[#65676b] sm:text-[11px]">
                <span className="min-w-0 break-words">{t('hero.stats.activeTitle')}</span>
                <Activity className="h-3.5 w-3.5 shrink-0 text-[#31a24c]" />
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-1 sm:mt-1.5">
                <span className="text-lg font-bold leading-none text-[#050505] sm:text-xl">{activeRunsCount}</span>
                <span className="min-w-0 break-words text-[9.5px] leading-tight text-[#65676b] sm:text-[11px]">{t('hero.stats.activeUnit')}</span>
              </div>
              <p className="mt-1 line-clamp-1 text-[9.5px] leading-tight text-[#65676b] sm:mt-1.5 sm:text-[10.5px]">
                {t('hero.stats.activeSub')}
              </p>
            </div>

            <div className="min-w-0 overflow-hidden rounded-xl border border-[#dadde1] bg-white p-2.5 sm:px-3.5 sm:py-2.5">
              <div className="flex items-start justify-between gap-1 text-[10px] font-medium leading-tight text-[#65676b] sm:text-[11px]">
                <span className="min-w-0 break-words">{t('hero.stats.templatesTitle')}</span>
                <Layers className="h-3.5 w-3.5 shrink-0 text-[#1877f2]" />
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-1 sm:mt-1.5">
                <span className="text-lg font-bold leading-none text-[#050505] sm:text-xl">{templatesCount}</span>
                <span className="min-w-0 break-words text-[9.5px] leading-tight text-[#65676b] sm:text-[11px]">{t('hero.stats.templatesUnit')}</span>
              </div>
              <p className="mt-1 line-clamp-1 text-[9.5px] leading-tight text-[#65676b] sm:mt-1.5 sm:text-[10.5px]">
                {t('hero.stats.templatesSub')}
              </p>
            </div>

            <div className="min-w-0 overflow-hidden rounded-xl border border-[#dadde1] bg-white p-2.5 sm:px-3.5 sm:py-2.5">
              <div className="flex items-start justify-between gap-1 text-[10px] font-medium leading-tight text-[#65676b] sm:text-[11px]">
                <span className="min-w-0 break-words">{t('hero.stats.groupsTitle')}</span>
                <Users className="h-3.5 w-3.5 shrink-0 text-[#1877f2]" />
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-1 sm:mt-1.5">
                <span className="text-lg font-bold leading-none text-[#050505] sm:text-xl">{enabledGroupsCount}</span>
                <span className="min-w-0 break-words text-[9.5px] leading-tight text-[#65676b] sm:text-[11px]">
                  {t('hero.stats.groupsUnit', { total: totalGroupsCount })}
                </span>
              </div>
              <p className="mt-1 line-clamp-1 text-[9.5px] leading-tight text-[#65676b] sm:mt-1.5 sm:text-[10.5px]">
                {t('hero.stats.groupsSub')}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-1.5 overflow-hidden rounded-full bg-[#1c1e21] py-1 text-[10px] text-white/90 sm:mt-2 sm:py-1.5 sm:text-[11px]">
          <div className="animate-marquee flex items-center gap-6 whitespace-nowrap px-3 sm:gap-8 sm:px-4">
            {[...marqueeList, ...marqueeList].map((item, idx) => (
              <span key={idx} className="inline-flex items-center gap-1.5">
                <span className="h-1 w-1 rounded-full bg-[#1877f2] sm:h-1.5 sm:w-1.5" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

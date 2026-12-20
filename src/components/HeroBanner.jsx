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
    <section className="mx-auto max-w-[1320px] px-3 pt-4 sm:px-5">
      <div className="relative overflow-hidden rounded-[28px] bg-[#1877f2] p-2.5 sm:p-3.5 shadow-sm">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-medium text-white backdrop-blur-xs">
            <ShieldCheck className="h-4 w-4" />
            <span>{t('hero.ribbon')}</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-white/90">
            <span
              className={`h-2 w-2 rounded-full ${
                extensionConnected ? 'bg-[#31a24c] ring-4 ring-[#31a24c]/30' : 'bg-[#f5b914]'
              }`}
            />
            <span>
              {extensionConnected ? t('hero.extReady') : t('hero.extNotReady')}
            </span>
          </div>
        </div>

        <div className="relative rounded-[22px] bg-[#e7f3ff] p-5 sm:p-7">
          <div className="mb-4 flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#1877f2] shadow-2xs">
                <Activity className="h-3.5 w-3.5" />
                <span>{t('hero.badge')}</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#050505] sm:text-3xl">
                {t('hero.title')}
              </h1>
              <p className="text-sm leading-relaxed text-[#65676b]">
                {t('hero.desc')}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onQuickLaunch}
                className="inline-flex items-center gap-2 rounded-full bg-[#1877f2] px-6 py-3.5 text-sm font-semibold text-white shadow-md transition hover:bg-[#166fe5]"
              >
                <Rocket className="h-4 w-4" />
                <span>{t('hero.cta')}</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#dadde1] bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#65676b]">
                <span>{t('hero.stats.quotaTitle')}</span>
                <Clock className="h-4 w-4 text-[#1877f2]" />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[#050505]">{todayPostedCount}</span>
                <span className="text-xs text-[#65676b]">
                  {t('hero.stats.quotaUnit', { cap: dailyQuota })}
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#f0f2f5]">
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

            <div className="rounded-2xl border border-[#dadde1] bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#65676b]">
                <span>{t('hero.stats.activeTitle')}</span>
                <Activity className="h-4 w-4 text-[#31a24c]" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#050505]">{activeRunsCount}</span>
                <span className="text-xs text-[#65676b]">{t('hero.stats.activeUnit')}</span>
              </div>
              <p className="mt-2 text-[11px] text-[#65676b]">
                {t('hero.stats.activeSub')}
              </p>
            </div>

            <div className="rounded-2xl border border-[#dadde1] bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#65676b]">
                <span>{t('hero.stats.templatesTitle')}</span>
                <Layers className="h-4 w-4 text-[#1877f2]" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#050505]">{templatesCount}</span>
                <span className="text-xs text-[#65676b]">{t('hero.stats.templatesUnit')}</span>
              </div>
              <p className="mt-2 text-[11px] text-[#65676b]">
                {t('hero.stats.templatesSub')}
              </p>
            </div>

            <div className="rounded-2xl border border-[#dadde1] bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#65676b]">
                <span>{t('hero.stats.groupsTitle')}</span>
                <Users className="h-4 w-4 text-[#1877f2]" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#050505]">{enabledGroupsCount}</span>
                <span className="text-xs text-[#65676b]">
                  {t('hero.stats.groupsUnit', { total: totalGroupsCount })}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-[#65676b]">
                {t('hero.stats.groupsSub')}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-2.5 overflow-hidden rounded-full bg-[#1c1e21] py-2 text-xs text-white/90">
          <div className="animate-marquee flex items-center gap-8 whitespace-nowrap px-4">
            {[...marqueeList, ...marqueeList].map((item, idx) => (
              <span key={idx} className="inline-flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#1877f2]" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

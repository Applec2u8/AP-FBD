import React, { useState } from 'react';
import {
  BookOpen,
  ArrowRight,
  CheckCircle2,
  Database,
  HardDrive,
  Cloud,
  Upload,
  Eye,
  Save,
  Plus,
  Copy,
  RefreshCw,
  Settings,
  Power,
  Play,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Rocket,
  RotateCcw,
  Pause,
  OctagonX,
  Zap,
  SkipForward,
  PanelTopClose,
  Film,
  Globe,
  Hash,
  GripHorizontal,
  Loader2,
  ListChecks,
  Clock,
} from 'lucide-react';
import { GUIDE_SECTIONS, GUIDE_CONTENT } from '../../data/guideContent';
import { useI18n } from '../../contexts/I18nContext';

const BADGE_TONES = {
  blue: 'bg-[#1877f2] text-white',
  amber: 'bg-[#f5b914]/25 text-[#7a5400] border border-[#f5b914]/50',
  red: 'bg-[#e41e3f] text-white',
  gray: 'bg-[#f0f2f5] text-[#4b4f56] border border-[#dadde1]',
  outline: 'bg-white text-[#1877f2] border border-[#1877f2]',
  purple: 'bg-[#7c3aed] text-white',
  green: 'bg-[#31a24c] text-white',
};

function StepList({ steps }) {
  return (
    <div className="space-y-2.5">
      {steps.map((s) => (
        <div
          key={s.n}
          className="flex items-start gap-3 rounded-2xl border border-[#dadde1] bg-white p-3"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-[11px] font-bold text-white">
            {s.n}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#050505] sm:text-[13px]">{s.title}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#65676b] sm:text-xs">{s.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function SectionCard({ id, title, lead, hashtag, openLabel, onOpenTab, children }) {
  return (
    <section
      id={`guide-section-${id}`}
      className="scroll-mt-36 space-y-4 rounded-[24px] border border-[#dadde1] bg-[#f8fafc] p-4 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#dadde1] pb-3.5">
        <div className="min-w-0 space-y-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#e7f3ff] px-2.5 py-0.5 text-[11px] font-bold text-[#1877f2]">
            <Hash className="h-3 w-3" />
            {hashtag.replace(/^#/, '')}
          </span>
          <h2 className="text-base font-bold text-[#050505] sm:text-lg">{title}</h2>
          <p className="text-xs leading-relaxed text-[#65676b] sm:text-[13px]">{lead}</p>
        </div>
        {onOpenTab && (
          <button
            type="button"
            onClick={onOpenTab}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1877f2] ring-1 ring-[#1877f2]/35 transition hover:bg-[#e7f3ff]"
          >
            <span>{openLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

export default function GuideTab({ onNavigateTab }) {
  const { locale, t } = useI18n();
  const content = GUIDE_CONTENT[locale] || GUIDE_CONTENT.th;
  const [activeHashtag, setActiveHashtag] = useState('overview');

  const scrollToSection = (id) => {
    setActiveHashtag(id);
    const el = document.getElementById(`guide-section-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const s = content.sections;

  return (
    <div className="space-y-5">
      {/* Guide Hero Header */}
      <div className="overflow-hidden rounded-[24px] border border-[#1877f2]/25 bg-gradient-to-br from-[#0b1d3a] via-[#13428c] to-[#1877f2] p-5 text-white shadow-sm sm:p-6">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-xs">
          <BookOpen className="h-3.5 w-3.5" />
          <span>{content.badge}</span>
        </div>
        <h1 className="mt-2.5 text-xl font-bold tracking-tight sm:text-2xl">
          {content.title}
        </h1>
        <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-white/85 sm:text-sm">
          {content.subtitle}
        </p>

        {/* Highlighted Hashtag Quick-Jump Pills */}
        <div className="mt-4 space-y-2 border-t border-white/15 pt-3.5">
          <p className="text-[11px] font-semibold text-white/80">{content.jumpLabel}</p>
          <div className="flex flex-wrap gap-2">
            {GUIDE_SECTIONS.map((sec) => {
              const active = activeHashtag === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-[#f5b914] text-[#050505] shadow-md ring-2 ring-white/60'
                      : 'bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25'
                  }`}
                >
                  {content.hashtags[sec.hashtagKey]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section 1: Overview */}
      <SectionCard
        id="overview"
        hashtag={content.hashtags.overview}
        title={s.overview.title}
        lead={s.overview.lead}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <StepList steps={s.overview.steps} />
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#f59e0b]/45 bg-[#fffbeb] p-3 text-xs text-[#92400e]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#d97706]" />
              <div>
                <p className="font-bold">{s.overview.limitTitle}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed">{s.overview.limitDesc}</p>
              </div>
            </div>
          </div>

          {/* Mini UI Mockup: Header & Side Panel */}
          <div className="flex flex-col justify-center gap-3 rounded-2xl border border-[#dadde1] bg-white p-4 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-3 py-2">
              <div className="flex items-center gap-1.5">
                <span className="h-6 w-6 rounded-lg bg-[#1877f2] text-center text-[10px] font-bold leading-6 text-white">
                  AP
                </span>
                <span className="text-xs font-bold text-[#050505]">AP-FBD</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#31a24c]/15 px-2 py-0.5 text-[10px] font-semibold text-[#1b6e2d]">
                  <Database className="h-2.5 w-2.5" />
                  {s.overview.mockup.db}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#31a24c]/30 bg-[#31a24c]/10 px-2.5 py-1 text-[10px] font-bold text-[#1b6e2d]">
                <CheckCircle2 className="h-3 w-3" />
                {s.overview.mockup.connected} v1.2.5
              </span>
            </div>

            <div className="grid grid-cols-12 gap-2 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/70 p-2.5">
              <div className="col-span-7 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#1877f2]/40 bg-white p-4 text-center">
                <Globe className="h-5 w-5 text-[#1877f2]" />
                <span className="mt-1 text-[11px] font-bold text-[#050505]">Facebook Group</span>
                <span className="text-[10px] text-[#65676b]">Main Chrome Window</span>
              </div>
              <div className="col-span-5 flex flex-col gap-1.5 rounded-xl border border-[#1877f2]/30 bg-white p-2.5">
                <div className="flex items-center justify-center gap-1 rounded-full bg-[#f0f2f5] p-0.5 text-[9px] font-bold">
                  <span className="rounded-full px-2 py-0.5 text-[#65676b]">{s.overview.mockup.prod}</span>
                  <span className="rounded-full bg-[#1877f2] px-2 py-0.5 text-white">{s.overview.mockup.dev}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#e7f3ff]" />
                <div className="h-2 w-4/5 rounded-full bg-[#f0f2f5]" />
                <div className="mt-auto rounded-lg bg-[#1877f2] py-1 text-center text-[9px] font-bold text-white">
                  Side Panel
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-snug text-[#65676b]">
              {s.overview.mockup.sidepanelNote}
            </p>
          </div>
        </div>
      </SectionCard>

      {/* Section 2: Templates */}
      <SectionCard
        id="templates"
        hashtag={content.hashtags.templates}
        title={s.templates.title}
        lead={s.templates.lead}
        openLabel={content.openTabBtn.replace('{tab}', t('header.nav.templates'))}
        onOpenTab={() => onNavigateTab?.('templates')}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <StepList steps={s.templates.steps} />
            <div className="rounded-2xl border border-[#dadde1] bg-white p-3.5">
              <p className="text-xs font-bold text-[#050505]">{s.templates.varsTitle}</p>
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {s.templates.vars.map((v) => (
                  <div
                    key={v.token}
                    className="flex flex-col rounded-xl border border-[#dadde1] bg-[#f8fafc] px-2.5 py-2"
                  >
                    <code className="text-[11px] font-bold text-[#1877f2]">{v.token}</code>
                    <span className="mt-0.5 text-[10px] text-[#65676b]">{v.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Mini UI Mockup: Template Editor */}
          <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dadde1] pb-2.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-3 py-1 text-[11px] font-semibold text-white">
                <Plus className="h-3 w-3" /> {s.templates.mockup.newBtn.replace(/^\+\s*/, '')}
              </span>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-[#1877f2]">
                  <Eye className="h-3 w-3" /> {s.templates.mockup.previewBtn}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-white">
                  <Save className="h-3 w-3" /> {s.templates.mockup.saveBtn}
                </span>
              </div>
            </div>

            {/* Media Source Mockup Toggle */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-start gap-2 rounded-xl border-2 border-[#31a24c] bg-[#31a24c]/10 p-2.5">
                <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-[#1b6e2d]" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#050505]">{s.templates.mockup.localTitle}</p>
                  <span className="inline-block rounded-full bg-[#31a24c]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#1b6e2d]">
                    {s.templates.mockup.localBadge}
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-[#dadde1] bg-[#f8fafc] p-2.5 opacity-80">
                <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[#b45309]" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#050505]">{s.templates.mockup.cloudTitle}</p>
                  <span className="inline-block rounded-full bg-[#f5b914]/25 px-1.5 py-0.5 text-[9px] font-bold text-[#7a5400]">
                    {s.templates.mockup.cloudBadge}
                  </span>
                </div>
              </div>
            </div>

            {/* Media Grid Mockup */}
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#31a24c]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1b6e2d]">
                <ShieldCheck className="h-3 w-3" /> {s.templates.mockup.persistNote}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="relative flex aspect-square flex-col items-center justify-center rounded-xl border border-[#dadde1] bg-[#f0f2f5]"
                >
                  <span
                    className={`absolute top-1.5 left-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white ${
                      idx === 1 ? 'bg-[#1877f2]' : 'bg-black/60'
                    }`}
                  >
                    {idx === 1 ? s.templates.mockup.cover : `#${idx}`}
                  </span>
                  <Film className="h-5 w-5 text-[#65676b]" />
                  <span className="mt-1 text-[9px] text-[#65676b]">clip_{idx}.mp4</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1877f2] px-3 py-1.5 text-[11px] font-semibold text-white">
                <Upload className="h-3.5 w-3.5" /> {s.templates.mockup.uploadBtn}
              </span>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Section 3: Groups Import */}
      <SectionCard
        id="groups"
        hashtag={content.hashtags.groups}
        title={s.groups.title}
        lead={s.groups.lead}
        openLabel={content.openTabBtn.replace('{tab}', t('header.nav.groups'))}
        onOpenTab={() => onNavigateTab?.('groups')}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <div className="rounded-2xl border border-[#1877f2]/30 bg-white p-4">
              <p className="text-xs font-bold text-[#1877f2]">{s.groups.whereTitle}</p>
              <ol className="mt-2 space-y-2 text-xs text-[#050505]">
                {s.groups.whereSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e7f3ff] text-[10px] font-bold text-[#1877f2]">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {s.groups.features.map((f) => (
                <div key={f.title} className="rounded-2xl border border-[#dadde1] bg-white p-3">
                  <p className="text-[11px] font-bold text-[#050505]">{f.title}</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-[#65676b]">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Mini UI Mockup: Browser URL Bar -> Bulk Import */}
          <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4 lg:col-span-6">
            <div>
              <p className="text-[10px] font-bold text-[#65676b]">{s.groups.mockup.addressLabel}</p>
              <div className="mt-1 flex items-center gap-2 rounded-full border-2 border-[#1877f2] bg-[#f0f2f5] px-3 py-1.5 text-[11px]">
                <Globe className="h-3.5 w-3.5 shrink-0 text-[#1877f2]" />
                <span className="truncate font-mono text-[#050505]">
                  https://www.facebook.com/groups/1099335482686780/
                </span>
                <Copy className="ml-auto h-3.5 w-3.5 shrink-0 text-[#1877f2]" />
              </div>
            </div>

            <div className="text-center text-xs font-bold text-[#1877f2]">↓ Paste ↓</div>

            <div>
              <p className="text-[10px] font-bold text-[#65676b]">{s.groups.mockup.bulkLabel}</p>
              <div className="mt-1 space-y-1 rounded-xl border border-[#dadde1] bg-[#f8fafc] p-2.5 font-mono text-[10px] text-[#050505]">
                <div>https://www.facebook.com/groups/1099335482686780/</div>
                <div>https://www.facebook.com/groups/796639781829393/</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-[#1877f2] px-3 py-1 text-[10px] font-semibold text-white">
                {s.groups.mockup.addBtn}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#1877f2] bg-[#e7f3ff] px-2.5 py-1 text-[10px] font-semibold text-[#1877f2]">
                <RefreshCw className="h-3 w-3" /> {s.groups.mockup.syncBtn}
              </span>
              <span className="rounded-full border border-[#dadde1] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#050505]">
                {s.groups.mockup.copyBtn}
              </span>
              <span className="rounded-full bg-[#f5b914]/20 px-2.5 py-1 text-[10px] font-semibold text-[#7a5400]">
                {s.groups.mockup.pendingSync}
              </span>
              <span className="rounded-full bg-[#7c3aed]/15 px-2.5 py-1 text-[10px] font-semibold text-[#5b21b6]">
                {s.groups.mockup.randomMode}
              </span>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Section 4: Relay, Delay & Anti-Spam */}
      <SectionCard
        id="relay"
        hashtag={content.hashtags.relay}
        title={s.relay.title}
        lead={s.relay.lead}
        openLabel={content.openTabBtn.replace('{tab}', t('header.nav.relay'))}
        onOpenTab={() => onNavigateTab?.('relay')}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <StepList steps={s.relay.steps} />
            <div className="space-y-2 rounded-2xl border border-[#dadde1] bg-white p-3.5">
              {s.relay.tips.map((tip) => (
                <div key={tip.label} className="text-[11px] leading-relaxed">
                  <strong className="text-[#050505]">{tip.label}:</strong>{' '}
                  <span className="text-[#65676b]">{tip.desc}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Mini UI Mockup: Anti-Spam + Relay Card */}
          <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4 lg:col-span-6">
            {/* Anti-Spam Sliders Mockup */}
            <div className="space-y-2 rounded-xl border border-[#dadde1] bg-[#f8fafc] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#050505]">
                  <ShieldCheck className="h-4 w-4 text-[#1877f2]" /> Anti-Spam Guard
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#65676b]">
                  <RotateCcw className="h-2.5 w-2.5" /> {s.relay.mockup.restoreBtn}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-[#dadde1] bg-white p-2">
                  <p className="text-[9px] text-[#65676b]">{s.relay.mockup.minLabel}</p>
                  <p className="text-sm font-bold text-[#1877f2]">15s</p>
                </div>
                <div className="rounded-lg border border-[#dadde1] bg-[#f0f2f5] p-2">
                  <p className="text-[9px] text-[#65676b]">{s.relay.mockup.maxLabel}</p>
                  <p className="text-sm font-bold text-[#050505]">30s</p>
                </div>
                <div className="rounded-lg border border-[#dadde1] bg-white p-2">
                  <p className="text-[9px] text-[#65676b]">{s.relay.mockup.batchLabel}</p>
                  <p className="text-sm font-bold text-[#050505]">4 / 15m</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[9.5px] font-semibold">
                <span className="rounded-full bg-[#31a24c]/15 px-2 py-0.5 text-[#1b6e2d]">{s.relay.mockup.riskLow}</span>
                <span className="rounded-full bg-[#f5b914]/20 px-2 py-0.5 text-[#7a5400]">{s.relay.mockup.riskMed}</span>
                <span className="rounded-full bg-[#e41e3f]/10 px-2 py-0.5 text-[#e41e3f]">{s.relay.mockup.riskHigh}</span>
              </div>
            </div>

            {/* Saved Relay Card Mockup (Matching New Bottom Run Button Layout) */}
            <div className="overflow-hidden rounded-2xl border border-[#dadde1] bg-white">
              <div className="space-y-2 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-[#050505]">{s.relay.mockup.ruleName}</span>
                  <span className="rounded-full bg-[#f5b914]/20 px-2 py-0.5 text-[10px] font-semibold text-[#7a5400]">
                    {s.relay.mockup.modeDry}
                  </span>
                  <span className="rounded-full bg-[#1877f2]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1877f2]">
                    {s.relay.mockup.antiSpamBadge}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f2f5] px-2 py-0.5 text-[10px] font-semibold text-[#4b4f56]">
                    <Clock className="h-2.5 w-2.5" /> {s.relay.mockup.etaBadge}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-[#f5b914]/60 bg-[#f5b914]/15 px-2.5 py-1 text-[10px] font-semibold text-[#7a5400]">
                    {s.relay.mockup.modeLive}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#050505]">
                    <Settings className="h-3 w-3" /> {s.relay.mockup.settingsBtn}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#31a24c]/15 px-2.5 py-1 text-[10px] font-semibold text-[#1b6e2d]">
                    <Power className="h-3 w-3" /> {s.relay.mockup.enabledBtn}
                  </span>
                </div>
              </div>
              <div className="border-t border-[#dadde1]/70 bg-[#f8faff] px-3 py-2">
                <div className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1877f2] py-2 text-xs font-bold text-white">
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {s.relay.mockup.runNowBtn}
                </div>
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Section 5: Live Queue Controls */}
      <SectionCard
        id="campaigns"
        hashtag={content.hashtags.campaigns}
        title={s.campaigns.title}
        lead={s.campaigns.lead}
        openLabel={content.openTabBtn.replace('{tab}', t('header.nav.campaigns'))}
        onOpenTab={() => onNavigateTab?.('campaigns')}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-7">
            {s.campaigns.controls.map((ctrl) => (
              <div key={ctrl.badge} className="rounded-2xl border border-[#dadde1] bg-white p-3">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    BADGE_TONES[ctrl.color] || BADGE_TONES.gray
                  }`}
                >
                  {ctrl.color === 'amber' && <Pause className="h-2.5 w-2.5" />}
                  {ctrl.color === 'red' && <OctagonX className="h-2.5 w-2.5" />}
                  {ctrl.badge === 'Now (Instant)' && <Zap className="h-2.5 w-2.5" />}
                  {ctrl.badge.startsWith('Skip') && <SkipForward className="h-2.5 w-2.5" />}
                  {ctrl.badge.startsWith('Close') && <PanelTopClose className="h-2.5 w-2.5" />}
                  {ctrl.badge}
                </span>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#65676b]">{ctrl.desc}</p>
              </div>
            ))}
          </div>

          {/* Mini UI Mockups: Floating Progress Bar + Needs Review Alert */}
          <div className="space-y-3 lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-[#1877f2]/40 bg-white shadow-sm">
              <div className="flex items-center gap-1.5 bg-gradient-to-r from-[#1877f2] to-[#0b5ed7] px-3 py-2 text-[11px] font-bold text-white">
                <GripHorizontal className="h-3.5 w-3.5 opacity-80" />
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{s.campaigns.mockup.floatingTitle}</span>
              </div>
              <div className="h-1.5 w-full bg-[#e7f3ff]">
                <div className="h-full w-1/2 bg-[#1877f2]" />
              </div>
              <div className="space-y-2 p-3">
                <p className="rounded-xl bg-[#fff8e1] px-2.5 py-2 text-[10px] font-semibold leading-relaxed text-[#7a5400]">
                  {s.campaigns.mockup.floatingWarn}
                </p>
                <div className="rounded-xl border border-[#1877f2]/30 bg-[#e7f3ff]/60 py-1.5 text-center text-[10px] font-semibold text-[#1877f2]">
                  {s.campaigns.mockup.floatingBtn}
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-[#f59e0b]/50 bg-[#fffbeb] p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#92400e]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#d97706]" />
                {s.campaigns.mockup.needsReviewTitle}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#f59e0b]/35 bg-white p-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#050505]">Test Post Group</p>
                  <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-[9px] font-semibold text-[#92400e]">
                    {s.campaigns.mockup.reason}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2 py-0.5 text-[9.5px] font-semibold text-white">
                    <ExternalLink className="h-2.5 w-2.5" /> {s.campaigns.mockup.goToTab}
                  </span>
                  <span className="rounded-full border border-[#31a24c] px-2 py-0.5 text-[9.5px] font-semibold text-[#1b6e2d]">
                    {s.campaigns.mockup.markReady}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Section 6: Post-Run & Promote to Live */}
      <SectionCard
        id="postrun"
        hashtag={content.hashtags.postrun}
        title={s.postrun.title}
        lead={s.postrun.lead}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            {s.postrun.blocks.map((b) => (
              <div key={b.title} className="rounded-2xl border border-[#dadde1] bg-white p-3.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    BADGE_TONES[b.tone] || BADGE_TONES.blue
                  }`}
                >
                  {b.tone === 'green' && <Rocket className="h-2.5 w-2.5" />}
                  {b.tone === 'purple' && <ShieldCheck className="h-2.5 w-2.5" />}
                  {b.tone === 'blue' && <RotateCcw className="h-2.5 w-2.5" />}
                  {b.tag}
                </span>
                <h3 className="mt-1.5 text-xs font-bold text-[#050505] sm:text-sm">{b.title}</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-[#65676b] sm:text-xs">{b.desc}</p>
              </div>
            ))}
          </div>

          {/* Mini UI Mockup: Post-Run Modal */}
          <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4 lg:col-span-5">
            <p className="text-xs font-bold text-[#050505]">{s.postrun.mockup.title}</p>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-lg bg-[#f0f2f5] p-2">
                <p className="text-[9px] text-[#65676b]">{s.postrun.mockup.total}</p>
                <p className="text-sm font-bold text-[#050505]">4</p>
              </div>
              <div className="rounded-lg bg-[#31a24c]/15 p-2">
                <p className="text-[9px] text-[#1b6e2d]">{s.postrun.mockup.ready}</p>
                <p className="text-sm font-bold text-[#1b6e2d]">2</p>
              </div>
              <div className="rounded-lg bg-[#fffbeb] p-2">
                <p className="text-[9px] text-[#92400e]">{s.postrun.mockup.review}</p>
                <p className="text-sm font-bold text-[#b45309]">1</p>
              </div>
              <div className="rounded-lg bg-[#e41e3f]/10 p-2">
                <p className="text-[9px] text-[#c81835]">{s.postrun.mockup.failed}</p>
                <p className="text-sm font-bold text-[#e41e3f]">1</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#31a24c] py-2 text-center text-[11px] font-bold text-white">
              <Rocket className="mr-1 inline h-3.5 w-3.5" />
              {s.postrun.mockup.confirmLive}
            </div>

            <div className="space-y-1.5 rounded-xl border border-[#dadde1] bg-[#f8fafc] p-2.5 text-[11px] font-semibold">
              <div className="flex items-center gap-1.5 text-[#050505]">
                <ListChecks className="h-3.5 w-3.5 text-[#1877f2]" />
                {s.postrun.mockup.scopeAll}
              </div>
              <div className="rounded-lg bg-[#e7f3ff] px-2 py-1 text-[#1877f2]">
                {s.postrun.mockup.scopeIssues}
              </div>
              <div className="px-2 py-0.5 text-[#1b6e2d]">{s.postrun.mockup.scopeSuspect}</div>
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

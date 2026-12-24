import React, { useState, useRef, useEffect } from 'react';
import { GripHorizontal, Loader2, PauseCircle, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

export default function FloatingQueueProgress({ jobRuns = [], cooldownState = null, onJumpToQueue }) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const [pos, setPos] = useState(null); // null -> default top-right corner
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const cardRef = useRef(null);

  const activeRun =
    jobRuns.find((r) => r.status === 'running') ||
    jobRuns.find((r) => r.status === 'paused') ||
    null;

  useEffect(() => {
    const onMove = (e) => {
      if (!dragRef.current.active) return;
      const el = cardRef.current;
      const width = el?.offsetWidth || 300;
      const height = el?.offsetHeight || 120;
      const nextX = dragRef.current.origX + (e.clientX - dragRef.current.startX);
      const nextY = dragRef.current.origY + (e.clientY - dragRef.current.startY);
      const maxX = Math.max(8, window.innerWidth - width - 8);
      const maxY = Math.max(8, window.innerHeight - height - 8);
      setPos({
        x: Math.min(maxX, Math.max(8, nextX)),
        y: Math.min(maxY, Math.max(8, nextY)),
      });
    };
    const onUp = () => {
      dragRef.current.active = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  if (!activeRun) return null;

  const items = activeRun.items || [];
  const total = items.length;
  const done = items.filter(
    (it) => it.status === 'success' || it.status === 'failed' || it.status === 'skipped'
  ).length;
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const runningItem = items.find((it) => it.status === 'running');
  const isPaused = activeRun.status === 'paused';
  const showCooldown =
    cooldownState && cooldownState.runId === activeRun.id && cooldownState.remainingSec > 0;

  const handlePointerDown = (e) => {
    if (e.target.closest('button')) return;
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const style = pos
    ? { left: `${pos.x}px`, top: `${pos.y}px` }
    : { right: '12px', top: '76px' };

  return (
    <div
      ref={cardRef}
      style={style}
      className="fixed z-[85] w-[calc(100vw-24px)] max-w-[340px] overflow-hidden rounded-2xl border border-[#1877f2]/40 bg-white/95 shadow-[0_14px_38px_rgba(24,119,242,0.22)] backdrop-blur-md"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handlePointerDown}
        className={`flex cursor-grab touch-none select-none items-center justify-between gap-2 px-3 py-2 text-white active:cursor-grabbing ${
          isPaused
            ? 'bg-gradient-to-r from-[#b45309] to-[#d97706]'
            : 'bg-gradient-to-r from-[#1877f2] to-[#0b5ed7]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <GripHorizontal className="h-4 w-4 shrink-0 opacity-85" />
          {isPaused ? (
            <PauseCircle className="h-4 w-4 shrink-0" />
          ) : (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          )}
          <span className="truncate text-xs font-bold">
            {isPaused ? t('campaigns.floatingPaused') : t('campaigns.floatingTitle')} ({pct}%)
          </span>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="shrink-0 rounded-full p-0.5 text-white/90 hover:bg-white/20"
        >
          {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
      </div>

      {/* Slim Progress Bar (always visible even when collapsed) */}
      <div className="h-1.5 w-full overflow-hidden bg-[#e7f3ff]">
        <div
          className={`h-full transition-all duration-500 ${
            isPaused ? 'bg-[#d97706]' : 'bg-[#1877f2]'
          }`}
          style={{ width: `${Math.max(4, pct)}%` }}
        />
      </div>

      {!collapsed && (
        <div className="space-y-2 p-3 text-xs">
          <p className="rounded-xl bg-[#fff8e1] px-2.5 py-2 text-[11px] font-semibold leading-relaxed text-[#7a5400] ring-1 ring-[#f5b914]/40">
            {t('campaigns.floatingWarning')}
          </p>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate font-semibold text-[#050505]">
              {activeRun.campaign_title}
            </span>
            <span className="shrink-0 font-bold text-[#1877f2]">
              {t('campaigns.floatingProgress', { done, total, pct })}
            </span>
          </div>

          {runningItem && (
            <div className="truncate rounded-lg bg-[#f0f2f5] px-2 py-1 text-[10px] text-[#65676b]">
              ▶ {runningItem.group_label || runningItem.group_url}
            </div>
          )}

          {showCooldown && (
            <div className="inline-flex items-center gap-1 rounded-full bg-[#e7f3ff] px-2.5 py-0.5 text-[10px] font-semibold text-[#1877f2]">
              <Clock className="h-3 w-3 animate-pulse" />
              <span>{cooldownState.remainingSec}s</span>
            </div>
          )}

          {onJumpToQueue && (
            <button
              type="button"
              onClick={() => {
                onJumpToQueue();
                setTimeout(() => {
                  const target =
                    (runningItem && document.getElementById(`queue-item-${runningItem.id}`)) ||
                    document.getElementById(`queue-run-${activeRun.id}`);
                  target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 120);
              }}
              className="w-full rounded-xl border border-[#1877f2]/30 bg-[#e7f3ff]/60 py-1.5 text-[11px] font-semibold text-[#1877f2] transition hover:bg-[#e7f3ff] active:scale-[0.99]"
            >
              {t('campaigns.floatingViewQueue')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

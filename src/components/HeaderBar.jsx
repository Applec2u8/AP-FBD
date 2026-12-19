import React from 'react';
import {
  FileText,
  Users,
  Rocket,
  Repeat,
  Puzzle,
  CheckCircle2,
  Send,
  Database,
} from 'lucide-react';

const TABS = [
  { id: 'templates', label: 'Templates', thLabel: 'คลังเทมเพลต', icon: FileText },
  { id: 'groups', label: 'Groups', thLabel: 'จัดการกลุ่ม', icon: Users },
  { id: 'campaigns', label: 'Campaigns', thLabel: 'เริ่มงาน', icon: Rocket },
  { id: 'relay', label: 'Relay & Settings', thLabel: 'ตารางเวลา', icon: Repeat },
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
  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5">
      <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 rounded-full border border-[#dadde1] bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-md">
        {/* Left: AP-FBO Logo Mark + Wordmark */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1877f2] text-white shadow-sm">
            <Send className="h-5 w-5 -translate-x-0.5 translate-y-0.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-[#050505]">
                AP-FBO
              </span>
              <span
                title={
                  syncStatus === 'connected'
                    ? 'เชื่อมต่อ Supabase จริงแล้ว'
                    : syncStatus === 'error'
                      ? 'Supabase query ล้มเหลว'
                      : 'ยังไม่ได้ตั้งค่า Supabase'
                }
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
                  ? 'Supabase'
                  : syncStatus === 'error'
                    ? 'DB Error'
                    : syncStatus === 'connecting'
                      ? 'Connecting...'
                      : 'No DB'}
              </span>
              <button
                type="button"
                disabled={testingDb}
                onClick={onTestDbConnection}
                className="rounded-full border border-[#dadde1] bg-[#f0f2f5] px-2.5 py-0.5 text-[11px] font-semibold text-[#050505] transition hover:bg-[#e4e6eb] disabled:opacity-50"
              >
                {testingDb ? 'Testing...' : 'Test DB Connection'}
              </button>
            </div>
            <p className="hidden text-[11px] text-[#65676b] sm:block">
              Facebook Group Relay &amp; Automation
            </p>
          </div>
        </div>

        {/* Center: Floating Nav Pill */}
        <nav
          aria-label="Primary navigation"
          className="order-3 flex w-full items-center justify-center gap-1 overflow-x-auto rounded-full border border-[#dadde1] bg-[#f0f2f5] p-1 md:order-2 md:w-auto"
        >
          {TABS.map((tab) => {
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
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: + Extension Button / Status Badge */}
        <div className="order-2 flex items-center gap-2 md:order-3">
          {extensionConnected ? (
            <button
              type="button"
              onClick={onOpenExtensionModal}
              className="inline-flex items-center gap-2 rounded-full border border-[#31a24c]/30 bg-[#31a24c]/10 px-4 py-2 text-xs font-semibold text-[#31a24c] transition hover:bg-[#31a24c]/15"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Extension เชื่อมต่อแล้ว</span>
              {extensionVersion && (
                <span className="hidden rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] sm:inline">
                  v{extensionVersion}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenExtensionModal}
              title="ติดตั้งครั้งแรกครั้งเดียว (One-time setup)"
              className="inline-flex items-center gap-2 rounded-full bg-[#1877f2] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#166fe5]"
            >
              <Puzzle className="h-4 w-4" />
              <span>+ Extension</span>
              <span className="hidden rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium sm:inline">
                One-time
              </span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

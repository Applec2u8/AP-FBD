import React from 'react';
import { AlertOctagon, RotateCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      const raw =
        this.state.error?.stack ||
        this.state.error?.message ||
        String(this.state.error);
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#f0f2f5] p-6">
          <div className="w-full max-w-xl space-y-4 rounded-[28px] border border-[#e41e3f]/40 bg-white p-6 shadow-lg">
            <div className="flex items-center gap-3 text-[#e41e3f]">
              <AlertOctagon className="h-7 w-7 shrink-0" />
              <div>
                <h1 className="text-lg font-bold">เกิดข้อผิดพลาดในหน้าแอป (ErrorBoundary)</h1>
                <p className="text-xs text-[#65676b]">
                  ระบบจับข้อผิดพลาดระดับ Component ไว้เพื่อป้องกันหน้าจอขาว
                </p>
              </div>
            </div>
            <pre className="max-h-60 overflow-auto rounded-2xl border border-[#e41e3f]/20 bg-[#f0f2f5] p-3 font-mono text-[11px] text-[#e41e3f]">
              {raw}
            </pre>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 rounded-full bg-[#1877f2] px-5 py-2 text-xs font-semibold text-white hover:bg-[#166fe5]"
              >
                <RotateCw className="h-3.5 w-3.5" />
                รีเฟรชหน้าเว็บ
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, KeyRound, Loader2, ShieldCheck, UserCheck, UserPlus, X } from 'lucide-react';
import { WanWeiLogo } from './WanWeiLogo';
import { NoticeTaskSummary } from '../types/task';
import { loginWorkspace, registerWorkspace } from '../utils/taskApi';

interface InitiatorAuthGateProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (params: {
    passcode: string;
    displayName: string;
    tasks: NoticeTaskSummary[];
    isNew: boolean;
  }) => void;
}

export const InitiatorAuthGate: React.FC<InitiatorAuthGateProps> = ({
  open,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'choose' | 'new' | 'returning'>('choose');
  const [displayName, setDisplayName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = passcode.trim();
    if (code.length < 6) {
      setError('请设置至少 6 位全局管理口令（如姓名缩写 + 数字）');
      return;
    }
    if (confirmCode && confirmCode.trim() !== code) {
      setError('两次输入的管理口令不一致，请核对');
      return;
    }
    setLoading(true);
    try {
      const res = await registerWorkspace(code, displayName.trim());
      if (!res.ok) {
        setError(res.error);
        if (res.exists) {
          // 提示用户可直接切到老发起人登录
        }
      } else {
        onAuthenticated({
          passcode: code,
          displayName: res.displayName,
          tasks: res.tasks,
          isNew: true,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '网络异常，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = passcode.trim();
    if (code.length < 4) {
      setError('请输入你之前设置的管理口令');
      return;
    }
    setLoading(true);
    try {
      const res = await loginWorkspace(code);
      if (!res.ok) {
        setError(res.error);
      } else {
        onAuthenticated({
          passcode: code,
          displayName: res.displayName,
          tasks: res.tasks,
          isNew: false,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '网络异常，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="apple-backdrop-in fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xl flex items-center justify-center p-4">
      <div className="apple-modal-in relative w-full max-w-md max-h-[90vh] max-h-[90dvh] flex flex-col rounded-[30px] bg-white/95 border border-white/70 shadow-[0_28px_80px_rgba(15,23,42,0.24)] overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          title="关闭窗口"
          aria-label="关闭"
          className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-slate-100/90 hover:bg-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex-1 min-h-0 overflow-y-auto p-7 sm:p-8 space-y-6">
          {/* 顶部品牌区 */}
          <div className="text-center space-y-2.5">
            <div className="inline-flex p-2 rounded-[18px] bg-white shadow-[0_6px_24px_rgba(15,23,42,0.1)] border border-slate-100">
              <WanWeiLogo size={46} className="rounded-[12px]" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-950">
                {mode === 'choose'
                  ? '欢迎进入 · 简明见微工作台'
                  : mode === 'new'
                  ? '设置你的专属全局管理口令'
                  : '输入全局管理口令，总览全部通知'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {mode === 'choose'
                  ? '请先确认你的身份，同一口令可跨设备管理你发过的全部通知'
                  : mode === 'new'
                  ? '设置一次即可通用，以后发新通知免重设口令、换电脑也能一键查汇总'
                  : '输入你之前设置的 6 位以上口令，即可拉取你名下的全部历史通知'}
              </p>
            </div>
          </div>

          {/* 步骤 1：双选身份 */}
          {mode === 'choose' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setMode('new');
                  setError('');
                  setPasscode('');
                  setConfirmCode('');
                }}
                className="apple-tap w-full p-4 rounded-2xl border border-slate-900 bg-slate-900 text-white text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">我是首次使用</div>
                    <div className="text-[11px] text-white/75 mt-0.5">
                      设置专属全局管理口令，开启你的工作台
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0 text-white/70" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('returning');
                  setError('');
                  setPasscode('');
                }}
                className="apple-tap w-full p-4 rounded-2xl border border-slate-200 hover:border-slate-400 bg-white text-slate-900 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">已有管理口令 · 直接登录</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      输入全局口令，总览并管理你发过的全部通知
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0 text-slate-400" />
              </button>

              <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>免注册手机号 · 口令哈希加密 · 跨设备总览全部通知</span>
              </div>
            </div>
          )}

          {/* 步骤 2A：新发起人设口令 */}
          {mode === 'new' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    你的称呼（可选，发通知时自动填入发布人）
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="如：研一班长 / 孙老师"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    设置你的全局管理口令（至少 6 位，请务必牢记） *
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="如：ww202601（建议专属字母+数字组合）"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    再次确认口令 *
                  </label>
                  <input
                    type="password"
                    value={confirmCode}
                    onChange={(e) => setConfirmCode(e.target.value)}
                    placeholder="再输入一遍防止手误"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="apple-tap w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {loading ? '正在创建工作空间...' : '设好口令，进入工作台'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('choose');
                  setError('');
                }}
                className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-900 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> 返回重选身份
              </button>
            </form>
          )}

          {/* 步骤 2B：老发起人登录总览全部通知 */}
          {mode === 'returning' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-2 text-xs">
                <label className="block font-semibold text-slate-700">
                  全局管理口令（6 位及以上）
                </label>
                <input
                  type="password"
                  autoFocus
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="输入你之前设置过的管理口令"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="apple-tap w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {loading ? '正在拉取你的全部通知...' : '登录并总览我的全部通知'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('choose');
                  setError('');
                }}
                className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-900 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> 返回重选身份
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

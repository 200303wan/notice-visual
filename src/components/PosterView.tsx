import React, { useRef, useState } from 'react';
import { domToPng } from 'modern-screenshot';
import {
  Download,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { NoticeData, PosterTheme } from '../types/notice';

interface PosterViewProps {
  notice: NoticeData;
  onThemeChange: (theme: PosterTheme) => void;
  qrCodeDataUrl?: string;
}

const THEME_STYLES: Record<
  PosterTheme,
  {
    name: string;
    dot: string;
    headerBg: string;
    accentText: string;
    pillBg: string;
    pillText: string;
    border: string;
    canvasBg: string;
    cardBg: string;
    textMain: string;
    textMuted: string;
  }
> = {
  crimson: {
    name: '紧急红',
    dot: 'bg-red-600',
    headerBg: 'bg-gradient-to-br from-red-600 via-rose-600 to-red-800',
    accentText: 'text-red-600',
    pillBg: 'bg-rose-50 border border-rose-200',
    pillText: 'text-rose-800',
    border: 'border-rose-100',
    canvasBg: 'bg-slate-50',
    cardBg: 'bg-white',
    textMain: 'text-slate-900',
    textMuted: 'text-slate-500',
  },
  cobalt: {
    name: '学术蓝',
    dot: 'bg-blue-600',
    headerBg: 'bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-900',
    accentText: 'text-blue-600',
    pillBg: 'bg-blue-50 border border-blue-200',
    pillText: 'text-blue-800',
    border: 'border-blue-100',
    canvasBg: 'bg-slate-50',
    cardBg: 'bg-white',
    textMain: 'text-slate-900',
    textMuted: 'text-slate-500',
  },
  emerald: {
    name: '清新绿',
    dot: 'bg-emerald-600',
    headerBg: 'bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800',
    accentText: 'text-emerald-600',
    pillBg: 'bg-emerald-50 border border-emerald-200',
    pillText: 'text-emerald-800',
    border: 'border-emerald-100',
    canvasBg: 'bg-slate-50',
    cardBg: 'bg-white',
    textMain: 'text-slate-900',
    textMuted: 'text-slate-500',
  },
  dark: {
    name: '极客黑',
    dot: 'bg-slate-900',
    headerBg: 'bg-gradient-to-br from-slate-800 via-slate-900 to-black',
    accentText: 'text-amber-400',
    pillBg: 'bg-slate-800 border border-slate-700',
    pillText: 'text-amber-300',
    border: 'border-slate-800',
    canvasBg: 'bg-slate-950',
    cardBg: 'bg-slate-900',
    textMain: 'text-slate-100',
    textMuted: 'text-slate-400',
  },
};

export const PosterView: React.FC<PosterViewProps> = ({ notice, onThemeChange, qrCodeDataUrl }) => {
  const posterRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const style = THEME_STYLES[notice.theme] || THEME_STYLES.crimson;
  const isDark = notice.theme === 'dark';

  const handleDownloadPng = async () => {
    if (!posterRef.current) return;
    setExporting(true);
    try {
      const dataUrl = await domToPng(posterRef.current, {
        scale: 2.5,
        backgroundColor: isDark ? '#020617' : '#f8fafc',
      });
      const link = document.createElement('a');
      link.download = `${notice.title.replace(/[\\/:*?"<>|]/g, '')}_一图看懂.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      alert('导出图片失败：' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* 顶部操作条 */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">海报配色：</span>
          {(Object.keys(THEME_STYLES) as PosterTheme[]).map((key) => (
            <button
              key={key}
              onClick={() => onThemeChange(key)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                notice.theme === key
                  ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${THEME_STYLES[key].dot}`} />
              {THEME_STYLES[key].name}
            </button>
          ))}
        </div>

        <button
          onClick={handleDownloadPng}
          disabled={exporting}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {exporting ? '正在生成高清长图...' : '一键导出高清长图 (PNG)'}
        </button>
      </div>

      {/* 海报预览区 */}
      <div className="flex-1 overflow-y-auto flex justify-center py-2 px-2 bg-slate-100/80 rounded-2xl border border-slate-200/80">
        <div
          ref={posterRef}
          className={`w-full max-w-[460px] h-fit ${style.canvasBg} p-5 rounded-3xl shadow-xl`}
        >
          {/* 1. 头部警报卡片 */}
          <div className={`${style.headerBg} text-white rounded-2xl p-5 shadow-lg relative overflow-hidden`}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-sm text-xs font-bold tracking-wide">
                <Sparkles className="w-3.5 h-3.5" />
                {notice.urgency === 'urgent'
                  ? '重要紧急 · 一图看懂'
                  : notice.urgency === 'important'
                  ? '重要通知 · 重点速览'
                  : '通知速览'}
              </span>
              <span className="text-xs text-white/80 font-medium">{notice.sender}</span>
            </div>

            <h1 className="text-2xl font-black leading-tight tracking-tight">{notice.title}</h1>
            <p className="text-sm text-white/90 mt-1.5">{notice.subtitle}</p>

            {/* 截止时间条 */}
            <div className="mt-4 bg-black/20 border border-white/20 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-yellow-300 shrink-0" />
                <span className="text-xs text-white/85">截止时间</span>
              </div>
              <span className="text-sm font-extrabold text-yellow-300 text-right">
                {notice.deadline}
              </span>
            </div>
          </div>

          {/* 一句话核心摘要 */}
          <div
            className={`mt-3.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2 ${
              isDark
                ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <span>{notice.scopeSummary}</span>
          </div>

          {/* 2. 资格自查门槛 */}
          <div className={`mt-3.5 ${style.cardBg} rounded-2xl p-4 border ${style.border} shadow-sm`}>
            <div className={`text-sm font-extrabold mb-3 flex items-center gap-2 ${style.textMain}`}>
              <span className="w-5 h-5 rounded-md bg-rose-500 text-white text-xs flex items-center justify-center font-black">
                1
              </span>
              谁需要上报？（以下须同时满足）
            </div>
            <div className="space-y-2.5">
              {notice.conditions.map((c, idx) => (
                <div
                  key={c.id}
                  className={`rounded-xl p-2.5 flex items-start gap-2.5 ${
                    isDark ? 'bg-slate-800/80' : 'bg-slate-50'
                  }`}
                >
                  <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${style.accentText}`} />
                  <div>
                    <div className={`text-xs font-bold ${style.textMain}`}>
                      {idx + 1}. {c.question}
                    </div>
                    <div className={`text-[11px] mt-0.5 ${style.textMuted}`}>{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            {notice.allowedCategories.length > 0 && (
              <div className="mt-3 pt-3 border-t border-dashed border-slate-200/70">
                <div className={`text-[11px] font-bold mb-2 ${style.textMuted}`}>
                  📌 限定的 {notice.allowedCategories.length} 类范围：
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {notice.allowedCategories.map((cat, i) => (
                    <span
                      key={i}
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${style.pillBg} ${style.pillText}`}
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. 填表避坑红黑榜 */}
          <div className={`mt-3.5 ${style.cardBg} rounded-2xl p-4 border ${style.border} shadow-sm`}>
            <div className={`text-sm font-extrabold mb-3 flex items-center gap-2 ${style.textMain}`}>
              <span className="w-5 h-5 rounded-md bg-amber-500 text-white text-xs flex items-center justify-center font-black">
                2
              </span>
              填表避坑指南（最容易被打回）
            </div>

            <div className="space-y-2.5">
              {notice.pitfalls.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-xl p-3 border ${
                    isDark ? 'bg-slate-800/70 border-slate-700' : 'bg-rose-50/40 border-rose-100'
                  }`}
                >
                  <div className={`text-xs font-extrabold mb-1.5 flex items-center gap-1.5 ${style.textMain}`}>
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    {p.label}
                  </div>
                  <div className="grid grid-cols-1 gap-1 text-[11px]">
                    <div
                      className={`px-2 py-1 rounded-md font-semibold ${
                        isDark ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      ✅ 正确：{p.correct}
                    </div>
                    <div
                      className={`px-2 py-1 rounded-md ${
                        isDark ? 'bg-red-950/70 text-red-300' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      ❌ 避免：{p.wrong}
                    </div>
                  </div>
                  <div className={`text-[11px] mt-1.5 ${style.textMuted}`}>💡 {p.tip}</div>
                </div>
              ))}
            </div>

            {/* 迷你表格示范 */}
            {notice.tableDemo.enabled && notice.tableDemo.headers.length > 0 && (
              <div className="mt-3 pt-3 border-t border-dashed border-slate-200/70">
                <div className={`text-[11px] font-bold mb-1.5 ${style.textMuted}`}>
                  📋 填写示范参考：
                </div>
                <div className="overflow-hidden rounded-lg border border-slate-200/80 text-[11px]">
                  <div
                    className="grid font-bold bg-slate-100 text-slate-700"
                    style={{
                      gridTemplateColumns: `repeat(${notice.tableDemo.headers.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {notice.tableDemo.headers.map((h, i) => (
                      <div key={i} className="px-1.5 py-1.5 border-r last:border-r-0 border-slate-200 truncate text-center">
                        {h}
                      </div>
                    ))}
                  </div>
                  <div
                    className="grid bg-white text-slate-900"
                    style={{
                      gridTemplateColumns: `repeat(${notice.tableDemo.sampleRow.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {notice.tableDemo.sampleRow.map((cell, i) => (
                      <div
                        key={i}
                        className={`px-1.5 py-1.5 border-r last:border-r-0 border-slate-200 truncate text-center ${
                          i === notice.tableDemo.highlightColIndex
                            ? 'bg-yellow-100 text-red-700 font-extrabold'
                            : ''
                        }`}
                      >
                        {cell}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. 操作步骤与提交方式 */}
          <div className={`mt-3.5 ${style.cardBg} rounded-2xl p-4 border ${style.border} shadow-sm`}>
            <div className={`text-sm font-extrabold mb-3 flex items-center gap-2 ${style.textMain}`}>
              <span className="w-5 h-5 rounded-md bg-emerald-600 text-white text-xs flex items-center justify-center font-black">
                3
              </span>
              怎么操作与提交？
            </div>

            <div className="space-y-2">
              {notice.steps.map((s, i) => (
                <div key={s.id} className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <div>
                    <div className={`text-xs font-bold ${style.textMain}`}>{s.title}</div>
                    <div className={`text-[11px] ${style.textMuted}`}>{s.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            {notice.attachment && (
              <div
                className={`mt-3 px-3 py-2 rounded-xl text-xs flex items-center gap-2 ${
                  isDark ? 'bg-slate-800 text-emerald-300' : 'bg-emerald-50 text-emerald-900'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0 text-emerald-600" />
                <span className="font-semibold truncate">附件：{notice.attachment}</span>
              </div>
            )}

            <div
              className={`mt-2 px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 ${
                isDark ? 'bg-slate-800 text-amber-300' : 'bg-slate-900 text-white'
              }`}
            >
              <Send className="w-4 h-4 shrink-0 text-amber-400" />
              <span>{notice.submitMethod}</span>
            </div>
          </div>

          {/* 底部扫码填报区（发布后自动附带二维码） */}
          {qrCodeDataUrl && (
            <div
              className={`mt-3.5 ${style.cardBg} rounded-2xl p-3.5 border ${style.border} flex items-center justify-between gap-3`}
            >
              <div>
                <div className={`text-xs font-black ${style.textMain}`}>
                  📱 微信长按 / 扫码直达在线填报
                </div>
                <div className={`text-[11px] mt-0.5 ${style.textMuted}`}>
                  无需下载 Excel/Word · 3秒自查 + 直接填报提交
                </div>
              </div>
              <img
                src={qrCodeDataUrl}
                alt="扫码填报二维码"
                className="w-20 h-20 rounded-xl border border-slate-200 bg-white p-1 shrink-0"
              />
            </div>
          )}

          {/* 底部提示 */}
          <div className={`mt-3 text-center text-[11px] font-medium px-2 ${style.textMuted}`}>
            {notice.footerNote}
          </div>
        </div>
      </div>
    </div>
  );
};

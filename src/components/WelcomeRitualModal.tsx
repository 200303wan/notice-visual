import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  FileSpreadsheet,
  Image as ImageIcon,
  ListOrdered,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { WanWeiLogo } from './WanWeiLogo';

interface WelcomeRitualModalProps {
  open: boolean;
  onClose: () => void;
  onTryExample: () => void;
}

const SCENES = [
  {
    icon: FileSpreadsheet,
    title: '发通知 / 填表',
    desc: '直接从微信拖入 PDF、Word、Excel 或截图，本地 OCR 识图并还原下拉选项，原文一字不改。',
  },
  {
    icon: ListOrdered,
    title: '群接龙',
    desc: '同学 5 秒完成 +1 接龙，绝不误删他人、不乱编号，支持一键导出微信接龙文案与 Excel。',
  },
  {
    icon: Vote,
    title: '匿名 / 实名投票',
    desc: '选民签到与选票物理隔离，支持姓名+学号后4位防冒名、防跟风隐藏实时票数。',
  },
  {
    icon: Calendar,
    title: '群约时间',
    desc: '全员多选有空时段，后台自动高亮「最多人同时有空」的黄金时间，告别群里爬楼对时间。',
  },
  {
    icon: ImageIcon,
    title: '收图片与文件',
    desc: '支持证件照、截图、PDF、Word 等多附件收集，自动按「学号_姓名」规范重命名打包 ZIP。',
  },
  {
    icon: Users,
    title: '点名监控与审核',
    desc: '上传点名册实时看谁未交，支持表格点击即改错字、审核通过、退回补填与一键催交。',
  },
];

export const WelcomeRitualModal: React.FC<WelcomeRitualModalProps> = ({
  open,
  onClose,
  onTryExample,
}) => {
  const [slide, setSlide] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (!open) return;
    setSlide(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setSlide((s) => (s < 2 ? ((s + 1) as 0 | 1 | 2) : s));
      if (e.key === 'ArrowLeft') setSlide((s) => (s > 0 ? ((s - 1) as 0 | 1 | 2) : s));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="apple-backdrop-in fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xl flex items-center justify-center p-3 sm:p-4">
      <div className="apple-modal-in relative w-full max-w-2xl max-h-[88vh] max-h-[88dvh] flex flex-col rounded-[28px] sm:rounded-[32px] bg-white/95 border border-white/60 shadow-[0_32px_90px_rgba(15,23,42,0.28)] overflow-hidden">
        {/* 顶部极简栏（固定不滚出视口） */}
        <div className="shrink-0 px-5 sm:px-7 pt-5 pb-2.5 flex items-center justify-between border-b border-slate-100/70">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.16em] text-slate-400 uppercase">
            <span>WW STUDIO</span>
            <span className="w-1 h-1 rounded-full bg-slate-300" />
            <span>欢迎导览 {slide + 1} / 3</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition inline-flex items-center gap-1 cursor-pointer"
          >
            跳过 <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3 幕内容区（手机端可丝滑独立滚动，绝不挤压底部按钮） */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] px-5 sm:px-10 py-5 sm:py-6 flex flex-col justify-start sm:justify-center">
          {slide === 0 && (
            <div key="s0" className="apple-step-enter text-center space-y-6 py-4">
              <div className="relative inline-flex items-center justify-center">
                <div className="absolute -inset-4 rounded-[28px] bg-gradient-to-tr from-slate-900/10 via-amber-400/15 to-slate-900/5 blur-xl" />
                <div className="relative p-2.5 rounded-[22px] bg-white shadow-[0_8px_30px_rgba(15,23,42,0.12)] border border-slate-100">
                  <WanWeiLogo size={64} className="rounded-[15px]" />
                </div>
              </div>

              <div className="space-y-3 max-w-md mx-auto">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold tracking-wide">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  校园通知与任务收集工作台
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 leading-tight">
                  简明见微，让每条通知
                  <br />
                  三秒看懂、一次收齐
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                  告别群里刷屏爬楼、手工催表与格式错乱。
                  <br />
                  免注册、免 API Key，手机与电脑联网即用。
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px] text-slate-500">
                <span className="px-3 py-1 rounded-full bg-slate-50 border border-slate-200/70 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> 同学只读隔离
                </span>
                <span className="px-3 py-1 rounded-full bg-slate-50 border border-slate-200/70 inline-flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5 text-slate-700" /> 微信秒开填报
                </span>
                <span className="px-3 py-1 rounded-full bg-slate-50 border border-slate-200/70 inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-slate-700" /> 100% 保留原文
                </span>
              </div>
            </div>
          )}

          {slide === 1 && (
            <div key="s1" className="apple-step-enter space-y-5">
              <div className="text-center space-y-1">
                <h2 className="text-xl font-bold tracking-tight text-slate-950">
                  六大高频场景，一站全覆盖
                </h2>
                <p className="text-xs text-slate-500">
                  无论是班长、团支书、学生组织还是行政老师，日常收集都能直接上手
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SCENES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/70 flex items-start gap-3"
                    >
                      <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {slide === 2 && (
            <div key="s2" className="apple-step-enter space-y-6">
              <div className="text-center space-y-1">
                <h2 className="text-xl font-bold tracking-tight text-slate-950">
                  只需三步，从发通知到收齐归档
                </h2>
                <p className="text-xs text-slate-500">
                  现在就开始你的第一次发布，也可以直接加载示例体验全流程
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    n: '01',
                    t: '粘贴或拖入材料',
                    d: '粘贴群通知，或直接从微信把 PDF、Word、Excel、截图拖进来。',
                  },
                  {
                    n: '02',
                    t: '核对与手机预览',
                    d: '核对原文依据与填报项，发布前可先用手机视角亲自试填检查。',
                  },
                  {
                    n: '03',
                    t: '发群链接自动汇总',
                    d: '一键复制群发话术与二维码，后台实时查未交、改错字、导出全包。',
                  },
                ].map((st) => (
                  <div
                    key={st.n}
                    className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-2"
                  >
                    <div className="text-[11px] font-mono font-bold text-slate-400">{st.n}</div>
                    <div className="text-xs font-bold text-slate-900">{st.t}</div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">{st.d}</p>
                  </div>
                ))}
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-900 text-white/90 text-xs flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-white">想先看实际效果？</div>
                  <div className="text-[11px] text-white/70 mt-0.5">
                    一键填入标准示例通知，立刻体验智能识别与手机预览
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onTryExample();
                    onClose();
                  }}
                  className="apple-tap px-3.5 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold cursor-pointer shrink-0"
                >
                  载入示例体验 →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 底部指示点与主控按钮（始终固定在弹窗底部） */}
        <div className="shrink-0 px-5 sm:px-10 py-4 sm:py-5 bg-slate-50/90 border-t border-slate-100 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            {([0, 1, 2] as const).map((idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSlide(idx)}
                aria-label={`第 ${idx + 1} 页`}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  slide === idx ? 'w-7 bg-slate-900' : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {slide > 0 && (
              <button
                type="button"
                onClick={() => setSlide((s) => (s - 1) as 0 | 1 | 2)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
              >
                上一步
              </button>
            )}
            {slide < 2 ? (
              <button
                type="button"
                onClick={() => setSlide((s) => (s + 1) as 0 | 1 | 2)}
                className="apple-tap px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                继续了解 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="apple-tap px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                开始使用 · 简明见微 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

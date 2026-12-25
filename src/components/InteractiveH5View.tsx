import React, { useState } from 'react';
import { Download, CheckCircle2, XCircle, Copy, Check, Smartphone } from 'lucide-react';
import { NoticeData } from '../types/notice';
import { buildStandaloneH5 } from '../utils/h5Exporter';

interface InteractiveH5ViewProps {
  notice: NoticeData;
}

export const InteractiveH5View: React.FC<InteractiveH5ViewProps> = ({ notice }) => {
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [rawNames, setRawNames] = useState('张三、李四 王五；赵六');
  const [copied, setCopied] = useState(false);

  const formattedNames = rawNames
    .trim()
    .split(/[\s,，、；;/|]+/)
    .filter(Boolean)
    .join(';');

  const conditionValues = notice.conditions.map((c) => answers[c.id]);
  const hasFailed = conditionValues.some((v) => v === false);
  const allPassed =
    conditionValues.length > 0 && conditionValues.every((v) => v === true);

  const handleExportHtml = () => {
    const html = buildStandaloneH5(notice);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${notice.title.replace(/[\\/:*?"<>|]/g, '')}_交互式自查指南.html`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(formattedNames);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col h-full">
      {/* 顶部工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Smartphone className="w-4 h-4 text-blue-600" />
          <span>同学在手机/电脑点开即可「3 秒自查 + 一键格式化防错」，可直接试玩：</span>
        </div>
        <button
          onClick={handleExportHtml}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
        >
          <Download className="w-4 h-4" />
          导出独立 H5 网页 (.html)
        </button>
      </div>

      {/* 手机模拟框 */}
      <div className="flex-1 overflow-y-auto flex justify-center py-2 px-2 bg-slate-100/80 rounded-2xl border border-slate-200/80">
        <div className="w-full max-w-[420px] h-fit bg-slate-50 rounded-[32px] border-[6px] border-slate-800 shadow-2xl overflow-hidden">
          {/* 模拟顶部刘海 */}
          <div className="bg-slate-800 text-white text-[11px] py-1.5 px-5 flex justify-between items-center">
            <span>微信 · 通知秒懂指南</span>
            <span className="opacity-75">交互式 H5</span>
          </div>

          <div className="p-4 space-y-3.5">
            {/* Hero */}
            <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-2xl p-4 shadow">
              <div className="text-[11px] font-bold bg-white/20 inline-block px-2.5 py-0.5 rounded-full mb-2">
                ⏰ 截止：{notice.deadline}
              </div>
              <h2 className="text-lg font-black leading-snug">{notice.title}</h2>
              <p className="text-xs text-white/85 mt-1">{notice.subtitle}</p>
            </div>

            {/* 3 秒自查 */}
            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
              <div className="text-sm font-extrabold text-slate-900 mb-2.5">
                🧭 3 秒自查：这通知跟我有关吗？
              </div>
              <div className="space-y-2.5">
                {notice.conditions.map((c, idx) => {
                  const val = answers[c.id];
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl p-2.5 bg-slate-50 border border-slate-200/80"
                    >
                      <div className="text-xs font-bold text-slate-800">
                        {idx + 1}. {c.question}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 mb-2">{c.detail}</div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setAnswers((prev) => ({ ...prev, [c.id]: true }))}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1 transition cursor-pointer ${
                            val === true
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-emerald-50'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> 符合
                        </button>
                        <button
                          onClick={() => setAnswers((prev) => ({ ...prev, [c.id]: false }))}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1 transition cursor-pointer ${
                            val === false
                              ? 'bg-rose-600 border-rose-600 text-white'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-rose-50'
                          }`}
                        >
                          <XCircle className="w-3.5 h-3.5" /> 不符合
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 实时结论 */}
              {hasFailed && (
                <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                  🛑 结论：你【不需要上报】！存在不符合项，请勿上报，直接关闭即可。
                </div>
              )}
              {allPassed && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                  🎉 结论：你【需要上报】！请按下方清单操作，务必在 {notice.deadline} 提交。
                </div>
              )}
            </div>

            {/* 交互式勾选步骤 */}
            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
              <div className="text-sm font-extrabold text-slate-900 mb-2">
                ✅ 操作清单（点一项勾一项）
              </div>
              <div className="divide-y divide-slate-100">
                {notice.steps.map((s, idx) => {
                  const done = !!checkedSteps[s.id];
                  return (
                    <div
                      key={s.id}
                      onClick={() =>
                        setCheckedSteps((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                      }
                      className="py-2 flex items-start gap-2.5 cursor-pointer select-none"
                    >
                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 transition ${
                          done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 text-slate-500'
                        }`}
                      >
                        {done ? '✓' : idx + 1}
                      </div>
                      <div>
                        <div
                          className={`text-xs font-bold ${
                            done ? 'line-through text-slate-400' : 'text-slate-800'
                          }`}
                        >
                          {s.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{s.detail}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 英文分号防错格式化器 */}
            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
              <div className="text-sm font-extrabold text-slate-900 mb-1">
                🛠️ 填表防错：多人姓名/学号一键格式化
              </div>
              <p className="text-[11px] text-slate-500 mb-2">
                随便输入顿号、空格或中文分号，自动转成合规的【英文分号 ;】：
              </p>
              <input
                type="text"
                value={rawNames}
                onChange={(e) => setRawNames(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 mb-2"
                placeholder="输入多人姓名或学号..."
              />
              <div className="bg-slate-900 text-emerald-400 font-mono text-xs px-3 py-2.5 rounded-xl flex items-center justify-between gap-2">
                <span className="truncate">{formattedNames || '等待输入...'}</span>
                <button
                  onClick={handleCopy}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? '已复制' : '复制'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

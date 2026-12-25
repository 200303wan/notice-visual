import React, { useState } from 'react';
import {
  Wand2,
  Sparkles,
  Settings,
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  FileText,
  Loader2,
} from 'lucide-react';
import { LLMConfig, NoticeData, UrgencyLevel } from '../types/notice';
import { PRESET_NOTICES } from '../data/presets';
import { parseNoticeLocally } from '../utils/localParser';
import { parseNoticeWithLLM } from '../utils/llmParser';

interface NoticeEditorProps {
  notice: NoticeData;
  onChange: (next: NoticeData) => void;
}

const LLM_STORAGE_KEY = 'notice_visual_llm_config';

function loadLLMConfig(): LLMConfig {
  try {
    const raw = localStorage.getItem(LLM_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
  };
}

export const NoticeEditor: React.FC<NoticeEditorProps> = ({ notice, onChange }) => {
  const [rawText, setRawText] = useState(notice.rawText);
  const [llmConfig, setLlmConfig] = useState<LLMConfig>(loadLLMConfig);
  const [showApiPanel, setShowApiPanel] = useState(false);
  const [parsingAI, setParsingAI] = useState(false);
  const [parseFeedback, setParseFeedback] = useState<string>('');
  const [openSection, setOpenSection] = useState<'basic' | 'conditions' | 'pitfalls' | 'steps'>(
    'basic'
  );

  const saveLLMConfig = (next: LLMConfig) => {
    setLlmConfig(next);
    try {
      localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleLoadPreset = (preset: NoticeData) => {
    setRawText(preset.rawText);
    onChange(preset);
    setParseFeedback(`已载入示范模板「${preset.title}」`);
  };

  const handleLocalParse = () => {
    if (!rawText.trim()) return;
    const parsed = parseNoticeLocally(rawText);
    onChange({ ...parsed, theme: notice.theme });
    setParseFeedback('✅ 已通过本地规则引擎提取重点（无需 API Key），可在下方微调。');
  };

  const handleAIParse = async () => {
    if (!rawText.trim()) return;
    if (!llmConfig.apiKey.trim()) {
      setShowApiPanel(true);
      setParseFeedback('⚠️ 尚未填写 API Key，请先配置，或直接点击「本地规则解析（免 Key）」。');
      return;
    }
    setParsingAI(true);
    setParseFeedback('🤖 正在调用大模型提炼通知重点与避坑清单...');
    try {
      const parsed = await parseNoticeWithLLM(rawText, llmConfig);
      onChange({ ...parsed, theme: notice.theme });
      setParseFeedback('✨ AI 深度解析完成！右侧海报、H5 与短视频已同步更新。');
    } catch (err) {
      setParseFeedback(
        '❌ AI 解析失败：' + (err instanceof Error ? err.message : String(err))
      );
    } finally {
      setParsingAI(false);
    }
  };

  const updateField = <K extends keyof NoticeData>(key: K, val: NoticeData[K]) => {
    onChange({ ...notice, [key]: val });
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto pr-1 space-y-4">
      {/* 1. 原始通知粘贴区 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <FileText className="w-4 h-4 text-blue-600" />
            <span>第一步：粘贴长通知正文</span>
          </div>
          <div className="flex items-center gap-1.5">
            {PRESET_NOTICES.map((p, idx) => (
              <button
                key={p.id}
                onClick={() => handleLoadPreset(p)}
                className="text-[11px] px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition cursor-pointer"
              >
                示范{idx + 1}：{idx === 0 ? '艺术展演(截图)' : '奖学金'}
              </button>
            ))}
          </div>
        </div>

        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={6}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
          placeholder="把微信群里的长通知粘贴到这里..."
        />

        {/* 解析按钮组 */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={handleLocalParse}
            className="flex-1 min-w-[150px] flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            本地规则解析（免 Key）
          </button>

          <button
            onClick={handleAIParse}
            disabled={parsingAI}
            className="flex-1 min-w-[150px] flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60 cursor-pointer"
          >
            {parsingAI ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {parsingAI ? 'AI 解析中...' : 'AI 深度解析（可选 Key）'}
          </button>

          <button
            onClick={() => setShowApiPanel((v) => !v)}
            title="配置大模型 API Key"
            className={`p-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
              showApiPanel
                ? 'bg-blue-50 border-blue-300 text-blue-700'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {parseFeedback && (
          <div className="mt-2.5 text-[11px] font-medium text-slate-600 bg-slate-100 rounded-lg px-2.5 py-1.5">
            {parseFeedback}
          </div>
        )}

        {/* 可折叠 API Key 配置 */}
        {showApiPanel && (
          <div className="mt-3 p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-blue-900">
                大模型 API 配置（仅保存在你本地浏览器，不填也能正常用）
              </span>
              <div className="flex gap-1">
                <button
                  onClick={() =>
                    saveLLMConfig({
                      ...llmConfig,
                      baseUrl: 'https://api.deepseek.com/v1',
                      model: 'deepseek-chat',
                    })
                  }
                  className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-blue-200 text-blue-700 cursor-pointer"
                >
                  DeepSeek
                </button>
                <button
                  onClick={() =>
                    saveLLMConfig({
                      ...llmConfig,
                      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
                      model: 'qwen-plus',
                    })
                  }
                  className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-blue-200 text-blue-700 cursor-pointer"
                >
                  通义千问
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={llmConfig.baseUrl}
                onChange={(e) => saveLLMConfig({ ...llmConfig, baseUrl: e.target.value })}
                placeholder="API Base URL"
                className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-xs"
              />
              <input
                type="text"
                value={llmConfig.model}
                onChange={(e) => saveLLMConfig({ ...llmConfig, model: e.target.value })}
                placeholder="模型名，如 deepseek-chat"
                className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-xs"
              />
            </div>
            <input
              type="password"
              value={llmConfig.apiKey}
              onChange={(e) => saveLLMConfig({ ...llmConfig, apiKey: e.target.value })}
              placeholder="粘贴你的 API Key（sk-...）"
              className="w-full px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-xs"
            />
          </div>
        )}
      </div>

      {/* 2. 结构化手动微调区（实时联动右侧海报/H5/视频） */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
        <div className="text-sm font-extrabold text-slate-900 mb-1">
          第二步：可视化要素微调（改完右侧实时同步）
        </div>

        {/* 折叠块 1：基本信息 */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <button
            onClick={() => setOpenSection('basic')}
            className="w-full px-3 py-2.5 bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-800 cursor-pointer"
          >
            <span>📌 标题、截止时间与提交方式</span>
            {openSection === 'basic' ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>
          {openSection === 'basic' && (
            <div className="p-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">主标题</label>
                  <input
                    value={notice.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">紧急程度</label>
                  <select
                    value={notice.urgency}
                    onChange={(e) => updateField('urgency', e.target.value as UrgencyLevel)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="urgent">🔥 紧急通知</option>
                    <option value="important">📌 重要通知</option>
                    <option value="normal">📄 普通通知</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">副标题</label>
                <input
                  value={notice.subtitle}
                  onChange={(e) => updateField('subtitle', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">⏰ 截止时间</label>
                  <input
                    value={notice.deadline}
                    onChange={(e) => updateField('deadline', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold text-rose-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">发件人/联系人</label>
                  <input
                    value={notice.sender}
                    onChange={(e) => updateField('sender', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">📮 提交方式</label>
                <input
                  value={notice.submitMethod}
                  onChange={(e) => updateField('submitMethod', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">📎 群内附件名</label>
                <input
                  value={notice.attachment}
                  onChange={(e) => updateField('attachment', e.target.value)}
                  placeholder="没有附件可留空"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  🏷️ 限定类别（用顿号或逗号隔开，没有可留空）
                </label>
                <input
                  value={notice.allowedCategories.join('、')}
                  onChange={(e) =>
                    updateField(
                      'allowedCategories',
                      e.target.value
                        .split(/[、,，]/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
            </div>
          )}
        </div>

        {/* 折叠块 2：资格自查条件 */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <button
            onClick={() => setOpenSection('conditions')}
            className="w-full px-3 py-2.5 bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-800 cursor-pointer"
          >
            <span>🧭 3秒自查条件 ({notice.conditions.length} 条)</span>
            {openSection === 'conditions' ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>
          {openSection === 'conditions' && (
            <div className="p-3 space-y-2.5 text-xs">
              {notice.conditions.map((c, idx) => (
                <div key={c.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-600">条件 {idx + 1}</span>
                    <button
                      onClick={() =>
                        updateField(
                          'conditions',
                          notice.conditions.filter((item) => item.id !== c.id)
                        )
                      }
                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    value={c.question}
                    onChange={(e) =>
                      updateField(
                        'conditions',
                        notice.conditions.map((item) =>
                          item.id === c.id ? { ...item, question: e.target.value } : item
                        )
                      )
                    }
                    placeholder="自查问句..."
                    className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-semibold"
                  />
                  <input
                    value={c.detail}
                    onChange={(e) =>
                      updateField(
                        'conditions',
                        notice.conditions.map((item) =>
                          item.id === c.id ? { ...item, detail: e.target.value } : item
                        )
                      )
                    }
                    placeholder="补充说明..."
                    className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-slate-600"
                  />
                </div>
              ))}
              <button
                onClick={() =>
                  updateField('conditions', [
                    ...notice.conditions,
                    {
                      id: `c-${Date.now()}`,
                      question: '新增自查条件？',
                      detail: '填写补充说明',
                      required: true,
                    },
                  ])
                }
                className="w-full py-1.5 rounded-lg border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1 font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 添加一条自查条件
              </button>
            </div>
          )}
        </div>

        {/* 折叠块 3：填表避坑红黑榜 */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <button
            onClick={() => setOpenSection('pitfalls')}
            className="w-full px-3 py-2.5 bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-800 cursor-pointer"
          >
            <span>⚠️ 填表避坑点 ({notice.pitfalls.length} 条)</span>
            {openSection === 'pitfalls' ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>
          {openSection === 'pitfalls' && (
            <div className="p-3 space-y-2.5 text-xs">
              {notice.pitfalls.map((p, idx) => (
                <div key={p.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600">避坑 {idx + 1}</span>
                    <button
                      onClick={() =>
                        updateField(
                          'pitfalls',
                          notice.pitfalls.filter((item) => item.id !== p.id)
                        )
                      }
                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    value={p.label}
                    onChange={(e) =>
                      updateField(
                        'pitfalls',
                        notice.pitfalls.map((item) =>
                          item.id === p.id ? { ...item, label: e.target.value } : item
                        )
                      )
                    }
                    placeholder="易错项名称"
                    className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-semibold"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      value={p.correct}
                      onChange={(e) =>
                        updateField(
                          'pitfalls',
                          notice.pitfalls.map((item) =>
                            item.id === p.id ? { ...item, correct: e.target.value } : item
                          )
                        )
                      }
                      placeholder="✅ 正确写法"
                      className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50/40"
                    />
                    <input
                      value={p.wrong}
                      onChange={(e) =>
                        updateField(
                          'pitfalls',
                          notice.pitfalls.map((item) =>
                            item.id === p.id ? { ...item, wrong: e.target.value } : item
                          )
                        )
                      }
                      placeholder="❌ 错误写法"
                      className="px-2 py-1 rounded border border-rose-200 bg-rose-50/40"
                    />
                  </div>
                  <input
                    value={p.tip}
                    onChange={(e) =>
                      updateField(
                        'pitfalls',
                        notice.pitfalls.map((item) =>
                          item.id === p.id ? { ...item, tip: e.target.value } : item
                        )
                      )
                    }
                    placeholder="💡 一句话提醒"
                    className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-slate-600"
                  />
                </div>
              ))}
              <button
                onClick={() =>
                  updateField('pitfalls', [
                    ...notice.pitfalls,
                    {
                      id: `p-${Date.now()}`,
                      label: '格式易错项',
                      correct: '正确示范',
                      wrong: '常见错误',
                      tip: '填写提醒说明',
                    },
                  ])
                }
                className="w-full py-1.5 rounded-lg border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1 font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 添加一条避坑提醒
              </button>
            </div>
          )}
        </div>

        {/* 折叠块 4：操作步骤 */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <button
            onClick={() => setOpenSection('steps')}
            className="w-full px-3 py-2.5 bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-800 cursor-pointer"
          >
            <span>✅ 操作步骤 ({notice.steps.length} 步)</span>
            {openSection === 'steps' ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>
          {openSection === 'steps' && (
            <div className="p-3 space-y-2.5 text-xs">
              {notice.steps.map((s, idx) => (
                <div key={s.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600">步骤 {idx + 1}</span>
                    <button
                      onClick={() =>
                        updateField(
                          'steps',
                          notice.steps.filter((item) => item.id !== s.id)
                        )
                      }
                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    value={s.title}
                    onChange={(e) =>
                      updateField(
                        'steps',
                        notice.steps.map((item) =>
                          item.id === s.id ? { ...item, title: e.target.value } : item
                        )
                      )
                    }
                    className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-semibold"
                  />
                  <input
                    value={s.detail}
                    onChange={(e) =>
                      updateField(
                        'steps',
                        notice.steps.map((item) =>
                          item.id === s.id ? { ...item, detail: e.target.value } : item
                        )
                      )
                    }
                    className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-slate-600"
                  />
                </div>
              ))}
              <button
                onClick={() =>
                  updateField('steps', [
                    ...notice.steps,
                    { id: `s-${Date.now()}`, title: '新增操作步骤', detail: '填写具体操作说明' },
                  ])
                }
                className="w-full py-1.5 rounded-lg border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1 font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 添加一步操作
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

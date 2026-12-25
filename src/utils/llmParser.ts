import { LLMConfig, NoticeData } from '../types/notice';
import { parseNoticeLocally } from './localParser';

const SYSTEM_PROMPT = `你是一个专门帮高校老师和学生“把冗长通知变成一眼看懂的可视化操作指南”的专家。
请分析用户提供的原始通知文本，严格输出一个合法的 JSON 对象（不要包含任何 markdown 代码块标记以外的废话），字段结构如下：
{
  "title": "不超过16字的醒目主标题",
  "subtitle": "不超过24字的副标题，概括发布方与核心事项",
  "urgency": "urgent | important | normal",
  "deadline": "精确截止时间，如 12月24日（明天）下午 2:00 前",
  "sender": "发件人/联系人",
  "submitMethod": "一句话说清楚交到哪里、怎么交",
  "attachment": "附件文件名（没有则填空字符串）",
  "scopeSummary": "一句话核心提醒（谁需要报、谁不用报）",
  "conditions": [
    { "id": "c1", "question": "用二选一问句帮同学自查，如：是教育部主办的吗？", "detail": "简短补充说明", "required": true }
  ],
  "allowedCategories": ["如果有限定类别则逐条列出，否则为空数组"],
  "steps": [
    { "id": "s1", "title": "动作短标题（6-12字）", "detail": "具体怎么做" }
  ],
  "pitfalls": [
    { "id": "p1", "label": "易错点名称", "correct": "正确示范", "wrong": "错误示范", "tip": "一句避坑提醒" }
  ],
  "tableDemo": {
    "enabled": true,
    "headers": ["列1", "列2", "列3", "列4"],
    "sampleRow": ["示范1", "示范2", "示范3", "示范4"],
    "highlightColIndex": 2
  },
  "footerNote": "底部一句暖心或严肃提醒"
}
要求：
1. 语言大白话、极度精炼，去掉官话套话。
2. 重点标出格式陷阱（如英文分号、文件命名、填“无”、时间范围等）。
3. 必须返回合法 JSON。`;

export async function parseNoticeWithLLM(
  rawText: string,
  config: LLMConfig
): Promise<NoticeData> {
  if (!config.apiKey.trim()) {
    throw new Error('请先填写大模型 API Key，或直接使用「本地规则一键解析」');
  }

  const endpoint = config.baseUrl.replace(/\/+$/, '') + '/chat/completions';

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: config.model.trim() || 'deepseek-chat',
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `请解析以下通知：\n\n${rawText}` },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`大模型接口返回错误 (${res.status}): ${errText.slice(0, 160)}`);
  }

  const json = await res.json();
  const content: string = json?.choices?.[0]?.message?.content || '';
  const cleaned = content
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  const fallback = parseNoticeLocally(rawText);

  return {
    ...fallback,
    ...parsed,
    id: `notice-ai-${Date.now()}`,
    rawText,
    theme: parsed.urgency === 'urgent' ? 'crimson' : 'cobalt',
    conditions: Array.isArray(parsed.conditions) && parsed.conditions.length > 0 ? parsed.conditions : fallback.conditions,
    steps: Array.isArray(parsed.steps) && parsed.steps.length > 0 ? parsed.steps : fallback.steps,
    pitfalls: Array.isArray(parsed.pitfalls) && parsed.pitfalls.length > 0 ? parsed.pitfalls : fallback.pitfalls,
    allowedCategories: Array.isArray(parsed.allowedCategories) ? parsed.allowedCategories : fallback.allowedCategories,
    tableDemo: parsed.tableDemo && typeof parsed.tableDemo === 'object' ? parsed.tableDemo : fallback.tableDemo,
  };
}

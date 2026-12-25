import type { FormField } from '../types/form';
import type { NoticeData } from '../types/notice';
import type { CollectionMode } from '../types/task';
import { extractFieldsFromNoticeText } from './localParser.ts';

export const isOrdinaryForm = (mode: CollectionMode) =>
  mode === 'info' || mode === 'excel' || mode === 'word';
export const isSpecialMode = (mode: CollectionMode) =>
  mode === 'vote' || mode === 'chain' || mode === 'schedule';

export function fieldsForText(notice: NoticeData): FormField[] {
  return extractFieldsFromNoticeText(notice.rawText, notice.allowedCategories);
}

// datetime-local values represent Beijing time, independent of the device timezone.
export function deadlineMs(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + ':00+08:00');
  if (!Number.isFinite(ms)) return NaN;
  const roundtrip = new Date(ms + 8 * 3600000).toISOString().slice(0,16);
  return roundtrip === value ? ms : NaN;
}

export function deadlineLabel(value: string): string {
  return value.replace('T', ' ') + '（北京时间）';
}

// Only propose an exact time when month, day and clock are explicit; a year
// shared by the source is a suggestion, never an implicit server-side deadline.
export function suggestDeadline(raw: string, parsed: string): string {
  const direct = parsed.match(/(?:(\d{4})年)?\s*(\d{1,2})月(\d{1,2})日(?:[（(][^）)]*[）)])?\s*(上午|下午|中午|晚上|晚)?\s*(\d{1,2})\s*[:：点时]\s*(\d{1,2})?/);
  if (!direct) return '';
  const years = [...new Set(raw.match(/\b20\d{2}(?=年)/g) || [])];
  const year = direct[1] || (years.length === 1 ? years[0] : '');
  if (!year) return '';
  let h = +direct[5];
  if (h > 23 || (direct[4] && (h < 1 || h > 12))) return '';
  if (direct[4] && /下午|晚上|晚/.test(direct[4]) && h < 12) h += 12;
  if (direct[4] === '上午' && h === 12) h = 0;
  if (direct[4] === '中午' && h < 11) h += 12;
  const pad = (n: string | number) => String(n).padStart(2,'0');
  const result = `${year}-${pad(direct[2])}-${pad(direct[3])}T${pad(h)}:${pad(direct[6] || 0)}`;
  return Number.isFinite(deadlineMs(result)) ? result : '';
}

export function normalizeName(value: string): string {
  return value.trim().normalize('NFKC').toLocaleLowerCase('zh-CN');
}
export function rosterProgress(roster: string[], submitted: string[]) {
  const values = new Set(submitted.flatMap(x => x.split(/[;；、，,\n]+/)).map(normalizeName).filter(Boolean));
  const names = [...new Set(roster.map(s => s.trim().split(/\s+/)[0]).filter(Boolean))];
  return {
    submitted: names.filter(x => values.has(normalizeName(x))),
    missing: names.filter(x => !values.has(normalizeName(x))),
  };
}

export function validateFieldSetup(fields: FormField[]): string | null {
  const labels = new Set<string>();
  const ids = new Set<string>();
  for (const field of fields) {
    const label = field.label.trim();
    if (!label) return '存在未命名字段，请补充字段名称。';
    if (labels.has(label) || ids.has(field.id)) return `字段「${label}」重复，请修改名称。`;
    labels.add(label); ids.add(field.id);
    if (field.type === 'select' || field.type === 'multi_select') {
      const options = (field.options || []).map(s => s.trim()).filter(Boolean);
      if (new Set(options).size < 2 || new Set(options).size !== options.length) return `「${label}」请设置至少两个不重复选项。`;
    }
    if (field.showWhen) {
      const parent = fields.find(f => f.id === field.showWhen?.fieldId);
      if (!parent || parent.id === field.id || parent.type !== 'select' || !parent.options?.includes(field.showWhen.equals)) {
        return `「${label}」的显示条件已失效，请重新配置。`;
      }
      const visited = new Set([field.id]);
      let cursor: FormField | undefined = parent;
      while (cursor) {
        if (visited.has(cursor.id)) return `「${label}」存在循环显示条件。`;
        visited.add(cursor.id);
        cursor = cursor.showWhen ? fields.find(f => f.id === cursor?.showWhen?.fieldId) : undefined;
      }
    }
  }
  return null;
}

export function isVisible(field: FormField, fields: FormField[], values: Record<string,string>, seen = new Set<string>()): boolean {
  if (!field.showWhen) return true;
  if (seen.has(field.id)) return false;
  const parent = fields.find(f => f.id === field.showWhen?.fieldId);
  if (!parent || values[parent.id] !== field.showWhen.equals) return false;
  seen.add(field.id);
  return isVisible(parent, fields, values, seen);
}

export function fieldError(field: FormField, value: string, count: number): string | null {
  const label = field.label;
  if (['image','file','signature'].includes(field.type)) return field.required && !count ? `请完成必填项：${label}` : null;
  const text = value.trim();
  if (!text) return field.required ? `请填写必填项：${label}` : null;
  if (field.type === 'phone' && !/^1\d{10}$/.test(text)) return `${label}需为11位手机号。`;
  if (field.type === 'number' && !Number.isFinite(Number(text))) return `${label}需填写有效数字。`;
  if (field.type === 'select' && !field.options?.includes(text)) return `${label}的选项无效。`;
  if (field.type === 'multi_select' && text.split(';').some(s => !field.options?.includes(s))) return `${label}含无效选项。`;
  return null;
}

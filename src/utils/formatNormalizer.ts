import { FormField, FormatNormalizeRule } from '../types/form';

/**
 * 根据字段显式配置的 formatRule，或发起人填写的自然语言格式要求（helperText），
 * 推断最终生效的自动规范规则。
 */
export function resolveEffectiveFormatRule(field: FormField): FormatNormalizeRule {
  if (field.formatRule && field.formatRule !== 'none') return field.formatRule;
  if (field.type === 'semicolon_list') return 'semicolon';
  if (field.type === 'phone') return 'digits_only';

  const hint = `${field.helperText || ''} ${field.placeholder || ''}`;
  if (/英文分号|半角分号|分号\s*[;；]/.test(hint)) return 'semicolon';
  if (/顿号|用[“"「]?、[”"」]?隔开/.test(hint)) return 'comma_cn';
  if (/YYYY-MM-DD|年-月-日|横杠日期/i.test(hint)) return 'date_ymd';
  if (/纯数字|4位数字|四位数字|仅填数字|直接填.*202\d/.test(hint)) return 'digits_only';
  if (/大写/.test(hint)) return 'uppercase';
  if (field.helperText?.trim()) return 'trim_spaces';
  return 'none';
}

/**
 * 是否在同学端输入框旁展示「一键规范格式」按钮
 */
export function shouldShowNormalizeButton(field: FormField): boolean {
  if (
    field.type === 'image' ||
    field.type === 'file' ||
    field.type === 'signature' ||
    field.type === 'select' ||
    field.type === 'checkbox' ||
    field.type === 'date'
  ) {
    return false;
  }
  return resolveEffectiveFormatRule(field) !== 'none';
}

/**
 * 按照发起人设置的格式条件，一键自动规整同学输入的内容
 */
export function normalizeFieldValue(raw: string, field: FormField): string {
  const input = String(raw || '').trim();
  if (!input) {
    // 若提示里明确写了“不区分可填无”，且为空时点击规范，可帮填默认值或“无”
    if (field.defaultValue) return field.defaultValue;
    return '';
  }

  const rule = resolveEffectiveFormatRule(field);
  switch (rule) {
    case 'semicolon':
      return input
        .replace(/[；，,、/|]+/g, ';')
        .replace(/\s+/g, ';')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(';');

    case 'comma_cn':
      return input
        .replace(/[;；，,/|]+/g, '、')
        .replace(/\s+/g, '、')
        .split('、')
        .map((s) => s.trim())
        .filter(Boolean)
        .join('、');

    case 'digits_only': {
      // 全角数字转半角后仅保留数字
      const half = input.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
      const digits = half.replace(/\D+/g, '');
      return digits || half.trim();
    }

    case 'date_ymd': {
      const m = input.match(/(\d{4})\s*[年./\-]\s*(\d{1,2})\s*[月./\-]\s*(\d{1,2})/);
      if (m) {
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      }
      return input.replace(/\s+/g, '');
    }

    case 'uppercase':
      return input.replace(/\s+/g, '').toUpperCase();

    case 'trim_spaces':
    default:
      return input.replace(/[ \t]{2,}/g, ' ').trim();
  }
}

export const FORMAT_RULE_LABELS: Record<FormatNormalizeRule, string> = {
  none: '仅提示（不自动转换）',
  semicolon: '多人英文分号 ; 隔开',
  comma_cn: '多项顿号 、 隔开',
  digits_only: '仅保留纯数字（如年份/手机号）',
  date_ymd: '规范日期 YYYY-MM-DD',
  uppercase: '英文/编号转大写',
  trim_spaces: '自动去除多余空格',
};

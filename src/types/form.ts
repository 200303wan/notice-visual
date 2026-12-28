export type FormFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'checkbox'
  | 'semicolon_list'
  | 'phone'
  | 'date'
  | 'image'
  | 'file'
  | 'signature';

export type FieldSourceKind = 'explicit' | 'inferred' | 'template' | 'manual';

export type FormatNormalizeRule =
  | 'none'
  | 'semicolon'
  | 'comma_cn'
  | 'digits_only'
  | 'date_ymd'
  | 'uppercase'
  | 'trim_spaces';

export interface FieldCondition {
  /** 依赖的另一个字段 id */
  fieldId: string;
  /** 当依赖字段等于该值时才显示本字段 */
  equals: string;
}

export interface FormField {
  id: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  placeholder?: string;
  defaultValue?: string;
  options?: string[];
  /** 发起人可编辑的「填写格式要求/条件提示」（展示在同学输入框正下方） */
  helperText?: string;
  /** 一键规范格式规则（自动按发起人要求规整同学所填内容） */
  formatRule?: FormatNormalizeRule;
  /** 字段来源标注：原文明确要求 / 系统推测项 / 表格模板列 / 手动添加 */
  source?: FieldSourceKind;
  /** 原文依据或来源说明 */
  sourceEvidence?: string;
  /** 字数/长度上限（文本类字段） */
  maxLength?: number;
  /** 自定义正则格式校验（可选） */
  pattern?: string;
  /** 条件显隐逻辑（借鉴 OpnForm） */
  showWhen?: FieldCondition;
}

export interface UploadedImageItem {
  name: string;
  dataUrl: string;
}

export interface FormSubmission {
  id: string;
  noticeId: string;
  submittedAt: string;
  values: Record<string, string>;
  /** 存放图片、签名或通用附件（PDF/Word/ZIP）的 DataURL */
  images: Record<string, UploadedImageItem[]>;
  /** 发起人审核状态 */
  reviewStatus?: 'pending' | 'approved' | 'rejected';
  /** 退回补填原因备注 */
  reviewNote?: string;
}

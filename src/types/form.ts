export type FormFieldType =
  | 'text'
  | 'select'
  | 'multi_select'
  | 'number'
  | 'textarea'
  | 'semicolon_list'
  | 'phone'
  | 'date'
  | 'image'
  | 'file'
  | 'signature';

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
  helperText?: string;
  /** 仅在编辑页展示，区分原文与自动推测。 */
  source?: 'explicit' | 'suggested';
  evidence?: string;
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
  reviewStatus?: 'pending' | 'approved' | 'returned';
  reviewNote?: string;
  /** 存放图片、签名或通用附件（PDF/Word/ZIP）的 DataURL */
  images: Record<string, UploadedImageItem[]>;
}

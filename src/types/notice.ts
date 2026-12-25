export type UrgencyLevel = 'urgent' | 'important' | 'normal';

export type PosterTheme = 'crimson' | 'cobalt' | 'emerald' | 'dark';

export interface EligibilityCondition {
  id: string;
  question: string;
  detail: string;
  required: boolean;
}

export interface ActionStep {
  id: string;
  title: string;
  detail: string;
}

export interface FormatPitfall {
  id: string;
  label: string;
  correct: string;
  wrong: string;
  tip: string;
}

export interface TableDemo {
  enabled: boolean;
  headers: string[];
  sampleRow: string[];
  highlightColIndex?: number;
}

export interface NoticeData {
  id: string;
  rawText: string;
  title: string;
  subtitle: string;
  urgency: UrgencyLevel;
  deadline: string;
  sender: string;
  submitMethod: string;
  attachment: string;
  scopeSummary: string;
  conditions: EligibilityCondition[];
  allowedCategories: string[];
  steps: ActionStep[];
  pitfalls: FormatPitfall[];
  tableDemo: TableDemo;
  footerNote: string;
  theme: PosterTheme;
}

export interface LLMConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

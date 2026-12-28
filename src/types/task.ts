import { NoticeData } from './notice';
import { FormField } from './form';

export type CollectionMode =
  | 'excel'
  | 'word'
  | 'images'
  | 'info'
  | 'ack_only'
  | 'vote'
  | 'chain'
  | 'schedule';

export type ImageNamingRule = 'seq_id_name' | 'id_name' | 'name_only';

export interface VoteConfig {
  options: string[];
  maxSelect: number;
  anonymous: boolean;
  trackVoters: boolean;
  requireRoster: boolean;
  /** 若花名册包含“姓名 学号/校验码”，强制校验后4位防止冒名顶替 */
  requireVerifyCode?: boolean;
  hideLiveResults: boolean;
  resultsPublished?: boolean;
}

export interface ChainConfig {
  exampleText: string;
  noteLabel: string;
  noteRequired: boolean;
  showPublicList: boolean;
}

export interface ChainEntry {
  id: string;
  name: string;
  note: string;
  submittedAt: string;
}

/** 群约时间排期配置（借鉴 Framadate） */
export interface ScheduleConfig {
  slots: string[];
}

export interface ScheduleResponse {
  id: string;
  name: string;
  availableSlots: string[];
  submittedAt: string;
}

export interface NoticeTaskPublic {
  id: string;
  createdAt: string;
  updatedAt: string;
  notice: NoticeData;
  collectionMode: CollectionMode;
  sourceFileName: string;
  fields: FormField[];
  imageNamingRule: ImageNamingRule;
  roster?: string[];
  deadlineAt?: string;
  /** 报名名额上限（借鉴 OpnForm，0 或未设表示不限） */
  maxSubmissions?: number;
  /** Webhook 通知地址（企业微信/钉钉/飞书，借鉴 NocoDB，仅发起人端可见） */
  webhookUrl?: string;
  templateXlsxBase64?: string;
  templateHeaderRowIndex?: number;
  voteConfig?: VoteConfig;
  chainConfig?: ChainConfig;
  scheduleConfig?: ScheduleConfig;
  /** 同学端实时剩余名额参考 */
  currentCount?: number;
  /** 发起人手动停止收集 */
  closed?: boolean;
  /** 开启「仅限名单内成员参与（姓名+学号后4位核验）」 */
  strictIdentity?: boolean;
  /** 叠加「一机一人设备锁」（严防他人手机代读/代交；关闭则允许本人手机与电脑交替打开） */
  lockDevice?: boolean;
  /** 名单是否包含学号/校验码（同学端用于展示后4位核验框） */
  hasVerifyCodes?: boolean;
}

export interface NoticeTaskSummary {
  id: string;
  title: string;
  deadline: string;
  deadlineAt?: string;
  collectionMode: CollectionMode;
  sourceFileName: string;
  updatedAt: string;
  submissionCount: number;
  rosterCount: number;
  closed?: boolean;
}

export interface VoteTally {
  totalBallots: number;
  counts: Record<string, number>;
  votedNames?: string[];
  namedBallots?: { voterName: string; choices: string[]; votedAt: string }[];
  hidden?: boolean;
}

/** 通知已读回执记录 */
export interface ReadReceipt {
  id: string;
  /** 实名已读人姓名（匿名浏览为空字符串） */
  name: string;
  readAt: string;
  createdMs?: number;
  /** 'read' 普通已读 | 'not_applicable' 已读且确认不符合条件、无需填报 */
  status?: 'read' | 'not_applicable';
}

/** 一机一人设备绑定记录 */
export interface DeviceBinding {
  name: string;
  boundAt: string;
}

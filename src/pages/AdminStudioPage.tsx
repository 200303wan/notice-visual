import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Upload,
  Sparkles,
  Settings,
  Lock,
  Unlock,
  Copy,
  Check,
  ExternalLink,
  Download,
  FolderArchive,
  FileDown,
  Trash2,
  Plus,
  ImagePlus,
  RefreshCw,
  Loader2,
  X,
  FolderOpen,
  ChevronDown,
  ChevronUp,
  PenTool,
  Users,
  ArrowRight,
  ArrowLeft,
  Vote,
  Eye,
  EyeOff,
  ShieldCheck,
  ListOrdered,
  Calendar,
  Paperclip,
  MessageSquare,
  ScanText,
  Pencil,
  Smartphone,
  GripVertical,
  Undo2,
  AlertTriangle,
  Clock,
  PauseCircle,
  PlayCircle,
  CopyPlus,
  KeyRound,
  CheckCircle2,
  RotateCcw,
  Compass,
  LogOut,
} from 'lucide-react';
import { NoticeData, LLMConfig } from '../types/notice';
import { FormField, FormFieldType, FormSubmission, FormatNormalizeRule } from '../types/form';
import {
  ChainConfig,
  ChainEntry,
  CollectionMode,
  DeviceBinding,
  ImageNamingRule,
  NoticeTaskPublic,
  NoticeTaskSummary,
  ReadReceipt,
  ScheduleConfig,
  ScheduleResponse,
  VoteConfig,
  VoteTally,
} from '../types/task';
import { PRESET_NOTICES, getPresetDeadlineAt } from '../data/presets';
import {
  parseNoticeLocally,
  extractFieldsFromNoticeText,
  parseDeadlineToIso,
} from '../utils/localParser';
import { parseNoticeWithLLM } from '../utils/llmParser';
import {
  buildFieldsForMode,
  exportSummaryExcel,
  exportSummaryZipWithImages,
  parseExcelTemplate,
  parseRosterFile,
} from '../utils/excelBridge';
import { exportWordAndAllZip, parseWordDocument } from '../utils/wordBridge';
import { parsePdfDocument } from '../utils/pdfBridge';
import {
  deleteAdminChainEntry,
  deleteAdminScheduleItem,
  deleteAdminSubmission,
  deleteAdminTask,
  fetchAdminBindings,
  fetchAdminChain,
  fetchAdminReads,
  fetchAdminSchedule,
  fetchAdminSubmissions,
  fetchAdminVoteSummary,
  listTasks,
  loginWorkspace,
  publishTask,
  unbindAdminMember,
  updateAdminSubmission,
  updateTask,
} from '../utils/taskApi';
import { recognizeNoticeImage } from '../utils/ocrHelper';
import { FORMAT_RULE_LABELS } from '../utils/formatNormalizer';
import { WanWeiLogo } from '../components/WanWeiLogo';
import { WelcomeRitualModal } from '../components/WelcomeRitualModal';
import { InitiatorAuthGate } from '../components/InitiatorAuthGate';
import { ShareCardModal } from '../components/ShareCardModal';
import { StudentTaskPage } from './StudentTaskPage';

type WizardStep = 1 | 2 | 3;

const LLM_STORAGE_KEY = 'notice_visual_llm_config';
const ACTIVE_SESSION_KEY = 'nv_active_admin_session';
const SAVED_ROSTERS_KEY = 'nv_saved_class_rosters';
const ADMIN_DRAFT_KEY = 'nv_admin_draft_v1';
const ADMIN_KEYCHAIN_KEY = 'nv_admin_keychain_v1';
const WELCOME_SEEN_KEY = 'nv_welcome_seen_v1';
const GLOBAL_WORKSPACE_KEY = 'nv_global_workspace_v1';

interface GlobalWorkspaceSession {
  passcode: string;
  displayName: string;
}

function loadGlobalWorkspace(): GlobalWorkspaceSession | null {
  try {
    const raw = localStorage.getItem(GLOBAL_WORKSPACE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.passcode ? parsed : null;
  } catch {
    return null;
  }
}

function saveGlobalWorkspace(ws: GlobalWorkspaceSession | null) {
  try {
    if (!ws) localStorage.removeItem(GLOBAL_WORKSPACE_KEY);
    else localStorage.setItem(GLOBAL_WORKSPACE_KEY, JSON.stringify(ws));
  } catch {
    // ignore
  }
}

interface KeychainEntry {
  title: string;
  passcode: string;
}

function loadKeychain(): Record<string, KeychainEntry> {
  try {
    return JSON.parse(localStorage.getItem(ADMIN_KEYCHAIN_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveToKeychain(taskId: string, title: string, passcode: string) {
  try {
    const cur = loadKeychain();
    cur[taskId] = { title, passcode };
    localStorage.setItem(ADMIN_KEYCHAIN_KEY, JSON.stringify(cur));
  } catch {
    // ignore
  }
}

function removeFromKeychain(taskId: string) {
  try {
    const cur = loadKeychain();
    delete cur[taskId];
    localStorage.setItem(ADMIN_KEYCHAIN_KEY, JSON.stringify(cur));
  } catch {
    // ignore
  }
}

interface SavedRoster {
  id: string;
  name: string;
  members: string[];
}

function loadSavedRosters(): SavedRoster[] {
  try {
    return JSON.parse(localStorage.getItem(SAVED_ROSTERS_KEY) || '[]');
  } catch {
    return [];
  }
}

function persistSavedRosters(list: SavedRoster[]) {
  try {
    localStorage.setItem(SAVED_ROSTERS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function saveActiveSession(taskId: string, passcode: string) {
  try {
    sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify({ taskId, passcode }));
  } catch {
    // ignore
  }
}

function loadActiveSession(): { taskId: string; passcode: string } | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearActiveSession() {
  try {
    sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // ignore
  }
}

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

export const AdminStudioPage: React.FC = () => {
  const [step, setStep] = useState<WizardStep>(1);

  // 编辑状态
  const [collectionMode, setCollectionMode] = useState<CollectionMode>('info');
  const [sourceFileName, setSourceFileName] = useState<string>('');
  const [importedFiles, setImportedFiles] = useState<string[]>([]);
  const [rawText, setRawText] = useState<string>('');
  const [lastParsedRaw, setLastParsedRaw] = useState<string>('');
  const [notice, setNotice] = useState<NoticeData>(() => parseNoticeLocally(''));
  const [fields, setFields] = useState<FormField[]>(() =>
    buildFieldsForMode('info', parseNoticeLocally(''))
  );
  const [imageNamingRule, setImageNamingRule] = useState<ImageNamingRule>('seq_id_name');
  const [globalWorkspace, setGlobalWorkspace] = useState<GlobalWorkspaceSession | null>(
    loadGlobalWorkspace
  );
  const [showAuthGate, setShowAuthGate] = useState<boolean>(() => !loadGlobalWorkspace());
  const [adminPasscode, setAdminPasscode] = useState<string>(
    () => loadGlobalWorkspace()?.passcode || ''
  );
  const [rosterText, setRosterText] = useState<string>('');
  const [deadlineAt, setDeadlineAt] = useState<string>('');
  const [templateXlsxBase64, setTemplateXlsxBase64] = useState<string>('');
  const [templateHeaderRowIndex, setTemplateHeaderRowIndex] = useState<number>(1);
  const [savedRosters, setSavedRosters] = useState<SavedRoster[]>(loadSavedRosters);
  const [voteConfig, setVoteConfig] = useState<VoteConfig>({
    options: ['方案 A', '方案 B', '方案 C'],
    maxSelect: 1,
    anonymous: true,
    trackVoters: true,
    requireRoster: true,
    hideLiveResults: true,
    resultsPublished: false,
  });
  const [voteTally, setVoteTally] = useState<VoteTally | null>(null);
  const [chainConfig, setChainConfig] = useState<ChainConfig>({
    exampleText: '例：张三 · 已确认参加',
    noteLabel: '补充说明（如去向/备注）',
    noteRequired: false,
    showPublicList: true,
  });
  const [chainEntries, setChainEntries] = useState<ChainEntry[]>([]);
  const [copiedChainText, setCopiedChainText] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [maxSubmissions, setMaxSubmissions] = useState<number>(0);
  const [webhookUrl, setWebhookUrl] = useState<string>('');
  const [copiedGroupPost, setCopiedGroupPost] = useState(false);
  const [scheduleConfig, setScheduleConfig] = useState<ScheduleConfig>({
    slots: ['周三 19:00-21:00', '周四 19:00-21:00', '周五 14:30-16:30', '周六 10:00-12:00'],
  });
  const [scheduleItems, setScheduleItems] = useState<ScheduleResponse[]>([]);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [ocrProgress, setOcrProgress] = useState<{ status: string; progress: number } | null>(null);
  const [editingCell, setEditingCell] = useState<{
    subId: string;
    fieldId: string;
    value: string;
  } | null>(null);
  const [showPhonePreview, setShowPhonePreview] = useState(false);
  const [showWelcomeRitual, setShowWelcomeRitual] = useState<boolean>(() => {
    try {
      const hasSession = Boolean(loadActiveSession()?.taskId);
      if (hasSession) return false;
      return !localStorage.getItem(WELCOME_SEEN_KEY);
    } catch {
      return false;
    }
  });
  const handleCloseWelcome = () => {
    setShowWelcomeRitual(false);
    try {
      localStorage.setItem(WELCOME_SEEN_KEY, '1');
    } catch {
      // ignore
    }
  };
  const [showRawCompare, setShowRawCompare] = useState(false);
  const [fieldUndoStack, setFieldUndoStack] = useState<FormField[][]>([]);
  const [dragFieldIdx, setDragFieldIdx] = useState<number | null>(null);
  const [rosterTab, setRosterTab] = useState<
    'missing' | 'unread' | 'read_not_sub' | 'not_applicable' | 'read' | 'submitted' | 'anomaly'
  >('missing');
  const [readReceipts, setReadReceipts] = useState<ReadReceipt[]>([]);
  const [totalViews, setTotalViews] = useState<number>(0);
  const [copiedUnreadChaser, setCopiedUnreadChaser] = useState(false);
  const [strictIdentity, setStrictIdentity] = useState<boolean>(false);
  const [lockDevice, setLockDevice] = useState<boolean>(false);
  const [deviceBindings, setDeviceBindings] = useState<DeviceBinding[]>([]);
  const [showRosterEditor, setShowRosterEditor] = useState<boolean>(false);
  const [rosterDraftText, setRosterDraftText] = useState<string>('');
  const [savingRoster, setSavingRoster] = useState<boolean>(false);
  const [showDeadlineModal, setShowDeadlineModal] = useState<boolean>(false);
  const [deadlineDraftIso, setDeadlineDraftIso] = useState<string>('');
  const [savingDeadline, setSavingDeadline] = useState<boolean>(false);
  const [showShareCard, setShowShareCard] = useState<boolean>(false);
  const [hasRecoverableDraft, setHasRecoverableDraft] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(ADMIN_DRAFT_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      return Boolean(d?.rawText?.trim() || d?.notice?.title);
    } catch {
      return false;
    }
  });

  const updateFieldsWithUndo = (updater: (prev: FormField[]) => FormField[]) => {
    setFields((prev) => {
      setFieldUndoStack((stk) => [...stk.slice(-14), prev]);
      return updater(prev);
    });
  };

  const handleUndoFields = () => {
    setFieldUndoStack((stk) => {
      if (stk.length === 0) return stk;
      const last = stk[stk.length - 1];
      setFields(last);
      return stk.slice(0, -1);
    });
  };

  const handleRestoreDraft = () => {
    try {
      const raw = localStorage.getItem(ADMIN_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.collectionMode) setCollectionMode(d.collectionMode);
      if (typeof d.rawText === 'string') setRawText(d.rawText);
      if (d.notice) setNotice(d.notice);
      if (Array.isArray(d.fields)) setFields(d.fields);
      if (typeof d.deadlineAt === 'string') setDeadlineAt(d.deadlineAt);
      if (typeof d.rosterText === 'string') setRosterText(d.rosterText);
      if (typeof d.maxSubmissions === 'number') setMaxSubmissions(d.maxSubmissions);
      if (d.voteConfig) setVoteConfig(d.voteConfig);
      if (d.chainConfig) setChainConfig(d.chainConfig);
      if (d.scheduleConfig) setScheduleConfig(d.scheduleConfig);
      setHasRecoverableDraft(false);
      setStatusNote(`已恢复上次自动保存的草稿${d.savedAt ? `（${d.savedAt}）` : ''}`);
    } catch {
      setHasRecoverableDraft(false);
    }
  };

  const handleClearDraft = () => {
    try {
      localStorage.removeItem(ADMIN_DRAFT_KEY);
    } catch {
      // ignore
    }
    setHasRecoverableDraft(false);
  };

  // 修复模式切换串数据 Bug：切换模式时按新模式彻底重置/重算对应字段
  const handleSelectMode = (nextMode: CollectionMode) => {
    const prevMode = collectionMode;
    setCollectionMode(nextMode);
    if (nextMode === 'images') {
      setSourceFileName('');
      setImportedFiles([]);
      setTemplateXlsxBase64('');
      setFields(buildFieldsForMode('images', notice));
      setStatusNote('已切换为「收图片 / 照片」模式');
      return;
    }
    if (nextMode === 'vote') {
      setSourceFileName('');
      if (!notice.title || notice.title === '重要通知速览') {
        setNotice((prev) => ({
          ...prev,
          title: '班级投票',
          subtitle: '可在下一步自由设置匿名/实名、是否查谁没投',
          scopeSummary: '请在截止时间前完成投票。',
        }));
      }
      return;
    }
    if (nextMode === 'chain') {
      setSourceFileName('');
      if (!notice.title || notice.title === '重要通知速览') {
        setNotice((prev) => ({
          ...prev,
          title: '群接龙统计',
          subtitle: '免手改格式 · 自动编号 · 实时查谁没接',
          scopeSummary: '请按要求填写姓名并参与接龙。',
        }));
      }
      return;
    }
    if (nextMode === 'schedule') {
      setSourceFileName('');
      if (!notice.title || notice.title === '重要通知速览') {
        setNotice((prev) => ({
          ...prev,
          title: '班级活动 / 班会时间协调',
          subtitle: '勾选你有空的时段 · 系统自动算出最多人有空的黄金时间',
          scopeSummary: '请勾选你方便参加的所有时段（可多选）。',
        }));
      }
      return;
    }
    // 切回 info / word 时：如果之前是收图片/投票/接龙/约时间，必须清掉残留字段并按当前正文重新识别！
    if (prevMode === 'images' || prevMode === 'vote' || prevMode === 'chain' || prevMode === 'schedule') {
      setLastParsedRaw('');
      if (rawText.trim()) {
        const autoParsed = parseNoticeLocally(rawText);
        const isPresetArt = rawText.includes('全国大学生艺术展演活动');
        const nextFields = isPresetArt
          ? buildFieldsForMode('info', PRESET_NOTICES[0])
          : extractFieldsFromNoticeText(rawText, autoParsed.allowedCategories);
        setFields(nextFields.length > 0 ? nextFields : buildFieldsForMode(nextMode, autoParsed));
      } else {
        setFields(buildFieldsForMode(nextMode, notice));
      }
    }
  };

  // 可折叠高级区（保持界面极简）
  const [showApiBox, setShowApiBox] = useState(false);
  const [showRulesBox, setShowRulesBox] = useState(false);
  const [showAdvancedBox, setShowAdvancedBox] = useState(false);

  const [llmConfig, setLlmConfig] = useState<LLMConfig>(loadLLMConfig);
  const [parsingAI, setParsingAI] = useState(false);
  const [statusNote, setStatusNote] = useState<string>('');

  // 已发布与汇总状态
  const [activeTask, setActiveTask] = useState<NoticeTaskPublic | null>(null);

  // 草稿自动保存（防抖 600ms，未发布状态下自动保护防刷新丢失）
  useEffect(() => {
    if (activeTask || step === 3) return;
    if (!rawText.trim() && !sourceFileName) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          ADMIN_DRAFT_KEY,
          JSON.stringify({
            collectionMode,
            rawText,
            notice,
            fields,
            deadlineAt,
            rosterText,
            maxSubmissions,
            voteConfig,
            chainConfig,
            scheduleConfig,
            savedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
          })
        );
      } catch {
        // ignore quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    activeTask,
    step,
    collectionMode,
    rawText,
    notice,
    fields,
    deadlineAt,
    rosterText,
    maxSubmissions,
    voteConfig,
    chainConfig,
    scheduleConfig,
  ]);
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [copiedChaser, setCopiedChaser] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [submissions, setSubmissions] = useState<(FormSubmission & { receiptCode?: string })[]>([]);
  const [summaryViewMode, setSummaryViewMode] = useState<'table' | 'gallery'>('table');
  const [previewImg, setPreviewImg] = useState<{ url: string; title: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [autoPoll, setAutoPoll] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  // 历史任务与跨设备管理
  const [taskList, setTaskList] = useState<NoticeTaskSummary[]>([]);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [unlockTarget, setUnlockTarget] = useState<NoticeTaskSummary | null>(null);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [crossTaskInput, setCrossTaskInput] = useState('');
  const [crossPasscodeInput, setCrossPasscodeInput] = useState('');
  const [crossError, setCrossError] = useState('');
  const [crossLoading, setCrossLoading] = useState(false);

  // 分享地址基址（本地运行时自动换局域网 IP，公网部署时自动用域名）
  const [shareBase, setShareBase] = useState<string>(window.location.origin);

  const refreshTaskList = async (passcodeOverride?: string) => {
    const code = (passcodeOverride ?? globalWorkspace?.passcode ?? '').trim();
    if (code) {
      try {
        const res = await loginWorkspace(code);
        if (res.ok) {
          setTaskList(res.tasks);
          return;
        }
      } catch {
        // fallback below
      }
    }
    const items = await listTasks();
    setTaskList(items);
  };

  // 一键直接打开当前全局口令名下的任意历史通知（免逐条重输口令）
  const handleQuickOpenTask = async (t: NoticeTaskSummary) => {
    const code = (globalWorkspace?.passcode || loadKeychain()[t.id]?.passcode || '').trim();
    if (!code) {
      setUnlockTarget(t);
      setUnlockInput('');
      setUnlockError('');
      return;
    }
    try {
      await handleRefreshSubmissions(t.id, code);
      setAdminPasscode(code);
      saveActiveSession(t.id, code);
      setShowHistoryDrawer(false);
      setStep(3);
    } catch {
      setUnlockTarget(t);
      setUnlockInput('');
      setUnlockError('该条历史通知使用了独立口令，请手动输入');
    }
  };

  const handleOpenSwitchWorkspace = () => {
    // 防误触：点顶部切换按钮时先打开弹窗，不直接销毁当前登录态；点右上角 × 可无损取消返回！
    setShowAuthGate(true);
  };

  useEffect(() => {
    const isLocal = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
    if (isLocal) {
      fetch('/api/network-info')
        .then((r) => r.json())
        .then((d) => {
          if (d.ok && Array.isArray(d.ips) && d.ips.length > 0) {
            setShareBase(`http://${d.ips[0]}:${window.location.port || 5173}`);
          }
        })
        .catch(() => {});
    }

    refreshTaskList();
    const saved = loadActiveSession();
    if (saved?.taskId && saved?.passcode) {
      fetchAdminSubmissions(saved.taskId, saved.passcode)
        .then(({ task, items }) => {
          setAdminPasscode(saved.passcode);
          setActiveTask(task);
          setNotice(task.notice);
          setRawText(task.notice.rawText);
          setLastParsedRaw(task.notice.rawText);
          setFields(task.fields);
          setCollectionMode(task.collectionMode);
          setSourceFileName(task.sourceFileName);
          setImageNamingRule(task.imageNamingRule);
          setRosterText((task.roster || []).join('\n'));
          setDeadlineAt(task.deadlineAt || '');
          setTemplateXlsxBase64(task.templateXlsxBase64 || '');
          setTemplateHeaderRowIndex(task.templateHeaderRowIndex || 1);
          if (task.voteConfig) setVoteConfig(task.voteConfig);
          if (task.chainConfig) setChainConfig(task.chainConfig);
          if (task.scheduleConfig) setScheduleConfig(task.scheduleConfig);
          setMaxSubmissions(task.maxSubmissions || 0);
          setWebhookUrl(task.webhookUrl || '');
          setStrictIdentity(Boolean(task.strictIdentity));
          setLockDevice(Boolean(task.lockDevice));
          setSubmissions(items);
          if (task.collectionMode === 'vote') {
            fetchAdminVoteSummary(saved.taskId, saved.passcode)
              .then((vr) => setVoteTally(vr.tally))
              .catch(() => {});
          } else if (task.collectionMode === 'chain') {
            fetchAdminChain(saved.taskId, saved.passcode)
              .then((cr) => setChainEntries(cr.entries))
              .catch(() => {});
          } else if (task.collectionMode === 'schedule') {
            fetchAdminSchedule(saved.taskId, saved.passcode)
              .then((sr) => setScheduleItems(sr.items))
              .catch(() => {});
          }
          fetchAdminReads(saved.taskId, saved.passcode)
            .then((rr) => {
              setReadReceipts(rr.reads);
              setTotalViews(rr.totalViews);
            })
            .catch(() => {});
          fetchAdminBindings(saved.taskId, saved.passcode)
            .then(setDeviceBindings)
            .catch(() => {});
          setLastSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
          setStep(3);
        })
        .catch(() => clearActiveSession());
    }
  }, []);

  // 每 8 秒自动静默同步新提交 / 匿名投票实时计票
  useEffect(() => {
    if (step !== 3 || !activeTask || !adminPasscode.trim() || !autoPoll) return;
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        if (activeTask.collectionMode === 'vote') {
          const { tally } = await fetchAdminVoteSummary(activeTask.id, adminPasscode.trim());
          setVoteTally(tally);
        } else if (activeTask.collectionMode === 'chain') {
          const { entries } = await fetchAdminChain(activeTask.id, adminPasscode.trim());
          setChainEntries(entries);
        } else if (activeTask.collectionMode === 'schedule') {
          const { items } = await fetchAdminSchedule(activeTask.id, adminPasscode.trim());
          setScheduleItems(items);
        } else {
          const { items } = await fetchAdminSubmissions(activeTask.id, adminPasscode.trim());
          setSubmissions(items);
        }
        const rr = await fetchAdminReads(activeTask.id, adminPasscode.trim());
        setReadReceipts(rr.reads);
        setTotalViews(rr.totalViews);
        setLastSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      } catch {
        // silent
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [step, activeTask?.id, activeTask?.collectionMode, adminPasscode, autoPoll]);

  const studentUrl = activeTask
    ? `${shareBase.replace(/\/+$/, '')}/#/s/${activeTask.id}`
    : '';

  useEffect(() => {
    if (!studentUrl) {
      setQrCodeUrl('');
      return;
    }
    QRCode.toDataURL(studentUrl, { width: 260, margin: 1 })
      .then(setQrCodeUrl)
      .catch(() => setQrCodeUrl(''));
  }, [studentUrl]);

  const saveLLMConfig = (next: LLMConfig) => {
    setLlmConfig(next);
    try {
      localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // 统一处理拖入/粘贴/选择的文件（支持一次拖入多个文件：PDF + Word(.docx/.doc/.wps) + Excel + 图片，免保存直接用）
  const processIncomingFiles = async (fileList: File[] | FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    // 排序：先把 PDF / Word / TXT 文档解析进正文，再解析 Excel 表格（这样同时拖「红头文件 + Excel 表格」时正文与表头完美融合）
    const priority = (f: File) => {
      const n = f.name.toLowerCase();
      if (n.endsWith('.pdf') || n.endsWith('.docx') || n.endsWith('.doc') || n.endsWith('.wps') || n.endsWith('.txt')) return 0;
      if (n.endsWith('.xlsx') || n.endsWith('.xls') || n.endsWith('.csv')) return 1;
      return 2;
    };
    const sorted = [...files].sort((a, b) => priority(a) - priority(b));

    let runningRawText = rawText;
    let runningNotice = notice;
    let hasExcelInBatch = false;
    const unsupported: string[] = [];

    for (const file of sorted) {
      const name = file.name.toLowerCase();
      if (name.endsWith('.pdf')) {
        const res = await processPdfFile(file, runningRawText, runningNotice);
        if (res) {
          runningRawText = res.nextRaw;
          runningNotice = res.nextNotice;
        }
      } else if (
        name.endsWith('.docx') ||
        name.endsWith('.doc') ||
        name.endsWith('.wps') ||
        name.endsWith('.txt')
      ) {
        const res = await processWordFile(file, runningRawText, runningNotice, hasExcelInBatch);
        if (res) {
          runningRawText = res.nextRaw;
          runningNotice = res.nextNotice;
        }
      } else if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv')) {
        hasExcelInBatch = true;
        await processExcelFile(file, runningRawText, runningNotice);
      } else if (file.type.startsWith('image/')) {
        setPendingImageFile(file);
      } else {
        unsupported.push(file.name);
      }
    }

    if (unsupported.length > 0) {
      alert(
        `暂不支持直接解析：${unsupported.join('、')}\n支持直接拖入 PDF (.pdf)、Word (.docx/.doc/.wps)、Excel (.xlsx/.xls/.csv)、TXT 或图片，且支持一次拖入多个文件。`
      );
    }
  };

  // 第 1 步支持全局 Ctrl+V 直接粘贴微信里复制的文件或截图（支持多文件）
  useEffect(() => {
    if (step !== 1) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        e.preventDefault();
        processIncomingFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [step, rawText, notice]);

  // 上传 / 拖入 PDF 文档（支持文字版 + 扫描版自动本地 OCR）
  const processPdfFile = async (
    file: File,
    existingRaw = rawText,
    existingNotice = notice
  ): Promise<{ nextRaw: string; nextNotice: NoticeData } | null> => {
    setOcrProgress({ status: `正在读取 PDF《${file.name}》...`, progress: 15 });
    try {
      const parsed = await parsePdfDocument(file, (status, progress) =>
        setOcrProgress({ status, progress })
      );
      if (!parsed.rawText) {
        setStatusNote(`已读取 PDF《${file.name}》，但未提取到清晰文字`);
        return null;
      }
      const mergedRaw = existingRaw.trim()
        ? `${existingRaw.trim()}\n\n--- ${file.name} ---\n${parsed.rawText}`
        : parsed.rawText;
      setRawText(mergedRaw);
      setLastParsedRaw(mergedRaw);
      setImportedFiles((prev) => Array.from(new Set([...prev, file.name])));
      if (!sourceFileName) setSourceFileName(file.name);

      const extracted = parseNoticeLocally(mergedRaw);
      const autoFields = extractFieldsFromNoticeText(mergedRaw, extracted.allowedCategories);
      if (collectionMode !== 'excel' && autoFields.length > 0) {
        setFields(autoFields);
      }
      const nextNotice: NoticeData = {
        ...extracted,
        rawText: mergedRaw,
        attachment: sourceFileName || file.name,
        theme: existingNotice.theme,
      };
      setNotice(nextNotice);
      setStatusNote(
        `已导入 PDF《${file.name}》（${parsed.pageCount} 页${parsed.usedOcr ? ' · 扫描版自动 OCR' : ''}），提取 ${parsed.rawText.length} 字`
      );
      return { nextRaw: mergedRaw, nextNotice };
    } catch (err) {
      alert('读取 PDF 失败：' + (err instanceof Error ? err.message : String(err)));
      return null;
    } finally {
      setOcrProgress(null);
    }
  };

  const handleUploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) await processIncomingFiles(files);
    e.target.value = '';
  };

  // 上传 Excel 原表
  const processExcelFile = async (
    file: File,
    overrideRaw = rawText,
    overrideNotice = notice
  ) => {
    try {
      const effectiveRaw = overrideRaw.trim();
      const parsed = await parseExcelTemplate(
        file,
        effectiveRaw ? overrideNotice.allowedCategories : [],
        effectiveRaw
      );
      setCollectionMode('excel');
      setSourceFileName(file.name);
      setImportedFiles((prev) => Array.from(new Set([...prev, file.name])));
      setFields(parsed.fields);
      setTemplateXlsxBase64(parsed.templateXlsxBase64);
      setTemplateHeaderRowIndex(parsed.templateHeaderRowIndex);

      const cleanTitle = file.name
        .replace(/\.(xlsx?|csv)$/i, '')
        .replace(/^附件\d*[：:\s]*/, '')
        .replace(/\(\d+\)$/, '')
        .trim();

      const keyCols = parsed.fields
        .filter((f) => f.type !== 'image' && f.type !== 'signature')
        .map((f) => f.label)
        .slice(0, 8)
        .join('、');

      if (effectiveRaw) {
        const autoNotice = parseNoticeLocally(effectiveRaw);
        setNotice({
          ...autoNotice,
          rawText: effectiveRaw,
          attachment: file.name,
          scopeSummary: `本次需填写：${keyCols}${parsed.fields.length > 8 ? ' 等' : ''}（共 ${parsed.fields.length} 项）。`,
          theme: overrideNotice.theme,
          tableDemo: {
            enabled: true,
            headers: parsed.headers.slice(0, 5),
            sampleRow: parsed.headers.slice(0, 5).map((_, idx) => parsed.sampleRow[idx] || '按要求填写'),
            highlightColIndex: Math.min(2, parsed.headers.length - 1),
          },
        });
        setLastParsedRaw(effectiveRaw);
      } else {
        const autoRaw = `各位同学，请按要求在线填写《${cleanTitle}》，主要填写内容：${keyCols}。提交后自动汇总，无需单独发送表格。`;
        setRawText(autoRaw);
        setLastParsedRaw(autoRaw);
        setNotice({
          id: `notice-${Date.now()}`,
          rawText: autoRaw,
          title: cleanTitle || '信息收集',
          subtitle: `在线填报 · 自动汇总至《${file.name}》`,
          urgency: 'important',
          deadline: '请按通知要求及时提交',
          sender: '通知发布老师',
          submitMethod: '直接在线填写并提交',
          attachment: file.name,
          scopeSummary: `本次需填写：${keyCols}${parsed.fields.length > 8 ? ' 等' : ''}（共 ${parsed.fields.length} 项）。`,
          conditions: [],
          allowedCategories: [],
          steps: [
            { id: 'ex-s1', title: '核对填写项', detail: '看清下拉选项与必填要求' },
            { id: 'ex-s2', title: '在线填写提交', detail: '提交后自动汇总给老师' },
          ],
          pitfalls: [],
          tableDemo: {
            enabled: true,
            headers: parsed.headers.slice(0, 5),
            sampleRow: parsed.headers.slice(0, 5).map((_, idx) => parsed.sampleRow[idx] || '按要求填写'),
            highlightColIndex: Math.min(2, parsed.headers.length - 1),
          },
          footerNote: '',
          theme: 'cobalt',
        });
      }

      setStatusNote(
        `已导入《${file.name}》，自动识别 ${parsed.fields.length} 项${
          parsed.detectedDropdownCount > 0 ? `（含 ${parsed.detectedDropdownCount} 个下拉菜单）` : ''
        }`
      );
    } catch (err) {
      alert('读取 Excel 失败：' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) await processIncomingFiles(files);
    e.target.value = '';
  };

  // 上传 Word 文档（兼容 .docx / .doc / .wps / .txt，支持与 Excel 同时导入）
  const processWordFile = async (
    file: File,
    existingRaw = rawText,
    existingNotice = notice,
    keepExcelMode = false
  ): Promise<{ nextRaw: string; nextNotice: NoticeData } | null> => {
    try {
      const parsed = await parseWordDocument(file);
      setImportedFiles((prev) => Array.from(new Set([...prev, file.name])));
      if (!keepExcelMode && collectionMode !== 'excel') {
        setCollectionMode('word');
        setSourceFileName(file.name);
        setFields(parsed.fields);
      }
      if (parsed.rawText && parsed.rawText.length > 10) {
        const mergedRaw = existingRaw.trim()
          ? `${existingRaw.trim()}\n\n--- ${file.name} ---\n${parsed.rawText}`
          : parsed.rawText;
        setRawText(mergedRaw);
        setLastParsedRaw(mergedRaw);
        const extracted = parseNoticeLocally(mergedRaw);
        const keyCols = parsed.fields.map((f) => f.label).slice(0, 8).join('、');
        const nextNotice: NoticeData = {
          ...extracted,
          rawText: mergedRaw,
          attachment: sourceFileName || file.name,
          scopeSummary:
            parsed.detectedHeaders.length > 0
              ? `本次需填写：${keyCols}（共 ${parsed.fields.length} 项）。`
              : extracted.scopeSummary,
          theme: existingNotice.theme,
        };
        setNotice(nextNotice);
        setStatusNote(
          `已导入文档《${file.name}》，自动提取正文（${parsed.rawText.length} 字）${
            parsed.detectedHeaders.length > 0 ? `与 ${parsed.fields.length} 个填报项` : ''
          }`
        );
        return { nextRaw: mergedRaw, nextNotice };
      } else {
        setNotice((prev) => ({ ...prev, attachment: prev.attachment || file.name }));
        setStatusNote(`已接收文档《${file.name}》`);
        return null;
      }
    } catch (err) {
      alert('读取 Word 文档失败：' + (err instanceof Error ? err.message : String(err)));
      return null;
    }
  };

  const handleUploadWord = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) await processIncomingFiles(files);
    e.target.value = '';
  };

  // 上传班级花名册文件
  const handleUploadRosterFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    autoSaveToTask = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const names = await parseRosterFile(file);
      if (names.length === 0) {
        alert('未识别到学生名单，请确认文件包含「姓名」列或每行一个姓名。');
        return;
      }
      setRosterText(names.join('\n'));
      const cleanName = file.name.replace(/\.(xlsx?|csv|txt)$/i, '').slice(0, 18);
      const nextSaved: SavedRoster[] = [
        { id: `r_${Date.now()}`, name: cleanName, members: names },
        ...savedRosters.filter((r) => r.name !== cleanName),
      ].slice(0, 8);
      setSavedRosters(nextSaved);
      persistSavedRosters(nextSaved);

      if (autoSaveToTask && activeTask && adminPasscode.trim()) {
        const updated = await updateTask(activeTask.id, adminPasscode.trim(), { roster: names });
        setActiveTask(updated);
      }
      setStatusNote(`已导入班级名单《${cleanName}》（共 ${names.length} 人），已自动开启实时未交监控`);
    } catch (err) {
      alert('读取名单文件失败：' + (err instanceof Error ? err.message : String(err)));
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveCurrentRosterPreset = () => {
    const members = rosterText
      .split(/[\r\n,，、\s;；]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (members.length === 0) {
      alert('请先粘贴或上传全班名单');
      return;
    }
    const label = prompt('给这份班级名单起个名字（如：26级四班）：', '我班全体名单');
    if (!label?.trim()) return;
    const nextSaved: SavedRoster[] = [
      { id: `r_${Date.now()}`, name: label.trim(), members },
      ...savedRosters.filter((r) => r.name !== label.trim()),
    ].slice(0, 8);
    setSavedRosters(nextSaved);
    persistSavedRosters(nextSaved);
    setStatusNote(`已保存常用名单「${label.trim()}」（${members.length} 人）`);
  };

  const handleAIParse = async () => {
    if (!rawText.trim()) return;
    if (!llmConfig.apiKey.trim()) {
      setShowApiBox(true);
      setStatusNote('请先填入 API Key，或直接点「下一步」使用免 Key 智能识别。');
      return;
    }
    setParsingAI(true);
    try {
      const parsed = await parseNoticeWithLLM(rawText, llmConfig);
      if (!sourceFileName) {
        const autoFields = extractFieldsFromNoticeText(rawText, parsed.allowedCategories);
        if (autoFields.length > 0) setFields(autoFields);
      }
      setNotice({
        ...parsed,
        rawText: rawText.trim(),
        attachment: sourceFileName || parsed.attachment,
        theme: notice.theme,
      });
      setLastParsedRaw(rawText.trim());
      setStep(2);
    } catch (err) {
      setStatusNote('AI 解析失败：' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setParsingAI(false);
    }
  };

  // 进入第 2 步（自动识别正文重点 + 采集字段）
  const handleGoStep2 = () => {
    if (!rawText.trim() && !sourceFileName) {
      alert('请先粘贴通知正文，或上传一份 Excel / Word 表格');
      return;
    }
    if (rawText.trim() && rawText.trim() !== lastParsedRaw.trim()) {
      const autoParsed = parseNoticeLocally(rawText);
      const dlInfo = parseDeadlineToIso(autoParsed.deadline);
      if (dlInfo.deadlineAt && !deadlineAt) {
        setDeadlineAt(dlInfo.deadlineAt);
      }
      // 仅在非 Excel 模板且非专项收图模式下自动重算字段，避免串字段
      if (!templateXlsxBase64 && collectionMode !== 'images') {
        const isPresetArt = rawText.includes('全国大学生艺术展演活动');
        const autoFields = isPresetArt
          ? buildFieldsForMode('info', PRESET_NOTICES[0])
          : extractFieldsFromNoticeText(rawText, autoParsed.allowedCategories);
        if (autoFields.length > 0) {
          setFields(autoFields);
          const keyNames = autoFields.map((f) => f.label).slice(0, 6).join('、');
          autoParsed.scopeSummary = `本次需填写：${keyNames}${autoFields.length > 6 ? ' 等' : ''}（共 ${autoFields.length} 项）。`;
        }
      }
      setNotice({
        ...autoParsed,
        deadline: dlInfo.normalizedText || autoParsed.deadline,
        rawText: rawText.trim(),
        attachment: sourceFileName || autoParsed.attachment,
        theme: notice.theme,
      });
      setLastParsedRaw(rawText.trim());
    } else if (!deadlineAt && notice.deadline) {
      const dlInfo = parseDeadlineToIso(notice.deadline);
      if (dlInfo.deadlineAt) setDeadlineAt(dlInfo.deadlineAt);
    }
    setStep(2);
  };

  // 发布或更新任务
  const handlePublishOrUpdate = async () => {
    const effectivePasscode = (globalWorkspace?.passcode || adminPasscode).trim();
    if (effectivePasscode.length < 6) {
      alert('请设置至少 6 位管理口令（仅用于你自己查看汇总与修改通知）');
      return;
    }
    if (effectivePasscode !== adminPasscode) setAdminPasscode(effectivePasscode);
    setPublishing(true);
    try {
      const lockedNotice: NoticeData = { ...notice, rawText: rawText.trim() || notice.rawText };
      const parsedRoster = rosterText
        .split(/[\r\n,，、;；]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (collectionMode === 'vote') {
        const cleanOpts = voteConfig.options.map((s) => s.trim()).filter(Boolean);
        if (cleanOpts.length < 2) {
          alert('投票请至少设置 2 个候选项');
          setPublishing(false);
          return;
        }
      }
      if (collectionMode === 'schedule') {
        const cleanSlots = scheduleConfig.slots.map((s) => s.trim()).filter(Boolean);
        if (cleanSlots.length < 2) {
          alert('群约时间请至少设置 2 个候选时段');
          setPublishing(false);
          return;
        }
      }
      const cleanVoteConfig: VoteConfig | undefined =
        collectionMode === 'vote'
          ? { ...voteConfig, options: voteConfig.options.map((s) => s.trim()).filter(Boolean) }
          : undefined;
      const cleanChainConfig: ChainConfig | undefined =
        collectionMode === 'chain' ? chainConfig : undefined;
      const cleanScheduleConfig: ScheduleConfig | undefined =
        collectionMode === 'schedule'
          ? { slots: scheduleConfig.slots.map((s) => s.trim()).filter(Boolean) }
          : undefined;

      if (activeTask) {
        const updated = await updateTask(activeTask.id, effectivePasscode, {
          notice: lockedNotice,
          collectionMode,
          sourceFileName,
          fields,
          imageNamingRule,
          roster: parsedRoster,
          deadlineAt,
          maxSubmissions: maxSubmissions > 0 ? maxSubmissions : undefined,
          webhookUrl: webhookUrl.trim() || undefined,
          templateXlsxBase64,
          templateHeaderRowIndex,
          voteConfig: cleanVoteConfig,
          chainConfig: cleanChainConfig,
          scheduleConfig: cleanScheduleConfig,
          strictIdentity,
          lockDevice: strictIdentity ? lockDevice : false,
        });
        setActiveTask(updated);
        saveActiveSession(updated.id, effectivePasscode);
        saveToKeychain(updated.id, updated.notice.title, effectivePasscode);
        setStatusNote('修改已保存，同学端链接内容已实时同步');
      } else {
        const { task } = await publishTask({
          notice: lockedNotice,
          collectionMode,
          sourceFileName,
          fields,
          imageNamingRule,
          roster: parsedRoster,
          deadlineAt,
          maxSubmissions: maxSubmissions > 0 ? maxSubmissions : undefined,
          webhookUrl: webhookUrl.trim() || undefined,
          templateXlsxBase64,
          templateHeaderRowIndex,
          voteConfig: cleanVoteConfig,
          chainConfig: cleanChainConfig,
          scheduleConfig: cleanScheduleConfig,
          strictIdentity,
          lockDevice: strictIdentity ? lockDevice : false,
          adminPasscode: effectivePasscode,
        });
        setActiveTask(task);
        if (!globalWorkspace) {
          const ws = { passcode: effectivePasscode, displayName: lockedNotice.sender || '通知发起人' };
          saveGlobalWorkspace(ws);
          setGlobalWorkspace(ws);
        }
        saveActiveSession(task.id, effectivePasscode);
        saveToKeychain(task.id, task.notice.title, effectivePasscode);
        setSubmissions([]);
        setChainEntries([]);
        setScheduleItems([]);
        setReadReceipts([]);
        setTotalViews(0);
        setVoteTally(
          cleanVoteConfig
            ? {
                totalBallots: 0,
                counts: Object.fromEntries(cleanVoteConfig.options.map((o) => [o, 0])),
                votedNames: [],
              }
            : null
        );
        setLastSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
        handleClearDraft();
        setStatusNote('发布成功！已自动归档至你的「已发记录」，直接复制链接或二维码发到群里即可');
      }
      await refreshTaskList(effectivePasscode);
      setStep(3);
    } catch (err) {
      alert(err instanceof Error ? err.message : '发布失败');
    } finally {
      setPublishing(false);
    }
  };

  const handleRefreshSubmissions = async (targetTaskId?: string, pass?: string) => {
    const id = targetTaskId || activeTask?.id;
    const code = pass ?? adminPasscode;
    if (!id) return;
    setRefreshing(true);
    try {
      const { task, items } = await fetchAdminSubmissions(id, code.trim());
      setActiveTask(task);
      setNotice(task.notice);
      setRawText(task.notice.rawText);
      setLastParsedRaw(task.notice.rawText);
      setFields(task.fields);
      setCollectionMode(task.collectionMode);
      setSourceFileName(task.sourceFileName);
      setImageNamingRule(task.imageNamingRule);
      setRosterText((task.roster || []).join('\n'));
      setDeadlineAt(task.deadlineAt || '');
      setTemplateXlsxBase64(task.templateXlsxBase64 || '');
      setTemplateHeaderRowIndex(task.templateHeaderRowIndex || 1);
      if (task.voteConfig) setVoteConfig(task.voteConfig);
      if (task.chainConfig) setChainConfig(task.chainConfig);
      if (task.scheduleConfig) setScheduleConfig(task.scheduleConfig);
      setMaxSubmissions(task.maxSubmissions || 0);
      setWebhookUrl(task.webhookUrl || '');
      setSubmissions(items);
      if (task.collectionMode === 'vote') {
        const vr = await fetchAdminVoteSummary(id, code.trim());
        setVoteTally(vr.tally);
      } else if (task.collectionMode === 'chain') {
        const cr = await fetchAdminChain(id, code.trim());
        setChainEntries(cr.entries);
      } else if (task.collectionMode === 'schedule') {
        const sr = await fetchAdminSchedule(id, code.trim());
        setScheduleItems(sr.items);
      }
      const rr = await fetchAdminReads(id, code.trim());
      setReadReceipts(rr.reads);
      setTotalViews(rr.totalViews);
      setStrictIdentity(Boolean(task.strictIdentity));
      setLockDevice(Boolean(task.lockDevice));
      fetchAdminBindings(id, code.trim()).then(setDeviceBindings).catch(() => {});
      setLastSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (err) {
      alert(err instanceof Error ? err.message : '刷新失败');
    } finally {
      setRefreshing(false);
    }
  };

  const handleCrossDeviceUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = crossTaskInput.trim();
    const idMatch = raw.match(/\/s\/([^/?#\s]+)/);
    const taskId = idMatch ? decodeURIComponent(idMatch[1]) : raw;
    if (!taskId || !crossPasscodeInput.trim()) {
      setCrossError('请输入任务编号（或粘贴同学链接）与管理口令');
      return;
    }
    setCrossError('');
    setCrossLoading(true);
    try {
      const { task, items } = await fetchAdminSubmissions(taskId, crossPasscodeInput.trim());
      setAdminPasscode(crossPasscodeInput.trim());
      setActiveTask(task);
      setNotice(task.notice);
      setRawText(task.notice.rawText);
      setLastParsedRaw(task.notice.rawText);
      setFields(task.fields);
      setCollectionMode(task.collectionMode);
      setSourceFileName(task.sourceFileName);
      setImageNamingRule(task.imageNamingRule);
      setRosterText((task.roster || []).join('\n'));
      setDeadlineAt(task.deadlineAt || '');
      setTemplateXlsxBase64(task.templateXlsxBase64 || '');
      setTemplateHeaderRowIndex(task.templateHeaderRowIndex || 1);
      if (task.voteConfig) setVoteConfig(task.voteConfig);
      if (task.chainConfig) setChainConfig(task.chainConfig);
      if (task.scheduleConfig) setScheduleConfig(task.scheduleConfig);
      setMaxSubmissions(task.maxSubmissions || 0);
      setWebhookUrl(task.webhookUrl || '');
      setSubmissions(items);
      if (task.collectionMode === 'vote') {
        fetchAdminVoteSummary(task.id, crossPasscodeInput.trim())
          .then((vr) => setVoteTally(vr.tally))
          .catch(() => {});
      } else if (task.collectionMode === 'chain') {
        fetchAdminChain(task.id, crossPasscodeInput.trim())
          .then((cr) => setChainEntries(cr.entries))
          .catch(() => {});
      } else if (task.collectionMode === 'schedule') {
        fetchAdminSchedule(task.id, crossPasscodeInput.trim())
          .then((sr) => setScheduleItems(sr.items))
          .catch(() => {});
      }
      fetchAdminReads(task.id, crossPasscodeInput.trim())
        .then((rr) => {
          setReadReceipts(rr.reads);
          setTotalViews(rr.totalViews);
        })
        .catch(() => {});
      saveActiveSession(task.id, crossPasscodeInput.trim());
      saveToKeychain(task.id, task.notice.title, crossPasscodeInput.trim());
      setLastSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      setCrossTaskInput('');
      setCrossPasscodeInput('');
      setShowHistoryDrawer(false);
      await refreshTaskList();
      setStep(3);
    } catch (err) {
      setCrossError(err instanceof Error ? err.message : '验证失败');
    } finally {
      setCrossLoading(false);
    }
  };

  const handleUnlockTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockTarget) return;
    setUnlockError('');
    try {
      const { task, items } = await fetchAdminSubmissions(unlockTarget.id, unlockInput.trim());
      setAdminPasscode(unlockInput.trim());
      setActiveTask(task);
      setNotice(task.notice);
      setRawText(task.notice.rawText);
      setLastParsedRaw(task.notice.rawText);
      setFields(task.fields);
      setCollectionMode(task.collectionMode);
      setSourceFileName(task.sourceFileName);
      setImageNamingRule(task.imageNamingRule);
      setRosterText((task.roster || []).join('\n'));
      setDeadlineAt(task.deadlineAt || '');
      setTemplateXlsxBase64(task.templateXlsxBase64 || '');
      setTemplateHeaderRowIndex(task.templateHeaderRowIndex || 1);
      if (task.voteConfig) setVoteConfig(task.voteConfig);
      if (task.chainConfig) setChainConfig(task.chainConfig);
      if (task.scheduleConfig) setScheduleConfig(task.scheduleConfig);
      setMaxSubmissions(task.maxSubmissions || 0);
      setWebhookUrl(task.webhookUrl || '');
      setSubmissions(items);
      if (task.collectionMode === 'vote') {
        fetchAdminVoteSummary(task.id, unlockInput.trim())
          .then((vr) => setVoteTally(vr.tally))
          .catch(() => {});
      } else if (task.collectionMode === 'chain') {
        fetchAdminChain(task.id, unlockInput.trim())
          .then((cr) => setChainEntries(cr.entries))
          .catch(() => {});
      } else if (task.collectionMode === 'schedule') {
        fetchAdminSchedule(task.id, unlockInput.trim())
          .then((sr) => setScheduleItems(sr.items))
          .catch(() => {});
      }
      fetchAdminReads(task.id, unlockInput.trim())
        .then((rr) => {
          setReadReceipts(rr.reads);
          setTotalViews(rr.totalViews);
        })
        .catch(() => {});
      saveActiveSession(task.id, unlockInput.trim());
      saveToKeychain(task.id, task.notice.title, unlockInput.trim());
      setLastSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      setUnlockTarget(null);
      setUnlockInput('');
      setShowHistoryDrawer(false);
      setStep(3);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : '口令错误');
    }
  };

  const handleStartNewTask = () => {
    clearActiveSession();
    setActiveTask(null);
    setSubmissions([]);
    setRawText('');
    setLastParsedRaw('');
    setSourceFileName('');
    setImportedFiles([]);
    setTemplateXlsxBase64('');
    setRosterText('');
    setDeadlineAt('');
    setMaxSubmissions(0);
    setWebhookUrl('');
    setScheduleItems([]);
    setChainEntries([]);
    setVoteTally(null);
    setReadReceipts([]);
    setTotalViews(0);
    setStrictIdentity(false);
    setLockDevice(false);
    setDeviceBindings([]);
    setCollectionMode('info');
    const blank = parseNoticeLocally('');
    setNotice(blank);
    setFields(buildFieldsForMode('info', blank));
    setStep(1);
    setShowHistoryDrawer(false);
    setStatusNote('');
  };

  const handleDeleteSub = async (subId: string) => {
    if (!activeTask) return;
    if (!confirm('确认删除该条记录？')) return;
    try {
      await deleteAdminSubmission(activeTask.id, subId, adminPasscode.trim());
      setSubmissions((prev) => prev.filter((s) => s.id !== subId));
      refreshTaskList();
    } catch (err) {
      alert(err instanceof Error ? err.message : '删除失败');
    }
  };

  const galleryItems = submissions.flatMap((sub, idx) => {
    const nameF = fields.find((f) => /姓名/.test(f.label));
    const idF = fields.find((f) => /学号/.test(f.label));
    const who =
      (nameF && sub.values[nameF.id]) ||
      (idF && sub.values[idF.id]) ||
      `第 ${idx + 1} 位同学`;
    return Object.entries(sub.images).flatMap(([fieldId, imgs]) => {
      const fieldLabel = fields.find((f) => f.id === fieldId)?.label || '图片';
      return (imgs || []).map((img, i) => ({
        key: `${sub.id}_${fieldId}_${i}`,
        who,
        fieldLabel,
        dataUrl: img.dataUrl,
        name: img.name,
      }));
    });
  });

  // 实时花名册比对计算（支持「姓名 学号后4位」行格式，自动提取姓名比对）
  const liveRoster = rosterText
    .split(/[\r\n,，、;；]+/)
    .map((s) => s.trim().split(/\s+/)[0])
    .filter(Boolean);
  const subPool =
    activeTask?.collectionMode === 'vote'
      ? (voteTally?.votedNames || []).join(' ').toLowerCase()
      : activeTask?.collectionMode === 'chain'
      ? chainEntries.map((e) => e.name).join(' ').toLowerCase()
      : activeTask?.collectionMode === 'schedule'
      ? scheduleItems.map((e) => e.name).join(' ').toLowerCase()
      : submissions
          .map((s) => `${(s as any).verifiedSubmitter || ''} ${Object.values(s.values).join(' ')}`)
          .join(' ')
          .toLowerCase();
  // 三态已读雷达：已提交自动视为已读；资格自查点「不符合」的同学自动归入「已读·无需填报」，不再误催交！
  const readPool = `${readReceipts.map((r) => r.name).join(' ')} ${subPool}`.toLowerCase();
  const notApplicablePool = readReceipts
    .filter((r) => r.status === 'not_applicable')
    .map((r) => r.name)
    .join(' ')
    .toLowerCase();

  const liveSubmitted = liveRoster.filter((n) => subPool.includes(n.toLowerCase()));
  const liveNotApplicable = liveRoster.filter(
    (n) => notApplicablePool.includes(n.toLowerCase()) && !subPool.includes(n.toLowerCase())
  );
  const liveMissing = liveRoster.filter(
    (n) => !subPool.includes(n.toLowerCase()) && !notApplicablePool.includes(n.toLowerCase())
  );
  const liveRead = liveRoster.filter((n) => readPool.includes(n.toLowerCase()));
  const liveUnread = liveRoster.filter((n) => !readPool.includes(n.toLowerCase()));
  const liveReadNotSub = liveRoster.filter(
    (n) =>
      readPool.includes(n.toLowerCase()) &&
      !subPool.includes(n.toLowerCase()) &&
      !notApplicablePool.includes(n.toLowerCase())
  );
  const livePct =
    liveRoster.length > 0
      ? Math.round(((liveSubmitted.length + liveNotApplicable.length) / liveRoster.length) * 100)
      : 0;
  const readTimeByName = (name: string) => {
    const found = readReceipts.find((r) => r.name.toLowerCase() === name.toLowerCase());
    if (!found?.readAt) return '';
    const m = found.readAt.match(/(\d{1,2}:\d{2})/);
    return m ? m[1] : found.readAt;
  };

  // 异常 / 待补填记录检测（必填文字项为空、含明显占位符、或被老师标为「退回补填」）
  const anomalySubmissions = submissions.filter((sub) => {
    if (sub.reviewStatus === 'rejected') return true;
    return fields.some((f) => {
      if (!f.required || f.type === 'image' || f.type === 'signature' || f.type === 'file') return false;
      const v = String(sub.values[f.id] || '').trim();
      return !v || /^(待填|待定|xxx|test|测试|无数据)$/i.test(v);
    });
  });

  // 提前停止收集 / 恢复收集
  const handleToggleCloseTask = async () => {
    if (!activeTask || !adminPasscode.trim()) return;
    const nextClosed = !activeTask.closed;
    try {
      const updated = await updateTask(activeTask.id, adminPasscode.trim(), { closed: nextClosed });
      setActiveTask(updated);
      await refreshTaskList();
      setStatusNote(nextClosed ? '已手动停止本次收集，同学端将无法再提交' : '已恢复收集，同学可继续填报');
    } catch (err) {
      alert(err instanceof Error ? err.message : '操作失败');
    }
  };

  // 彻底删除当前任务（清理测试任务或已归档任务）
  const handleDeleteCurrentTask = async () => {
    if (!activeTask || !adminPasscode.trim()) return;
    if (!confirm(`确认彻底删除《${activeTask.notice.title}》及其全部收集数据？此操作不可撤销！`)) {
      return;
    }
    try {
      await deleteAdminTask(activeTask.id, adminPasscode.trim());
      removeFromKeychain(activeTask.id);
      handleStartNewTask();
      await refreshTaskList();
      setStatusNote('已彻底删除该任务及关联数据');
    } catch (err) {
      alert(err instanceof Error ? err.message : '删除失败');
    }
  };

  // 复制此任务再发一次（周期性任务一键复用模板）
  const handleDuplicateAsNewTask = () => {
    if (!activeTask) return;
    clearActiveSession();
    setActiveTask(null);
    setSubmissions([]);
    setChainEntries([]);
    setScheduleItems([]);
    setVoteTally(null);
    setNotice((prev) => ({ ...prev, title: `${prev.title}（新）` }));
    setStep(2);
    setStatusNote('已复用全部字段、名单与规则！只需改一下标题和截止时间即可重新发布');
  };

  // 审核通过 / 退回补填（一键生成带链接的补填提醒文案）
  const handleReviewSubmission = async (
    sub: FormSubmission,
    nextStatus: 'approved' | 'rejected'
  ) => {
    if (!activeTask || !adminPasscode.trim()) return;
    let note = '';
    if (nextStatus === 'rejected') {
      const input = prompt('请输入退回补填原因（将自动生成给同学的微信提醒文案）：', '部分信息或图片不够清晰，请重新提交覆盖');
      if (input === null) return;
      note = input.trim() || '请核对并补充填写内容';
    }
    try {
      await updateAdminSubmission(activeTask.id, sub.id, {}, adminPasscode.trim(), {
        reviewStatus: nextStatus,
        reviewNote: note,
      });
      setSubmissions((prev) =>
        prev.map((x) => (x.id === sub.id ? { ...x, reviewStatus: nextStatus, reviewNote: note } : x))
      );
      if (nextStatus === 'rejected') {
        const nameF = fields.find((f) => /姓名/.test(f.label));
        const who = (nameF && sub.values[nameF.id]) || '同学';
        const msg = `【补填提醒】${who}你好，你在《${activeTask.notice.title}》提交的材料需要修改：${note}。\n请点击原链接重新提交覆盖即可：${studentUrl}`;
        navigator.clipboard?.writeText(msg);
        setStatusNote(`已标记「${who}」为退回补填，并已复制微信提醒文案！`);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : '审核状态保存失败');
    }
  };

  // 截止时间过期预警检测
  const deadlineWarningExpired = (() => {
    if (deadlineAt) {
      const ts = Date.parse(deadlineAt);
      return !isNaN(ts) && ts < Date.now();
    }
    return parseDeadlineToIso(notice.deadline).isExpired;
  })();

  // 格式化日期对象为 datetime-local 与中文展示文案
  const formatDeadlinePair = (d: Date) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return {
      iso: `${yyyy}-${mm}-${dd}T${hh}:${mi}`,
      display: `${yyyy}年${mm}月${dd}日 ${hh}:${mi} 前`,
    };
  };

  // 打开「自由调整截止时间」弹窗
  const handleOpenDeadlineModal = () => {
    if (!activeTask) return;
    const baseMs =
      activeTask.deadlineAt && !Number.isNaN(Date.parse(activeTask.deadlineAt))
        ? Date.parse(activeTask.deadlineAt)
        : Date.now() + 24 * 60 * 60 * 1000;
    setDeadlineDraftIso(formatDeadlinePair(new Date(baseMs)).iso);
    setShowDeadlineModal(true);
  };

  // 在弹窗中快捷顺延指定小时数
  const handleShiftDeadlineHours = (hours: number) => {
    const baseMs =
      deadlineDraftIso && !Number.isNaN(Date.parse(deadlineDraftIso))
        ? Math.max(Date.now(), Date.parse(deadlineDraftIso))
        : Date.now();
    setDeadlineDraftIso(formatDeadlinePair(new Date(baseMs + hours * 60 * 60 * 1000)).iso);
  };

  // 保存自定义截止时间并实时同步至原同学链接（无需重发链接）
  const handleSaveCustomDeadline = async () => {
    if (!activeTask || !adminPasscode.trim() || !deadlineDraftIso) return;
    const d = new Date(deadlineDraftIso);
    if (Number.isNaN(d.getTime())) {
      alert('请选择有效的截止日期与时间');
      return;
    }
    setSavingDeadline(true);
    try {
      const { iso, display } = formatDeadlinePair(d);
      const updated = await updateTask(activeTask.id, adminPasscode.trim(), {
        deadlineAt: iso,
        closed: false,
        notice: { ...activeTask.notice, deadline: display },
      });
      setActiveTask(updated);
      setDeadlineAt(iso);
      setNotice(updated.notice);
      setShowDeadlineModal(false);
      await refreshTaskList();
      setStatusNote(`截止时间已实时更新为 ${display}，原同学链接已同步生效（无需重发链接）`);
    } catch (err) {
      alert(err instanceof Error ? err.message : '修改截止时间失败');
    } finally {
      setSavingDeadline(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
      {/* Apple HIG + Fluent 2 毛玻璃顶部导航（锁死 1040px 栅格与 64px 高度） */}
      <header className="ds-header-glass sticky top-0 z-30">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <WanWeiLogo size={34} className="shadow-sm rounded-[9px]" />
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900">
                简明见微
              </div>
              <div className="text-[10px] font-medium tracking-[0.14em] text-slate-400 uppercase mt-0.5">
                WW Studio
              </div>
            </div>
          </div>

          {/* iOS 风格丝滑滑动分段控制器 */}
          <nav className="hidden md:grid grid-cols-3 relative bg-slate-200/65 p-1 rounded-full w-[336px]">
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-white shadow-[0_1px_4px_rgba(15,23,42,0.1)] transition-transform duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(${(step - 1) * 100}%)` }}
            />
            {[
              { n: 1 as WizardStep, label: '1. 发通知' },
              { n: 2 as WizardStep, label: '2. 核对填报项' },
              { n: 3 as WizardStep, label: '3. 分发与汇总' },
            ].map((item) => (
              <button
                key={item.n}
                onClick={() => {
                  if (item.n === 3 && !activeTask) return;
                  if (item.n === 2) {
                    handleGoStep2();
                    return;
                  }
                  setStep(item.n);
                }}
                className={`relative z-10 py-1.5 rounded-full text-xs font-semibold transition-colors duration-200 cursor-pointer ${
                  step === item.n
                    ? 'text-slate-900'
                    : item.n === 3 && !activeTask
                    ? 'text-slate-400/70 cursor-not-allowed'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {globalWorkspace ? (
              <button
                type="button"
                onClick={handleOpenSwitchWorkspace}
                className="apple-tap px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                title="切换全局管理口令或重新登录"
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                <span className="max-w-[90px] truncate">{globalWorkspace.displayName}</span>
                <LogOut className="w-3 h-3 text-slate-400" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthGate(true)}
                className="apple-tap px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                <span>登录口令</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowWelcomeRitual(true)}
              className="apple-tap px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
              title="查看功能导览"
            >
              <Compass className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">功能导览</span>
            </button>
            <button
              onClick={() => {
                refreshTaskList();
                setShowHistoryDrawer(true);
              }}
              className="apple-tap px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>已发记录{taskList.length > 0 ? ` (${taskList.length})` : ''}</span>
            </button>
            <button
              onClick={handleStartNewTask}
              className="apple-tap px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> 新建
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {statusNote && (
          <div className="mb-6 px-4 py-3 rounded-2xl bg-white border border-slate-200/80 text-slate-700 text-xs font-medium flex items-center justify-between shadow-2xs">
            <span>{statusNote}</span>
            <button
              onClick={() => setStatusNote('')}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ==================== STEP 1：创建通知 ==================== */}
        {step === 1 && (
          <div key="step-1" className="apple-step-enter max-w-3xl mx-auto space-y-6">
            {/* 自动草稿恢复提示 */}
            {hasRecoverableDraft && !rawText.trim() && (
              <div className="bg-amber-50/90 border border-amber-200/80 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-900 font-medium">
                  检测到上次未发布的本地草稿，是否继续编辑？
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestoreDraft}
                    className="px-3 py-1 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer"
                  >
                    恢复草稿
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDraft}
                    className="px-2.5 py-1 rounded-xl text-amber-800 hover:bg-amber-100 cursor-pointer"
                  >
                    忽略
                  </button>
                </div>
              </div>
            )}

            {/* 已有发布记录快捷入口 */}
            {taskList.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-400">继续查看：</span>
                  {taskList.slice(0, 3).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => handleQuickOpenTask(t)}
                      className="px-3 py-1 rounded-full bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <span className="max-w-[160px] truncate">{t.title}</span>
                      <span className="text-[11px] text-slate-500">{t.submissionCount}人</span>
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setShowHistoryDrawer(true)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  全部 / 跨设备查汇总 →
                </button>
              </div>
            )}

            {/* 主创建卡片（支持从微信聊天窗口直接拖拽或 Ctrl+V 粘贴 Excel/Word/图片） */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setIsDraggingFile(false);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  processIncomingFiles(e.dataTransfer.files);
                }
              }}
              className={`relative bg-white rounded-3xl border p-6 sm:p-8 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-6 transition-all ${
                isDraggingFile
                  ? 'border-slate-900 ring-4 ring-slate-900/10 bg-slate-50/70'
                  : 'border-slate-200/80'
              }`}
            >
              {isDraggingFile && (
                <div className="absolute inset-0 z-20 rounded-3xl bg-white/85 backdrop-blur-md flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-900 pointer-events-none">
                  <Upload className="w-8 h-8 text-slate-900" />
                  <div className="text-sm font-bold text-slate-900">松手即可直接导入（支持多文件同拖）</div>
                  <div className="text-xs text-slate-500">
                    支持从微信直接拖入 PDF / Word (.docx/.doc) / Excel / 图片，无需先另存为
                  </div>
                </div>
              )}

              <div>
                <div className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  校园通知与任务收集工作台
                </div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
                  粘贴群通知，一站完成识别、填报、催交与汇总
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  先选下方任务类型；也可直接把微信里的 PDF、Word (.docx/.doc)、Excel、图片拖进页面（支持多文件同拖或 Ctrl+V 粘贴）。
                </p>
              </div>

              {/* 6 大场景极简选择器（清晰定位：任务模式选择） */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {[
                  { id: 'info' as CollectionMode, label: '发通知/填表', icon: FileSpreadsheet },
                  { id: 'chain' as CollectionMode, label: '群接龙', icon: ListOrdered },
                  { id: 'vote' as CollectionMode, label: '发起投票', icon: Vote },
                  { id: 'schedule' as CollectionMode, label: '群约时间', icon: Calendar },
                  { id: 'images' as CollectionMode, label: '收图片/照片', icon: ImageIcon },
                  { id: 'word' as CollectionMode, label: 'Word 表格', icon: FileText },
                ].map((m) => {
                  const Icon = m.icon;
                  const active =
                    collectionMode === m.id ||
                    (m.id === 'info' && (collectionMode === 'excel' || collectionMode === 'ack_only'));
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectMode(m.id)}
                      className={`apple-tap py-3 px-2.5 rounded-2xl border text-xs font-semibold flex flex-col items-center justify-center gap-1.5 cursor-pointer ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : 'border-slate-200 bg-slate-50/50 hover:border-slate-400 text-slate-700'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 粘贴通知 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">通知原文</label>
                  <div className="flex items-center gap-3 text-[11px] text-slate-400">
                    <span>原文将一字不改保留</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCollectionMode('info');
                        setSourceFileName('');
                        setImportedFiles([]);
                        setTemplateXlsxBase64('');
                        setRawText(PRESET_NOTICES[0].rawText);
                        setNotice(PRESET_NOTICES[0]);
                        setLastParsedRaw(PRESET_NOTICES[0].rawText);
                        setDeadlineAt(getPresetDeadlineAt(PRESET_NOTICES[0].id));
                        setFields(buildFieldsForMode('info', PRESET_NOTICES[0]));
                        setStatusNote('已填入示例通知与对应截止时间，仅保留原文明确要求的 6 项字段');
                      }}
                      className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
                    >
                      填入示例
                    </button>
                  </div>
                </div>
                <textarea
                  value={rawText}
                  onChange={(e) => {
                    setRawText(e.target.value);
                    setNotice((prev) => ({ ...prev, rawText: e.target.value }));
                  }}
                  rows={7}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 focus:bg-white p-4 text-sm leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition resize-none"
                  placeholder="在这里粘贴群通知正文（如果只有表格，也可以直接点下方上传 Excel / Word）..."
                />
              </div>

              {/* 纯净的材料导入条（与上方任务模式清晰分离，不再重复放置模式按钮） */}
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <span className="text-[11px] font-medium text-slate-400 mr-0.5">导入已有材料：</span>
                <label className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  导入 Excel 表格
                  <input
                    type="file"
                    multiple
                    accept=".xlsx,.xls,.csv"
                    onChange={handleUploadExcel}
                    className="hidden"
                  />
                </label>

                <label className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer">
                  <FileText className="w-4 h-4 text-blue-600" />
                  导入 Word (.docx/.doc)
                  <input
                    type="file"
                    multiple
                    accept=".docx,.doc,.wps,.txt"
                    onChange={handleUploadWord}
                    className="hidden"
                  />
                </label>

                <label className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer">
                  <FileText className="w-4 h-4 text-rose-600" />
                  导入 PDF 通知
                  <input
                    type="file"
                    multiple
                    accept=".pdf"
                    onChange={handleUploadPdf}
                    className="hidden"
                  />
                </label>

                {(importedFiles.length > 0 ? importedFiles : sourceFileName ? [sourceFileName] : []).map(
                  (fname) => (
                    <span
                      key={fname}
                      className="text-xs font-medium text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5"
                    >
                      已导入：{fname}
                      <button
                        type="button"
                        onClick={() => {
                          setImportedFiles((prev) => prev.filter((x) => x !== fname));
                          if (sourceFileName === fname) {
                            setSourceFileName('');
                            setTemplateXlsxBase64('');
                          }
                        }}
                        className="hover:text-emerald-950 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )
                )}
              </div>

              {/* 底部主按钮 + 隐藏式 AI 设置 */}
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowApiBox((v) => !v)}
                    className="text-xs text-slate-400 hover:text-slate-700 inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>AI 增强设置（可选）</span>
                  </button>
                  {llmConfig.apiKey.trim() && (
                    <button
                      type="button"
                      onClick={handleAIParse}
                      disabled={parsingAI}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {parsingAI ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      用 AI 深度提炼
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleGoStep2}
                  className="apple-tap px-6 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  下一步：核对内容
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="apple-collapse" data-open={showApiBox}>
                <div>
                  <div className="mt-2 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <input
                      value={llmConfig.baseUrl}
                      onChange={(e) => saveLLMConfig({ ...llmConfig, baseUrl: e.target.value })}
                      placeholder="API Base URL"
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                    <input
                      value={llmConfig.model}
                      onChange={(e) => saveLLMConfig({ ...llmConfig, model: e.target.value })}
                      placeholder="模型名 (如 deepseek-chat)"
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                    <input
                      type="password"
                      value={llmConfig.apiKey}
                      onChange={(e) => saveLLMConfig({ ...llmConfig, apiKey: e.target.value })}
                      placeholder="API Key（不填也能用）"
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== STEP 2：核对重点与填报项 ==================== */}
        {step === 2 && (
          <div key="step-2" className="apple-step-enter space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> 返回上一步
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPhonePreview(true)}
                  className="apple-tap px-3.5 py-1.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" /> 以同学身份预览（手机视角）
                </button>
              </div>
            </div>

            {deadlineWarningExpired && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>
                  <b>截止时间已过期提醒：</b>当前设置的截止时间早于现在，发布后同学将无法提交。请在下方修改为未来的完整年月日时分。
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* 左侧：通知重点 + 原文对照 */}
              <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5 h-fit">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">给同学看的通知重点</h2>
                  {rawText.trim() && (
                    <button
                      type="button"
                      onClick={() => setShowRawCompare((v) => !v)}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline cursor-pointer"
                    >
                      {showRawCompare ? '收起原文对照' : '查看原文对照'}
                    </button>
                  )}
                </div>

                {showRawCompare && rawText.trim() && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 max-h-48 overflow-y-auto text-[11px] leading-relaxed text-slate-600 whitespace-pre-wrap">
                    {rawText}
                  </div>
                )}

                <div className="space-y-3.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">标题</label>
                    <input
                      value={notice.title}
                      onChange={(e) => setNotice({ ...notice, title: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white font-semibold text-sm text-slate-900 focus:outline-none focus:border-slate-400"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        展示截止时间
                      </label>
                      <input
                        value={notice.deadline}
                        onChange={(e) => setNotice({ ...notice, deadline: e.target.value })}
                        placeholder="如：2026年12月27日 14:00 前"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white font-semibold text-rose-600 focus:outline-none focus:border-slate-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">发布人</label>
                      <input
                        value={notice.sender}
                        onChange={(e) => setNotice({ ...notice, sender: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:border-slate-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      精确自动锁单时间（完整年月日时分，选完自动同步上方展示）
                    </label>
                    <input
                      type="datetime-local"
                      value={deadlineAt}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDeadlineAt(val);
                        if (val) {
                          const d = new Date(val);
                          if (!isNaN(d.getTime())) {
                            const yyyy = d.getFullYear();
                            const mm = String(d.getMonth() + 1).padStart(2, '0');
                            const dd = String(d.getDate()).padStart(2, '0');
                            const hh = String(d.getHours()).padStart(2, '0');
                            const mi = String(d.getMinutes()).padStart(2, '0');
                            setNotice((prev) => ({
                              ...prev,
                              deadline: `${yyyy}年${mm}月${dd}日 ${hh}:${mi} 前`,
                            }));
                          }
                        }
                      }}
                      className={`w-full px-3 py-2 rounded-xl border bg-slate-50/50 focus:bg-white text-xs focus:outline-none ${
                        deadlineWarningExpired
                          ? 'border-rose-400 text-rose-700'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      一句话核心说明
                    </label>
                    <textarea
                      value={notice.scopeSummary}
                      onChange={(e) => setNotice({ ...notice, scopeSummary: e.target.value })}
                      rows={3}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white leading-relaxed focus:outline-none focus:border-slate-400 resize-none"
                    />
                  </div>
                </div>

                {/* 可折叠：资格自查与避坑提醒 */}
                <div className="pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowRulesBox((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <span>
                      资格自查 ({notice.conditions.length}) 与 填写注意 ({notice.pitfalls.length})
                    </span>
                    {showRulesBox ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showRulesBox && (
                    <div className="mt-4 space-y-4 text-xs">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-500">资格自查条件</span>
                          <button
                            type="button"
                            onClick={() =>
                              setNotice({
                                ...notice,
                                conditions: [
                                  ...notice.conditions,
                                  { id: `c_${Date.now()}`, question: '是否符合该条件？', detail: '', required: true },
                                ],
                              })
                            }
                            className="text-[11px] font-semibold text-slate-700 hover:underline cursor-pointer"
                          >
                            + 添加
                          </button>
                        </div>
                        {notice.conditions.map((c) => (
                          <div key={c.id} className="flex items-center gap-2">
                            <input
                              value={c.question}
                              onChange={(e) =>
                                setNotice({
                                  ...notice,
                                  conditions: notice.conditions.map((x) =>
                                    x.id === c.id ? { ...x, question: e.target.value } : x
                                  ),
                                })
                              }
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/50"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setNotice({
                                  ...notice,
                                  conditions: notice.conditions.filter((x) => x.id !== c.id),
                                })
                              }
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-500">填写注意事项</span>
                          <button
                            type="button"
                            onClick={() =>
                              setNotice({
                                ...notice,
                                pitfalls: [
                                  ...notice.pitfalls,
                                  { id: `p_${Date.now()}`, label: '格式提醒', correct: '正确示范', wrong: '错误写法', tip: '' },
                                ],
                              })
                            }
                            className="text-[11px] font-semibold text-slate-700 hover:underline cursor-pointer"
                          >
                            + 添加
                          </button>
                        </div>
                        {notice.pitfalls.map((p) => (
                          <div key={p.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
                            <div className="flex items-center gap-2">
                              <input
                                value={p.label}
                                onChange={(e) =>
                                  setNotice({
                                    ...notice,
                                    pitfalls: notice.pitfalls.map((x) =>
                                      x.id === p.id ? { ...x, label: e.target.value } : x
                                    ),
                                  })
                                }
                                className="flex-1 px-2 py-1 rounded-lg border border-slate-200 bg-white font-medium"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setNotice({
                                    ...notice,
                                    pitfalls: notice.pitfalls.filter((x) => x.id !== p.id),
                                  })
                                }
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                value={p.correct}
                                onChange={(e) =>
                                  setNotice({
                                    ...notice,
                                    pitfalls: notice.pitfalls.map((x) =>
                                      x.id === p.id ? { ...x, correct: e.target.value } : x
                                    ),
                                  })
                                }
                                placeholder="正确写法"
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white"
                              />
                              <input
                                value={p.wrong}
                                onChange={(e) =>
                                  setNotice({
                                    ...notice,
                                    pitfalls: notice.pitfalls.map((x) =>
                                      x.id === p.id ? { ...x, wrong: e.target.value } : x
                                    ),
                                  })
                                }
                                placeholder="避免写法"
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 右侧：匿名投票配置 OR 同学要填的字段 + 发布栏 */}
              <div className="lg:col-span-7 space-y-5">
                {collectionMode === 'vote' ? (
                  <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <Vote className="w-4 h-4" /> 投票选项与规则设置
                        </h2>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          可自由选择匿名或实名、是否查谁没投、是否防跟风隐藏实时票数
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setVoteConfig((v) => ({
                            ...v,
                            options: [...v.options, `选项 ${v.options.length + 1}`],
                          }))
                        }
                        className="apple-tap px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> 添加选项
                      </button>
                    </div>

                    <div className="space-y-2">
                      {voteConfig.options.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-xs">
                          <span className="w-5 font-mono text-slate-400">{idx + 1}</span>
                          <input
                            value={opt}
                            onChange={(e) =>
                              setVoteConfig((v) => ({
                                ...v,
                                options: v.options.map((o, i) => (i === idx ? e.target.value : o)),
                              }))
                            }
                            placeholder={`候选项 ${idx + 1}`}
                            className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white font-medium"
                          />
                          {voteConfig.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setVoteConfig((v) => ({
                                  ...v,
                                  options: v.options.filter((_, i) => i !== idx),
                                }))
                              }
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* 投票注意事项与自由开关 */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-3 text-xs">
                      <div className="font-semibold text-slate-800">投票隐私与防作弊设置（注意事项）</div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">单选 / 多选</label>
                          <select
                            value={voteConfig.maxSelect}
                            onChange={(e) =>
                              setVoteConfig((v) => ({ ...v, maxSelect: Number(e.target.value) }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                          >
                            <option value={1}>单选（限投 1 项）</option>
                            <option value={2}>多选（最多选 2 项）</option>
                            <option value={3}>多选（最多选 3 项）</option>
                            <option value={5}>多选（最多选 5 项）</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">是否匿名</label>
                          <select
                            value={voteConfig.anonymous ? 'anon' : 'real'}
                            onChange={(e) =>
                              setVoteConfig((v) => ({
                                ...v,
                                anonymous: e.target.value === 'anon',
                                trackVoters: e.target.value === 'real' ? true : v.trackVoters,
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                          >
                            <option value="anon">匿名投票（发起人也看不到谁投给谁）</option>
                            <option value="real">实名投票（后台可看每人具体选择）</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-2 pt-1">
                        <label className="flex items-start gap-2 cursor-pointer text-slate-700">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={voteConfig.trackVoters}
                            disabled={!voteConfig.anonymous}
                            onChange={(e) =>
                              setVoteConfig((v) => ({
                                ...v,
                                trackVoters: e.target.checked,
                                requireRoster: e.target.checked ? v.requireRoster : false,
                              }))
                            }
                          />
                          <span>
                            <b>需要查看「谁投了 / 谁没投」</b>（投票前填姓名或学号签到，后台实时催投；匿名模式下签到与选票物理分离）
                          </span>
                        </label>

                        {voteConfig.trackVoters && (
                          <label className="flex items-start gap-2 cursor-pointer text-slate-700 pl-5">
                            <input
                              type="checkbox"
                              className="mt-0.5"
                              checked={voteConfig.requireRoster}
                              onChange={(e) =>
                                setVoteConfig((v) => ({ ...v, requireRoster: e.target.checked }))
                              }
                            />
                            <span>
                              <b>仅限下方名单内成员投票</b>（一人一票，严防外人或刷票）
                            </span>
                          </label>
                        )}

                        <label className="flex items-start gap-2 cursor-pointer text-slate-700">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={voteConfig.hideLiveResults}
                            onChange={(e) =>
                              setVoteConfig((v) => ({ ...v, hideLiveResults: e.target.checked }))
                            }
                          />
                          <span>
                            <b>投票结束/公布前隐藏实时票数</b>（防止后投的同学看到当前票数产生跟风）
                          </span>
                        </label>
                      </div>
                    </div>

                    {/* 选民名单（仅开启查看谁投没投时展示） */}
                    {voteConfig.trackVoters && (
                      <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">
                            选民名单（用于核验资格 & 实时查看谁没投）
                          </span>
                          <label className="px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                            <Upload className="w-3 h-3" /> 上传名单 (.xlsx/.csv/.txt)
                            <input
                              type="file"
                              accept=".xlsx,.xls,.csv,.txt"
                              onChange={(e) => handleUploadRosterFile(e, false)}
                              className="hidden"
                            />
                          </label>
                        </div>
                        {savedRosters.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {savedRosters.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => setRosterText(r.members.join('\n'))}
                                className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                              >
                                套用 {r.name} ({r.members.length}人)
                              </button>
                            ))}
                          </div>
                        )}
                        <textarea
                          value={rosterText}
                          onChange={(e) => setRosterText(e.target.value)}
                          rows={2}
                          placeholder="粘贴全班有投票权的姓名或学号（空格或换行隔开）..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50"
                        />
                      </div>
                    )}
                  </div>
                ) : collectionMode === 'chain' ? (
                  <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5 text-xs">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <ListOrdered className="w-4 h-4" /> 群接龙设置
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        同学点开 5 秒完成「+1 接龙」，绝不会误删别人、不会乱编号，还可一键导出 Excel 或微信接龙文案
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          接龙附带填写项（如：去向/备注/学号）
                        </label>
                        <input
                          value={chainConfig.noteLabel}
                          onChange={(e) =>
                            setChainConfig((c) => ({ ...c, noteLabel: e.target.value }))
                          }
                          placeholder="留空则只需填姓名接龙"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          接龙填写示例
                        </label>
                        <input
                          value={chainConfig.exampleText}
                          onChange={(e) =>
                            setChainConfig((c) => ({ ...c, exampleText: e.target.value }))
                          }
                          placeholder="例：张三 · 已确认参加"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                        <input
                          type="checkbox"
                          checked={chainConfig.noteRequired}
                          onChange={(e) =>
                            setChainConfig((c) => ({ ...c, noteRequired: e.target.checked }))
                          }
                        />
                        附带填写项设为必填
                      </label>
                      <br />
                      <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                        <input
                          type="checkbox"
                          checked={chainConfig.showPublicList}
                          onChange={(e) =>
                            setChainConfig((c) => ({ ...c, showPublicList: e.target.checked }))
                          }
                        />
                        允许同学看到当前已接龙名单（像微信接龙一样实时递增）
                      </label>
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">
                          全班名单（可选，用于实时看谁还没接龙）
                        </span>
                        <label className="px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3" /> 上传名单
                          <input
                            type="file"
                            accept=".xlsx,.xls,.csv,.txt"
                            onChange={(e) => handleUploadRosterFile(e, false)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <textarea
                        value={rosterText}
                        onChange={(e) => setRosterText(e.target.value)}
                        rows={2}
                        placeholder="粘贴全班姓名（空格或换行隔开）"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50"
                      />
                    </div>
                  </div>
                ) : collectionMode === 'schedule' ? (
                  <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <Calendar className="w-4 h-4" /> 候选时间段设置（群约时间）
                        </h2>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          同学勾选所有有空的时段，后台自动高亮「最多人同时有空」的黄金时间
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setScheduleConfig((s) => ({
                            ...s,
                            slots: [...s.slots, `候选时段 ${s.slots.length + 1}`],
                          }))
                        }
                        className="apple-tap px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> 添加时段
                      </button>
                    </div>

                    <div className="space-y-2">
                      {scheduleConfig.slots.map((slot, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="w-5 font-mono text-slate-400">{idx + 1}</span>
                          <input
                            value={slot}
                            onChange={(e) =>
                              setScheduleConfig((s) => ({
                                ...s,
                                slots: s.slots.map((x, i) => (i === idx ? e.target.value : x)),
                              }))
                            }
                            placeholder="如：周四 19:00-21:00"
                            className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white font-medium"
                          />
                          {scheduleConfig.slots.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setScheduleConfig((s) => ({
                                  ...s,
                                  slots: s.slots.filter((_, i) => i !== idx),
                                }))
                              }
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">
                          全班名单（可选，用于实时查谁没填时间）
                        </span>
                        <label className="px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3" /> 上传名单
                          <input
                            type="file"
                            accept=".xlsx,.xls,.csv,.txt"
                            onChange={(e) => handleUploadRosterFile(e, false)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <textarea
                        value={rosterText}
                        onChange={(e) => setRosterText(e.target.value)}
                        rows={2}
                        placeholder="粘贴全班姓名（每行一人）"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50"
                      />
                    </div>
                  </div>
                ) : (
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        同学需要填写的项 ({fields.length})
                      </h2>
                      {fieldUndoStack.length > 0 && (
                        <button
                          type="button"
                          onClick={handleUndoFields}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          title="撤销上一步字段修改"
                        >
                          <Undo2 className="w-3 h-3" /> 撤销
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateFieldsWithUndo((prev) => [
                            ...prev,
                            {
                              id: `f_${Date.now()}`,
                              label: '新填写项',
                              type: 'text',
                              required: true,
                              source: 'manual',
                            },
                          ])
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> 文字项
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateFieldsWithUndo((prev) => [
                            ...prev,
                            {
                              id: `img_${Date.now()}`,
                              label: '图片/照片上传',
                              type: 'image',
                              required: true,
                              source: 'manual',
                            },
                          ])
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" /> 图片
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateFieldsWithUndo((prev) => [
                            ...prev,
                            {
                              id: `file_${Date.now()}`,
                              label: '附件上传 (PDF/Word)',
                              type: 'file',
                              required: true,
                              source: 'manual',
                            },
                          ])
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5" /> 文件
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateFieldsWithUndo((prev) => [
                            ...prev,
                            {
                              id: `sig_${Date.now()}`,
                              label: '手写签名',
                              type: 'signature',
                              required: true,
                              source: 'manual',
                            },
                          ])
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <PenTool className="w-3.5 h-3.5" /> 签名
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {fields.map((f, idx) => (
                      <div
                        key={f.id}
                        draggable
                        onDragStart={() => setDragFieldIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragFieldIdx === null || dragFieldIdx === idx) return;
                          updateFieldsWithUndo((prev) => {
                            const next = [...prev];
                            const [moved] = next.splice(dragFieldIdx, 1);
                            next.splice(idx, 0, moved);
                            return next;
                          });
                          setDragFieldIdx(null);
                        }}
                        onDragEnd={() => setDragFieldIdx(null)}
                        className={`p-3 rounded-2xl bg-slate-50/70 border space-y-2 text-xs transition ${
                          dragFieldIdx === idx
                            ? 'border-slate-900 opacity-60'
                            : 'border-slate-200/70'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing"
                            title="按住拖动调整顺序"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-slate-400 font-mono w-4">{idx + 1}</span>
                          <input
                            value={f.label}
                            onChange={(e) =>
                              setFields((prev) =>
                                prev.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x))
                              )
                            }
                            className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold text-slate-900"
                          />
                          {f.source === 'explicit' && (
                            <span
                              title={f.sourceEvidence || '原文明确要求'}
                              className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-semibold shrink-0"
                            >
                              原文要求
                            </span>
                          )}
                          {f.source === 'inferred' && (
                            <span
                              title={f.sourceEvidence || '系统推测建议，可按需删除'}
                              className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[10px] font-semibold shrink-0"
                            >
                              系统推测
                            </span>
                          )}
                          {f.source === 'template' && (
                            <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-semibold shrink-0">
                              表格列
                            </span>
                          )}
                          <select
                            value={f.type}
                            onChange={(e) =>
                              updateFieldsWithUndo((prev) =>
                                prev.map((x) =>
                                  x.id === f.id
                                    ? {
                                        ...x,
                                        type: e.target.value as FormFieldType,
                                        options:
                                          (e.target.value === 'select' ||
                                            e.target.value === 'checkbox') &&
                                          (!x.options || x.options.length === 0)
                                            ? ['选项1', '选项2']
                                            : x.options,
                                      }
                                    : x
                                )
                              )
                            }
                            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700"
                          >
                            <option value="text">单行文本</option>
                            <option value="textarea">多行文本</option>
                            <option value="number">数字</option>
                            <option value="select">下拉单选</option>
                            <option value="checkbox">多选框</option>
                            <option value="semicolon_list">多人分号 ;</option>
                            <option value="phone">手机号</option>
                            <option value="date">日期</option>
                            <option value="image">图片上传</option>
                            <option value="file">文件上传 (PDF/Word)</option>
                            <option value="signature">手写签名</option>
                          </select>
                          <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={f.required}
                              onChange={(e) =>
                                updateFieldsWithUndo((prev) =>
                                  prev.map((x) =>
                                    x.id === f.id ? { ...x, required: e.target.checked } : x
                                  )
                                )
                              }
                            />
                            必填
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              updateFieldsWithUndo((prev) => prev.filter((x) => x.id !== f.id))
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {(f.type === 'select' || f.type === 'checkbox') && (
                          <div className="pl-7 flex items-center gap-2">
                            <span className="text-[11px] text-slate-500 shrink-0">选项：</span>
                            <input
                              value={(f.options || []).join('、')}
                              onChange={(e) =>
                                setFields((prev) =>
                                  prev.map((x) =>
                                    x.id === f.id
                                      ? {
                                          ...x,
                                          options: e.target.value
                                            .split(/[、,，\n]+/)
                                            .map((s) => s.trim())
                                            .filter(Boolean),
                                        }
                                      : x
                                  )
                                )
                              }
                              placeholder="用顿号隔开，如：选项A、选项B、选项C"
                              className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px]"
                            />
                          </div>
                        )}

                        {/* 发起人可编辑：填写格式条件（显示在同学输入框正下方）+ 一键规范规则 */}
                        {f.type !== 'image' && f.type !== 'file' && f.type !== 'signature' && (
                          <div className="pl-7 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="shrink-0">格式要求：</span>
                            <input
                              value={f.helperText || ''}
                              onChange={(e) =>
                                setFields((prev) =>
                                  prev.map((x) =>
                                    x.id === f.id ? { ...x, helperText: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="填给同学看的格式说明（如：用英文分号 ; 隔开 / 直接填 2026）"
                              className="flex-1 min-w-[160px] px-2.5 py-1 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-800"
                            />
                            {f.type !== 'select' && f.type !== 'checkbox' && f.type !== 'date' && (
                              <select
                                value={f.formatRule || (f.type === 'semicolon_list' ? 'semicolon' : 'none')}
                                onChange={(e) =>
                                  setFields((prev) =>
                                    prev.map((x) =>
                                      x.id === f.id
                                        ? { ...x, formatRule: e.target.value as FormatNormalizeRule }
                                        : x
                                    )
                                  )
                                }
                                title="同学点「一键规范格式」时按此规则自动规整"
                                className="px-2 py-1 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-700"
                              >
                                {(Object.keys(FORMAT_RULE_LABELS) as FormatNormalizeRule[]).map((rk) => (
                                  <option key={rk} value={rk}>
                                    规范：{FORMAT_RULE_LABELS[rk]}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )}

                        {(f.type === 'text' || f.type === 'textarea') && (
                          <div className="pl-7 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>字数上限：</span>
                            <input
                              type="number"
                              min={0}
                              value={f.maxLength || ''}
                              onChange={(e) =>
                                setFields((prev) =>
                                  prev.map((x) =>
                                    x.id === f.id
                                      ? { ...x, maxLength: Math.max(0, Number(e.target.value) || 0) || undefined }
                                      : x
                                  )
                                )
                              }
                              placeholder="不限"
                              className="w-20 px-2 py-0.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                            />
                            {f.sourceEvidence && (
                              <span className="text-[10px] text-slate-400 truncate max-w-[260px]">
                                依据：{f.sourceEvidence}
                              </span>
                            )}
                          </div>
                        )}

                        {(() => {
                          const selectParents = fields.filter(
                            (p) => p.id !== f.id && p.type === 'select' && (p.options?.length || 0) > 0
                          );
                          if (selectParents.length === 0) return null;
                          const chosenParent = selectParents.find((p) => p.id === f.showWhen?.fieldId);
                          return (
                            <div className="pl-7 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              <span>关联显隐：</span>
                              <select
                                value={f.showWhen?.fieldId || ''}
                                onChange={(e) => {
                                  const pid = e.target.value;
                                  const parent = selectParents.find((p) => p.id === pid);
                                  setFields((prev) =>
                                    prev.map((x) =>
                                      x.id === f.id
                                        ? {
                                            ...x,
                                            showWhen: pid
                                              ? { fieldId: pid, equals: parent?.options?.[0] || '' }
                                              : undefined,
                                          }
                                        : x
                                    )
                                  );
                                }}
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-700"
                              >
                                <option value="">始终显示</option>
                                {selectParents.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    当「{p.label}」等于...
                                  </option>
                                ))}
                              </select>
                              {chosenParent && (
                                <select
                                  value={f.showWhen?.equals || ''}
                                  onChange={(e) =>
                                    setFields((prev) =>
                                      prev.map((x) =>
                                        x.id === f.id && x.showWhen
                                          ? { ...x, showWhen: { ...x.showWhen, equals: e.target.value } }
                                          : x
                                      )
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-800 font-medium"
                                >
                                  {(chosenParent.options || []).map((o) => (
                                    <option key={o} value={o}>
                                      {o}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    ))}
                  </div>

                  {/* 可折叠高级设置（班级花名册 / 到期锁单 / 图片命名） */}
                  <div className="pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedBox((v) => !v)}
                      className="w-full flex items-center justify-between text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      <span>更多设置：导入全班名单（实时查未交）/ 到期自动锁单</span>
                      {showAdvancedBox ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    {showAdvancedBox && (
                      <div className="mt-4 space-y-3.5 text-xs">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">全班名单</span>
                            <div className="flex items-center gap-2">
                              <label className="text-[11px] font-semibold text-slate-700 underline cursor-pointer">
                                上传名单 (.xlsx/.csv/.txt)
                                <input
                                  type="file"
                                  accept=".xlsx,.xls,.csv,.txt"
                                  onChange={(e) => handleUploadRosterFile(e, false)}
                                  className="hidden"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={handleSaveCurrentRosterPreset}
                                className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                              >
                                存为常用
                              </button>
                            </div>
                          </div>
                          {savedRosters.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {savedRosters.map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => setRosterText(r.members.join('\n'))}
                                  className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                >
                                  {r.name} ({r.members.length}人)
                                </button>
                              ))}
                            </div>
                          )}
                          <textarea
                            value={rosterText}
                            onChange={(e) => setRosterText(e.target.value)}
                            rows={2}
                            placeholder="粘贴全班或群内成员姓名（每行一人；带学号后4位请写「张三 0012」以防冒名）"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50"
                          />
                          <div className="space-y-1.5 pt-1.5 text-[11px] text-slate-700">
                            <label className="flex items-start gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                className="mt-0.5"
                                checked={strictIdentity}
                                onChange={(e) => {
                                  setStrictIdentity(e.target.checked);
                                  if (!e.target.checked) setLockDevice(false);
                                }}
                              />
                              <span>
                                <b>① 仅限名单内成员参与（防外人）</b>：扫码需先核验群内姓名（及学号后 4 位），阻止群外人员进入；表格内的姓名、学号等填报内容仍可自由编辑（支持多人组队填报），且允许手机和电脑交替打开。
                              </span>
                            </label>
                            {strictIdentity && (
                              <label className="flex items-start gap-2 cursor-pointer pl-5 text-slate-600">
                                <input
                                  type="checkbox"
                                  className="mt-0.5"
                                  checked={lockDevice}
                                  onChange={(e) => setLockDevice(e.target.checked)}
                                />
                                <span>
                                  <b>② 叠加「一机一人设备锁」（严防代读/代交）</b>：每人限绑 1 台常用手机，禁止他人设备代操作（适合严苛投票/点名；换新手机可在后台一键解绑）。
                                </span>
                              </label>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              到期自动锁单时间
                            </label>
                            <input
                              type="datetime-local"
                              value={deadlineAt}
                              onChange={(e) => setDeadlineAt(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              图片打包命名规则
                            </label>
                            <select
                              value={imageNamingRule}
                              onChange={(e) => setImageNamingRule(e.target.value as ImageNamingRule)}
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white"
                            >
                              <option value="seq_id_name">序号_学号_姓名.jpg</option>
                              <option value="id_name">学号_姓名.jpg</option>
                              <option value="name_only">姓名.jpg</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              报名名额上限（0 表示不限）
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={maxSubmissions || ''}
                              onChange={(e) => setMaxSubmissions(Math.max(0, Number(e.target.value) || 0))}
                              placeholder="如：30（报满自动截止）"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              企微 / 钉钉 / 飞书机器人 Webhook（可选）
                            </label>
                            <input
                              type="url"
                              value={webhookUrl}
                              onChange={(e) => setWebhookUrl(e.target.value)}
                              placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                )}

                {/* 极简发布栏 */}
                <div className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    {globalWorkspace ? (
                      <div className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 text-xs text-emerald-800 font-medium flex items-center justify-between gap-2">
                        <span>
                          已自动绑定全局口令 · 发布后归档至「{globalWorkspace.displayName}」的已发记录
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAuthGate(true)}
                          className="text-emerald-700 hover:text-emerald-950 underline shrink-0 cursor-pointer"
                        >
                          切换
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={adminPasscode}
                        onChange={(e) => setAdminPasscode(e.target.value)}
                        placeholder="设置 6 位以上管理口令（仅你用来看汇总）"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white text-sm font-mono focus:outline-none focus:border-slate-400"
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPhonePreview(true)}
                    className="apple-tap px-4 py-2.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" /> 手机预览
                  </button>
                  <button
                    type="button"
                    onClick={handlePublishOrUpdate}
                    disabled={publishing}
                    className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition disabled:opacity-50 cursor-pointer"
                  >
                    {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
                    {activeTask ? '保存修改' : '发布并生成链接'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== STEP 3：分发与实时汇总 ==================== */}
        {step === 3 && activeTask && (
          <div key="step-3" className="apple-step-enter space-y-6">
            {/* 顶部：链接 + 二维码 */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="flex-1 w-full space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      activeTask.closed ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                  />
                  <h2 className="text-lg font-bold text-slate-900">{activeTask.notice.title}</h2>
                  {activeTask.closed && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-semibold">
                      已停止收集
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-slate-400">同学专属只读填报链接</div>
                    <div className="text-xs font-mono text-slate-700 truncate mt-0.5">
                      {studentUrl}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(studentUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 1800);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedLink ? '已复制' : '复制链接'}
                    </button>
                    <button
                      onClick={() => {
                        const modeTag =
                          activeTask.collectionMode === 'vote'
                            ? '【投票】'
                            : activeTask.collectionMode === 'chain'
                            ? '【接龙】'
                            : activeTask.collectionMode === 'schedule'
                            ? '【约时间】'
                            : '【通知】';
                        const post = [
                          `${modeTag}${activeTask.notice.title}`,
                          activeTask.notice.deadline ? `截止时间：${activeTask.notice.deadline}` : '',
                          activeTask.notice.scopeSummary ? `要点：${activeTask.notice.scopeSummary}` : '',
                          activeTask.maxSubmissions ? `名额上限：${activeTask.maxSubmissions} 人` : '',
                          `点此进入：${studentUrl}`,
                        ]
                          .filter(Boolean)
                          .join('\n');
                        navigator.clipboard?.writeText(post);
                        setCopiedGroupPost(true);
                        setTimeout(() => setCopiedGroupPost(false), 2000);
                      }}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedGroupPost ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                      {copiedGroupPost ? '已复制群发话术' : '复制群发话术'}
                    </button>
                    <a
                      href={studentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> 预览
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowShareCard(true)}
                    className="apple-tap px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" /> 生成群发小卡片
                  </button>
                  <button
                    onClick={() => {
                      const memo = `通知：${activeTask.notice.title}\n任务编号：${activeTask.id}\n同学链接：${studentUrl}`;
                      navigator.clipboard?.writeText(memo);
                      setCopiedMemo(true);
                      setTimeout(() => setCopiedMemo(false), 2000);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedMemo ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedMemo ? '已复制备忘' : `任务号 ${activeTask.id}`}
                  </button>
                  <button
                    onClick={handleOpenDeadlineModal}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    title="自由调整或延期截止时间，原同学链接自动同步更新"
                  >
                    <Clock className="w-3.5 h-3.5" /> 调整截止时间
                  </button>
                  <button
                    onClick={handleToggleCloseTask}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      activeTask.closed
                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                    }`}
                  >
                    {activeTask.closed ? (
                      <>
                        <PlayCircle className="w-3.5 h-3.5" /> 恢复收集
                      </>
                    ) : (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" /> 停止收集
                      </>
                    )}
                  </button>
                  <button
                    onClick={handleDuplicateAsNewTask}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    title="复用本任务的字段与名单，5秒再发一次新任务"
                  >
                    <CopyPlus className="w-3.5 h-3.5" /> 复用为新任务
                  </button>
                  <button
                    onClick={() => setStep(2)}
                    className="px-3.5 py-2 rounded-xl text-slate-500 hover:text-slate-900 text-xs font-medium cursor-pointer"
                  >
                    修改内容
                  </button>
                  <button
                    onClick={handleDeleteCurrentTask}
                    className="px-3 py-2 rounded-xl text-slate-400 hover:text-rose-600 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    title="彻底删除此任务及数据"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 删除
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center shrink-0">
                {qrCodeUrl ? (
                  <img
                    src={qrCodeUrl}
                    alt="扫码填报"
                    className="w-32 h-32 rounded-2xl border border-slate-200 p-1.5 bg-white"
                  />
                ) : (
                  <div className="w-32 h-32 rounded-2xl bg-slate-100 animate-pulse" />
                )}
                <span className="text-[11px] text-slate-400 mt-1.5">微信扫码填报</span>
              </div>
            </div>

            {/* 实时全班点名与已读/未读监控卡（IBM Carbon 栅格 + Apple HIG 指标卡） */}
            <div className="ds-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-[10px] bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="ds-heading">全班已读与提交监控</h3>
                    <p className="ds-caption">
                      {liveRoster.length > 0
                        ? `实时同步 · 累计浏览 ${totalViews} 人次`
                        : `实名已读 ${readReceipts.length} 人 · 浏览 ${totalViews} 人次（导入全班名单可自动核对谁未读/未交）`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRosterDraftText(rosterText);
                      setShowRosterEditor(true);
                      if (activeTask && adminPasscode.trim()) {
                        fetchAdminBindings(activeTask.id, adminPasscode.trim())
                          .then(setDeviceBindings)
                          .catch(() => {});
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    编辑名单 / 设备锁{activeTask.strictIdentity ? '（已开）' : ''}
                  </button>
                  <label className="px-3.5 py-1.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {liveRoster.length > 0 ? '更换点名册' : '导入全班名单'}
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv,.txt"
                      onChange={(e) => handleUploadRosterFile(e, true)}
                      className="hidden"
                    />
                  </label>
                  {liveUnread.length > 0 && (
                    <button
                      onClick={() => {
                        const msg = `【未读提醒】《${activeTask.notice.title}》截止时间：${activeTask.notice.deadline}。\n以下 ${liveUnread.length} 位同学尚未查看本通知，请点开确认已读并按要求办理：${liveUnread.join('、')}\n链接：${studentUrl}`;
                        navigator.clipboard?.writeText(msg);
                        setCopiedUnreadChaser(true);
                        setTimeout(() => setCopiedUnreadChaser(false), 2000);
                      }}
                      className="px-3.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedUnreadChaser ? <Check className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {copiedUnreadChaser ? '已复制未读提醒' : '复制未读提醒'}
                    </button>
                  )}
                  {liveMissing.length > 0 && (
                    <button
                      onClick={() => {
                        const msg = `【提醒】《${activeTask.notice.title}》截止时间：${activeTask.notice.deadline}。\n以下 ${liveMissing.length} 位同学尚未提交，请尽快填报：${liveMissing.join('、')}\n链接：${studentUrl}`;
                        navigator.clipboard?.writeText(msg);
                        setCopiedChaser(true);
                        setTimeout(() => setCopiedChaser(false), 2000);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedChaser ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedChaser ? '已复制催交名单' : '复制催交名单'}
                    </button>
                  )}
                </div>
              </div>

              {/* 无名单时也直接展示已实名确认已读的同学列表 */}
              {liveRoster.length === 0 && readReceipts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {readReceipts.map((r) => (
                    <span
                      key={r.id}
                      className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 text-xs font-medium"
                    >
                      {r.name}
                      <span className="text-[10px] text-sky-600/80 ml-1">
                        {r.readAt.match(/(\d{1,2}:\d{2})/)?.[1] || r.readAt}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {liveRoster.length > 0 && (
                <>
                  {/* IBM Carbon + Apple HIG 4列结构化 KPI 指标带（tabular-nums 像素级对齐） */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="ds-kpi-tile">
                      <div className="ds-caption font-medium">应交人数</div>
                      <div className="ds-kpi-value text-[#1D1D1F] mt-1">
                        {liveRoster.length}
                        <span className="text-xs font-medium text-slate-400 ml-1">人</span>
                      </div>
                    </div>
                    <div className="ds-kpi-tile">
                      <div className="flex items-center justify-between">
                        <span className="ds-caption font-medium">已交 / 确认</span>
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-md tabular-nums">
                          {livePct}%
                        </span>
                      </div>
                      <div className="ds-kpi-value text-emerald-700 mt-1">
                        {liveSubmitted.length}
                        {liveNotApplicable.length > 0 && (
                          <span className="text-xs font-semibold text-teal-600 ml-1.5">
                            +{liveNotApplicable.length} 无需
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="ds-kpi-tile">
                      <div className="ds-caption font-medium">已读确认</div>
                      <div className="ds-kpi-value text-sky-700 mt-1">
                        {liveRead.length}
                        <span className="text-xs font-medium text-slate-400 ml-1">人</span>
                      </div>
                    </div>
                    <div className="ds-kpi-tile">
                      <div className="ds-caption font-medium">尚未查看</div>
                      <div className={`ds-kpi-value mt-1 ${liveUnread.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {liveUnread.length}
                        <span className="text-xs font-medium text-slate-400 ml-1">人</span>
                      </div>
                    </div>
                  </div>

                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-900 transition-all duration-500"
                      style={{ width: `${livePct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setRosterTab('unread')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        rosterTab === 'unread'
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      未读名单 ({liveUnread.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterTab('read_not_sub')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        rosterTab === 'read_not_sub'
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      已读未交 ({liveReadNotSub.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterTab('missing')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        rosterTab === 'missing'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      全部未交 ({liveMissing.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterTab('not_applicable')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        rosterTab === 'not_applicable'
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      无需填报 ({liveNotApplicable.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterTab('read')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        rosterTab === 'read'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      已读名单 ({liveRead.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterTab('submitted')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        rosterTab === 'submitted'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      已交名单 ({liveSubmitted.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterTab('anomaly')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        rosterTab === 'anomaly'
                          ? 'bg-amber-700 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      异常/待补填 ({anomalySubmissions.length})
                    </button>
                  </div>

                  {rosterTab === 'unread' ? (
                    liveUnread.length === 0 ? (
                      <div className="text-xs font-medium text-emerald-700">
                        全班 {liveRoster.length} 位同学已全部阅读本通知！
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {liveUnread.map((name, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-medium"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    )
                  ) : rosterTab === 'read_not_sub' ? (
                    liveReadNotSub.length === 0 ? (
                      <div className="text-xs text-emerald-700">没有“看了还没交”的同学。</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {liveReadNotSub.map((name, i) => {
                          const t = readTimeByName(name);
                          return (
                            <span
                              key={i}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-medium"
                            >
                              {name}
                              {t && <span className="text-[10px] text-amber-600/80 ml-1">{t}已读</span>}
                            </span>
                          );
                        })}
                      </div>
                    )
                  ) : rosterTab === 'not_applicable' ? (
                    liveNotApplicable.length === 0 ? (
                      <div className="text-xs text-slate-400">暂无标记「不符合条件·无需填报」的同学</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {liveNotApplicable.map((name, i) => {
                          const t = readTimeByName(name);
                          return (
                            <span
                              key={i}
                              className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 text-xs font-medium"
                            >
                              {name}
                              <span className="text-[10px] text-teal-600/80 ml-1">
                                {t ? `${t} 已读·无需填` : '已读·无需填'}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    )
                  ) : rosterTab === 'read' ? (
                    liveRead.length === 0 ? (
                      <div className="text-xs text-slate-400">暂无已读记录</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {liveRead.map((name, i) => {
                          const t = readTimeByName(name);
                          return (
                            <span
                              key={i}
                              className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 text-xs font-medium"
                            >
                              {name}
                              {t && <span className="text-[10px] text-sky-600/80 ml-1">{t}</span>}
                            </span>
                          );
                        })}
                      </div>
                    )
                  ) : rosterTab === 'missing' ? (
                    liveMissing.length === 0 ? (
                      <div className="text-xs font-medium text-emerald-700">
                        全班 {liveRoster.length} 位同学已全部提交完成。
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {liveMissing.map((name, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-medium"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    )
                  ) : rosterTab === 'submitted' ? (
                    liveSubmitted.length === 0 ? (
                      <div className="text-xs text-slate-400">暂无已交人员</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {liveSubmitted.map((name, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    )
                  ) : anomalySubmissions.length === 0 ? (
                    <div className="text-xs text-emerald-700">当前无缺漏必填项或异常占位符的提交记录。</div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {anomalySubmissions.map((sub, i) => {
                        const nameF = fields.find((f) => /姓名/.test(f.label));
                        const who = (nameF && sub.values[nameF.id]) || `第 ${i + 1} 条提交`;
                        return (
                          <span
                            key={sub.id}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-medium"
                          >
                            {who}（必填项不完整，可在下方表格点击直接修正）
                          </span>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 实时汇总明细卡 OR 匿名投票实时计票看板 */}
            {activeTask.collectionMode === 'vote' && activeTask.voteConfig ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      {activeTask.voteConfig.anonymous !== false ? '匿名计票结果' : '实名计票结果'}（共 {voteTally?.totalBallots ?? 0} 票）
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {activeTask.voteConfig.anonymous !== false
                        ? '选票与身份物理隔离 · 绝对匿名'
                        : '实名表决模式 · 下方可见明细'}
                    </span>
                    <button
                      onClick={() => handleRefreshSubmissions()}
                      disabled={refreshing}
                      className="text-slate-400 hover:text-slate-900 cursor-pointer"
                      title="立即刷新"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeTask.voteConfig.hideLiveResults && (
                      <button
                        onClick={async () => {
                          const nextPublished = !activeTask.voteConfig?.resultsPublished;
                          const updated = await updateTask(activeTask.id, adminPasscode.trim(), {
                            voteConfig: { ...activeTask.voteConfig!, resultsPublished: nextPublished },
                          });
                          setActiveTask(updated);
                          setStatusNote(
                            nextPublished ? '已向全体同学公开最终计票结果' : '已重新隐藏实时票数（防跟风）'
                          );
                        }}
                        className="apple-tap px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {activeTask.voteConfig.resultsPublished ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" /> 隐藏学生端票数
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" /> 向学生公布结果
                          </>
                        )}
                      </button>
                    )}

                    <button
                      onClick={() => {
                        const rows = (activeTask.voteConfig?.options || []).map((opt, idx) => ({
                          id: `v_${idx}`,
                          noticeId: activeTask.id,
                          submittedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
                          values: {
                            opt,
                            cnt: String(voteTally?.counts?.[opt] || 0),
                            pct:
                              (voteTally?.totalBallots || 0) > 0
                                ? `${Math.round(((voteTally?.counts?.[opt] || 0) / voteTally!.totalBallots) * 100)}%`
                                : '0%',
                          },
                          images: {},
                        }));
                        exportSummaryExcel(
                          [
                            { id: 'opt', label: '候选项', type: 'text', required: true },
                            { id: 'cnt', label: '得票数', type: 'text', required: true },
                            { id: 'pct', label: '占比', type: 'text', required: true },
                          ],
                          rows,
                          `${activeTask.notice.title}_匿名计票结果`
                        );
                      }}
                      className="apple-tap px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> 导出计票 Excel
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {(activeTask.voteConfig.options || []).map((opt) => {
                    const count = voteTally?.counts?.[opt] || 0;
                    const total = voteTally?.totalBallots || 0;
                    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                    return (
                      <div key={opt} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">{opt}</span>
                          <span className="font-mono text-slate-500">
                            {count} 票 ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-slate-900 rounded-full transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {/* 仅实名投票模式下展示每人明细 */}
                {activeTask.voteConfig.anonymous === false &&
                  voteTally?.namedBallots &&
                  voteTally.namedBallots.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 space-y-2">
                      <div className="text-xs font-semibold text-slate-500">实名投票明细</div>
                      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden text-xs">
                        {voteTally.namedBallots.map((b, i) => (
                          <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-2 bg-white">
                            <span className="font-semibold text-slate-800">{b.voterName}</span>
                            <span className="text-slate-600">{b.choices.join('、')}</span>
                            <span className="text-[11px] text-slate-400">{b.votedAt}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            ) : activeTask.collectionMode === 'chain' ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      实时接龙名单（共 {chainEntries.length} 人）
                    </h3>
                    <button
                      onClick={() => handleRefreshSubmissions()}
                      disabled={refreshing}
                      className="text-slate-400 hover:text-slate-900 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        const txt = [
                          `#接龙 ${activeTask.notice.title}`,
                          ...chainEntries.map((e, i) => `${i + 1}. ${e.name}${e.note ? ` ${e.note}` : ''}`),
                        ].join('\n');
                        navigator.clipboard?.writeText(txt);
                        setCopiedChainText(true);
                        setTimeout(() => setCopiedChainText(false), 2000);
                      }}
                      disabled={chainEntries.length === 0}
                      className="apple-tap px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-30 cursor-pointer"
                    >
                      {copiedChainText ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedChainText ? '已复制接龙文案' : '复制微信接龙格式'}
                    </button>
                    <button
                      onClick={() => {
                        const rows = chainEntries.map((e) => ({
                          id: e.id,
                          noticeId: activeTask.id,
                          submittedAt: e.submittedAt,
                          values: { name: e.name, note: e.note },
                          images: {},
                        }));
                        exportSummaryExcel(
                          [
                            { id: 'name', label: '姓名', type: 'text', required: true },
                            {
                              id: 'note',
                              label: activeTask.chainConfig?.noteLabel || '备注',
                              type: 'text',
                              required: false,
                            },
                          ],
                          rows,
                          `${activeTask.notice.title}_接龙名单`
                        );
                      }}
                      disabled={chainEntries.length === 0}
                      className="apple-tap px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-30 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> 导出接龙 Excel
                    </button>
                  </div>
                </div>

                {chainEntries.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    暂无接龙，同学参与后将按顺序实时显示在这里
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden text-xs">
                    {chainEntries.map((e, idx) => (
                      <div key={e.id} className="px-4 py-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/60">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 text-slate-400 font-mono">{idx + 1}.</span>
                          <span className="font-semibold text-slate-900 shrink-0">{e.name}</span>
                          {e.note && <span className="text-slate-600 truncate">{e.note}</span>}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-[11px] text-slate-400">{e.submittedAt}</span>
                          <button
                            onClick={async () => {
                              await deleteAdminChainEntry(activeTask.id, e.id, adminPasscode.trim());
                              setChainEntries((prev) => prev.filter((x) => x.id !== e.id));
                            }}
                            className="text-slate-300 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : activeTask.collectionMode === 'schedule' && activeTask.scheduleConfig ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      群约时间统计（共 {scheduleItems.length} 人已填）
                    </h3>
                    <button
                      onClick={() => handleRefreshSubmissions()}
                      disabled={refreshing}
                      className="text-slate-400 hover:text-slate-900 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      const rows = scheduleItems.map((it) => ({
                        id: it.id,
                        noticeId: activeTask.id,
                        submittedAt: it.submittedAt,
                        values: {
                          name: it.name,
                          slots: it.availableSlots.join('；'),
                        },
                        images: {},
                      }));
                      exportSummaryExcel(
                        [
                          { id: 'name', label: '姓名', type: 'text', required: true },
                          { id: 'slots', label: '有空时段', type: 'text', required: true },
                        ],
                        rows,
                        `${activeTask.notice.title}_群约时间汇总`
                      );
                    }}
                    disabled={scheduleItems.length === 0}
                    className="apple-tap px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-30 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> 导出 Excel
                  </button>
                </div>

                {(() => {
                  const slotStats = activeTask.scheduleConfig.slots.map((slot) => {
                    const who = scheduleItems
                      .filter((it) => it.availableSlots.includes(slot))
                      .map((it) => it.name);
                    return { slot, who, count: who.length };
                  });
                  const maxCount = Math.max(0, ...slotStats.map((s) => s.count));
                  return (
                    <div className="space-y-3">
                      {slotStats.map((st) => {
                        const isBest = maxCount > 0 && st.count === maxCount;
                        const pct =
                          scheduleItems.length > 0
                            ? Math.round((st.count / scheduleItems.length) * 100)
                            : 0;
                        return (
                          <div
                            key={st.slot}
                            className={`p-4 rounded-2xl border space-y-2 ${
                              isBest
                                ? 'border-emerald-300 bg-emerald-50/50'
                                : 'border-slate-200/80 bg-slate-50/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 font-semibold text-slate-900">
                                <span>{st.slot}</span>
                                {isBest && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px]">
                                    最多人有空
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-slate-600">
                                {st.count} 人 ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full bg-slate-200/70 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  isBest ? 'bg-emerald-600' : 'bg-slate-900'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            {st.who.length > 0 && (
                              <div className="text-[11px] text-slate-600">
                                有空：{st.who.join('、')}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {scheduleItems.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="text-xs font-semibold text-slate-500">已填明细</div>
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden text-xs">
                      {scheduleItems.map((it) => (
                        <div
                          key={it.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 mr-2">{it.name}</span>
                            <span className="text-slate-500">{it.availableSlots.join(' · ')}</span>
                          </div>
                          <button
                            onClick={async () => {
                              await deleteAdminScheduleItem(activeTask.id, it.id, adminPasscode.trim());
                              setScheduleItems((prev) => prev.filter((x) => x.id !== it.id));
                            }}
                            className="text-slate-300 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    已提交汇总 ({submissions.length})
                  </h3>

                  <button
                    onClick={() => setAutoPoll((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        autoPoll ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'
                      }`}
                    />
                    {autoPoll ? `实时同步${lastSyncedAt ? ` · ${lastSyncedAt}` : ''}` : '已暂停同步'}
                  </button>

                  <button
                    onClick={() => handleRefreshSubmissions()}
                    disabled={refreshing}
                    className="text-slate-400 hover:text-slate-900 cursor-pointer"
                    title="立即刷新"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  </button>

                  {galleryItems.length > 0 && (
                    <div className="flex bg-slate-100 p-0.5 rounded-lg text-[11px] font-medium">
                      <button
                        onClick={() => setSummaryViewMode('table')}
                        className={`px-2.5 py-1 rounded-md cursor-pointer ${
                          summaryViewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        表格
                      </button>
                      <button
                        onClick={() => setSummaryViewMode('gallery')}
                        className={`px-2.5 py-1 rounded-md cursor-pointer ${
                          summaryViewMode === 'gallery' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        图片 ({galleryItems.length})
                      </button>
                    </div>
                  )}
                </div>

                {/* 导出按钮 */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() =>
                      exportSummaryExcel(
                        fields,
                        submissions,
                        activeTask.notice.title,
                        activeTask.sourceFileName || '汇总表',
                        activeTask.templateXlsxBase64,
                        activeTask.templateHeaderRowIndex
                      )
                    }
                    disabled={submissions.length === 0}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-30 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> 导出 Excel
                  </button>

                  {galleryItems.length > 0 && (
                    <button
                      onClick={() =>
                        exportSummaryZipWithImages(
                          fields,
                          submissions,
                          activeTask.notice.title,
                          activeTask.sourceFileName || '汇总表',
                          imageNamingRule,
                          activeTask.templateXlsxBase64,
                          activeTask.templateHeaderRowIndex
                        )
                      }
                      disabled={submissions.length === 0}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-30 cursor-pointer"
                    >
                      <FolderArchive className="w-3.5 h-3.5" /> 打包图片 ZIP
                    </button>
                  )}

                  <button
                    onClick={() =>
                      exportWordAndAllZip(
                        fields,
                        submissions,
                        activeTask.notice.title,
                        imageNamingRule
                      )
                    }
                    disabled={submissions.length === 0}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-30 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Word 汇总包
                  </button>
                </div>
              </div>

              {submissions.length === 0 ? (
                <div className="py-14 text-center text-xs text-slate-400">
                  暂无提交，同学填报后将自动实时显示在这里
                </div>
              ) : summaryViewMode === 'table' ? (
                <div className="ds-table-wrap">
                  <table className="ds-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        {fields
                          .filter((f) => f.type !== 'image' && f.type !== 'signature' && f.type !== 'file')
                          .map((f) => (
                            <th key={f.id} className="py-3 px-3 font-medium whitespace-nowrap">
                              {f.label}
                            </th>
                          ))}
                        {galleryItems.length > 0 && (
                          <th className="py-3 px-3 font-medium whitespace-nowrap">图片/文件</th>
                        )}
                        <th className="py-3 px-3 font-medium whitespace-nowrap">提交时间</th>
                        <th className="py-3 px-3 font-medium" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {submissions.map((sub, idx) => {
                        const allImgs = Object.values(sub.images).flat();
                        return (
                          <tr key={sub.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-3 font-mono text-slate-400">{idx + 1}</td>
                            {fields
                              .filter((f) => f.type !== 'image' && f.type !== 'signature' && f.type !== 'file')
                              .map((f) => {
                                const isEditing =
                                  editingCell?.subId === sub.id && editingCell?.fieldId === f.id;
                                const commitEdit = async () => {
                                  if (!editingCell || !activeTask) return;
                                  const nextVal = editingCell.value.trim();
                                  const oldVal = sub.values[f.id] || '';
                                  setEditingCell(null);
                                  if (nextVal === oldVal) return;
                                  try {
                                    await updateAdminSubmission(
                                      activeTask.id,
                                      sub.id,
                                      { [f.id]: nextVal },
                                      adminPasscode.trim()
                                    );
                                    setSubmissions((prev) =>
                                      prev.map((x) =>
                                        x.id === sub.id
                                          ? { ...x, values: { ...x.values, [f.id]: nextVal } }
                                          : x
                                      )
                                    );
                                  } catch (err) {
                                    alert(err instanceof Error ? err.message : '修改失败');
                                  }
                                };
                                return (
                                  <td
                                    key={f.id}
                                    className="py-2.5 px-3 text-slate-800 max-w-[190px]"
                                    title={isEditing ? '' : `${sub.values[f.id] || ''}（点击直接修改）`}
                                  >
                                    {isEditing ? (
                                      <input
                                        autoFocus
                                        value={editingCell.value}
                                        onChange={(e) =>
                                          setEditingCell({ ...editingCell, value: e.target.value })
                                        }
                                        onBlur={commitEdit}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') commitEdit();
                                          if (e.key === 'Escape') setEditingCell(null);
                                        }}
                                        className="w-full min-w-[90px] px-2 py-1 rounded-lg border border-slate-900 bg-white text-xs text-slate-900 focus:outline-none"
                                      />
                                    ) : (
                                      <div
                                        onClick={() =>
                                          setEditingCell({
                                            subId: sub.id,
                                            fieldId: f.id,
                                            value: sub.values[f.id] || '',
                                          })
                                        }
                                        className="group flex items-center gap-1 cursor-pointer hover:text-slate-950"
                                      >
                                        <span className="truncate">{sub.values[f.id] || '—'}</span>
                                        <Pencil className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 shrink-0 transition" />
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            {galleryItems.length > 0 && (
                              <td className="py-3 px-3">
                                {allImgs.length > 0 ? (
                                  <div className="flex items-center gap-1">
                                    {allImgs.slice(0, 3).map((im, i) =>
                                      im.dataUrl.startsWith('data:image/') ? (
                                        <img
                                          key={i}
                                          src={im.dataUrl}
                                          alt={im.name}
                                          onClick={() =>
                                            setPreviewImg({ url: im.dataUrl, title: im.name })
                                          }
                                          className="w-7 h-7 rounded-lg object-cover border border-slate-200 cursor-zoom-in"
                                        />
                                      ) : (
                                        <a
                                          key={i}
                                          href={im.dataUrl}
                                          download={im.name}
                                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] font-medium text-slate-700 inline-flex items-center gap-1 max-w-[110px] truncate"
                                          title={`点击下载 ${im.name}`}
                                        >
                                          <Paperclip className="w-3 h-3 shrink-0" />
                                          <span className="truncate">{im.name}</span>
                                        </a>
                                      )
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            )}
                            <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                              {sub.submittedAt}
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleReviewSubmission(sub, 'approved')}
                                  title="标记为已审核通过"
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer ${
                                    sub.reviewStatus === 'approved'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-slate-100 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700'
                                  }`}
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  {sub.reviewStatus === 'approved' ? '已审' : '通过'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReviewSubmission(sub, 'rejected')}
                                  title={sub.reviewNote ? `退回原因：${sub.reviewNote}` : '退回补填并复制提醒文案'}
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer ${
                                    sub.reviewStatus === 'rejected'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-500 hover:bg-amber-50 hover:text-amber-800'
                                  }`}
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {sub.reviewStatus === 'rejected' ? '待补' : '退回'}
                                </button>
                                <button
                                  onClick={() => handleDeleteSub(sub.id)}
                                  className="text-slate-300 hover:text-rose-600 cursor-pointer ml-1"
                                  title="删除该条记录"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                  {galleryItems.map((item) => (
                    <div
                      key={item.key}
                      onClick={() =>
                        setPreviewImg({ url: item.dataUrl, title: `${item.who} · ${item.fieldLabel}` })
                      }
                      className="rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-50 cursor-zoom-in hover:shadow-sm transition"
                    >
                      <div className="aspect-square bg-slate-100 overflow-hidden">
                        <img src={item.dataUrl} alt={item.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="p-2.5">
                        <div className="text-xs font-semibold text-slate-800 truncate">{item.who}</div>
                        <div className="text-[10px] text-slate-400 truncate">{item.fieldLabel}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}
          </div>
        )}
      </main>

      {/* 微信群高颜值通知邀请小卡片弹窗 */}
      {activeTask && (
        <ShareCardModal
          open={showShareCard}
          task={activeTask}
          qrCodeUrl={qrCodeUrl}
          studentUrl={studentUrl}
          onClose={() => setShowShareCard(false)}
        />
      )}

      {/* 自由调整截止时间弹窗（原地同步原链接，无需重新发送链接） */}
      {showDeadlineModal && activeTask && (
        <div className="apple-backdrop-in fixed inset-0 bg-slate-950/45 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="apple-modal-in bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">自由调整 / 延长截止时间</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  保存后同学们手里的原链接与二维码会自动同步新时间，无需重发链接
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDeadlineModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1.5">快捷顺延：</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '+2 小时', hours: 2 },
                    { label: '+6 小时', hours: 6 },
                    { label: '+12 小时', hours: 12 },
                    { label: '+24 小时', hours: 24 },
                    { label: '+3 天', hours: 72 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => handleShiftDeadlineHours(opt.hours)}
                      className="apple-tap px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 font-semibold transition cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  或自由指定精确截止时间（年月日时分）：
                </label>
                <input
                  type="datetime-local"
                  value={deadlineDraftIso}
                  onChange={(e) => setDeadlineDraftIso(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDeadlineModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingDeadline || !deadlineDraftIso}
                onClick={handleSaveCustomDeadline}
                className="apple-tap px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                {savingDeadline && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                保存并实时同步原链接
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 实时编辑名单（增/删成员、多群组切换）& 一机一人设备锁管理弹窗 */}
      {showRosterEditor && activeTask && (
        <div className="apple-backdrop-in fixed inset-0 bg-slate-950/45 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="apple-modal-in bg-white rounded-3xl max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="shrink-0 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">实时编辑名单与防代填设备锁</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  随时增删改学生或老师名单、切换多班级常用名单，保存后立即同步生效
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRosterEditor(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4 text-xs">
              {savedRosters.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    一键切换常用群组 / 班级名单：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {savedRosters.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRosterDraftText(r.members.join('\n'))}
                        className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 text-[11px] font-medium transition cursor-pointer"
                      >
                        {r.name} ({r.members.length}人)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">
                    当前允许参与与点名的名单（每行一人）
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const members = rosterDraftText
                        .split(/[\r\n,，、;；]+/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (members.length === 0) return;
                      const label = prompt('存为常用群组名单（如：研一班 / 教职工群）：', '新群组名单');
                      if (!label?.trim()) return;
                      const next = [
                        { id: `r_${Date.now()}`, name: label.trim(), members },
                        ...savedRosters.filter((x) => x.name !== label.trim()),
                      ].slice(0, 12);
                      setSavedRosters(next);
                      persistSavedRosters(next);
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-900 underline cursor-pointer"
                  >
                    存为常用群组
                  </button>
                </div>
                <textarea
                  value={rosterDraftText}
                  onChange={(e) => setRosterDraftText(e.target.value)}
                  rows={7}
                  placeholder={'每行一人，例如：\n张三 0012\n李四 0018\n王老师'}
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 focus:bg-white font-mono text-xs leading-relaxed focus:outline-none focus:border-slate-400"
                />
                <div className="text-[11px] text-slate-400">
                  提示：名字后加空格写学号后 4 位（如 `张三 0012`）即可开启学号核验；老师群不写学号则直接按姓名+设备锁核验。
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5 text-slate-700">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={strictIdentity}
                    onChange={(e) => {
                      setStrictIdentity(e.target.checked);
                      if (!e.target.checked) setLockDevice(false);
                    }}
                  />
                  <span>
                    <b>① 仅限上述名单内成员参与（防外人）</b>
                    <span className="block text-[11px] text-slate-500 mt-0.5">
                      外人不可进入；群内成员完成门禁核验后，表格内的姓名、学号等填报项仍可自由编辑（支持多人参赛），允许本人在手机与电脑交替打开。
                    </span>
                  </span>
                </label>

                {strictIdentity && (
                  <label className="flex items-start gap-2 cursor-pointer pl-5 pt-1 border-t border-slate-200/60">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={lockDevice}
                      onChange={(e) => setLockDevice(e.target.checked)}
                    />
                    <span>
                      <b>② 开启「一机一人设备锁」（严防室友代读/代交）</b>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        每人仅限绑定 1 台手机，禁止他人手机代填或同手机切号；关闭此项即可恢复手机+电脑交替使用。
                      </span>
                    </span>
                  </label>
                )}
              </div>

              {deviceBindings.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="font-semibold text-slate-700">
                    已绑定手机的成员 ({deviceBindings.length} 人 · 换新手机可点解绑)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {deviceBindings.map((b) => (
                      <span
                        key={b.name}
                        className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 text-[11px] inline-flex items-center gap-1.5"
                      >
                        <span className="font-semibold">{b.name}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await unbindAdminMember(activeTask.id, b.name, adminPasscode.trim());
                            setDeviceBindings((prev) => prev.filter((x) => x.name !== b.name));
                            setStatusNote(`已重置「${b.name}」的设备绑定，现可用新手机重新核验`);
                          }}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          解绑
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRosterEditor(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-200/60 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingRoster}
                onClick={async () => {
                  setSavingRoster(true);
                  try {
                    const nextRoster = rosterDraftText
                      .split(/[\r\n,，、;；]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const updated = await updateTask(activeTask.id, adminPasscode.trim(), {
                      roster: nextRoster,
                      strictIdentity,
                      lockDevice: strictIdentity ? lockDevice : false,
                    });
                    setActiveTask(updated);
                    setRosterText(nextRoster.join('\n'));
                    setShowRosterEditor(false);
                    setStatusNote(`名单与防代填设置已实时更新（当前名单共 ${nextRoster.length} 人）`);
                  } catch (err) {
                    alert(err instanceof Error ? err.message : '保存失败');
                  } finally {
                    setSavingRoster(false);
                  }
                }}
                className="apple-tap px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingRoster && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                保存并实时生效
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 新/老发起人身份引导与全局管理口令登录门禁（右上角支持 × 关闭防误触） */}
      <InitiatorAuthGate
        open={showAuthGate && !showWelcomeRitual}
        onClose={() => setShowAuthGate(false)}
        onAuthenticated={({ passcode, displayName, tasks, isNew }) => {
          const ws = { passcode, displayName };
          saveGlobalWorkspace(ws);
          setGlobalWorkspace(ws);
          setShowAuthGate(false);
          setAdminPasscode(passcode);
          setTaskList(tasks);
          if (displayName && displayName !== '通知发起人') {
            setNotice((prev) =>
              prev.sender === '通知发布老师' ? { ...prev, sender: displayName } : prev
            );
          }
          if (isNew) {
            setStatusNote(`已为你创建专属全局管理口令！以后发布的所有通知都会自动归档到你的名下。`);
          } else {
            setStatusNote(
              tasks.length > 0
                ? `欢迎回来，${displayName}！已为你同步名下全部 ${tasks.length} 条历史通知（点击顶部或右上角「已发记录」即可直接查看）`
                : `欢迎回来，${displayName}！全局管理口令已解锁，可直接新建通知。`
            );
            if (tasks.length > 0) setShowHistoryDrawer(true);
          }
        }}
      />

      {/* 首次访问仪式感开场导览（也可点击顶部「功能导览」随时重温） */}
      <WelcomeRitualModal
        open={showWelcomeRitual}
        onClose={handleCloseWelcome}
        onTryExample={() => {
          setCollectionMode('info');
          setSourceFileName('');
          setImportedFiles([]);
          setTemplateXlsxBase64('');
          setRawText(PRESET_NOTICES[0].rawText);
          setNotice(PRESET_NOTICES[0]);
          setLastParsedRaw(PRESET_NOTICES[0].rawText);
          setDeadlineAt(getPresetDeadlineAt(PRESET_NOTICES[0].id));
          setFields(buildFieldsForMode('info', PRESET_NOTICES[0]));
          setStep(2);
          setStatusNote('已载入示例通知，你可以直接体验「原文对照」和「以同学身份预览（手机视角）」');
        }}
      />

      {/* 发布前手机预览（以同学身份实测，不产生正式提交记录） */}
      {showPhonePreview && (
        <div className="apple-backdrop-in fixed inset-0 bg-slate-950/55 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="apple-modal-in flex flex-col items-center gap-3 max-h-[92vh]">
            <div className="w-[390px] max-w-[94vw] flex items-center justify-between text-white px-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Smartphone className="w-4 h-4" />
                <span>同学手机视角预览（可亲自试填，不入库）</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPhonePreview(false)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="w-[390px] max-w-[94vw] h-[78vh] rounded-[36px] border-[8px] border-slate-900 bg-[#F7F8FA] shadow-2xl overflow-y-auto">
              <StudentTaskPage
                taskId="preview"
                previewTask={{
                  id: 'preview',
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  collectionMode,
                  sourceFileName,
                  notice: { ...notice, rawText: rawText.trim() || notice.rawText },
                  fields,
                  imageNamingRule,
                  deadlineAt,
                  maxSubmissions: maxSubmissions > 0 ? maxSubmissions : undefined,
                  currentCount: 0,
                  voteConfig: collectionMode === 'vote' ? voteConfig : undefined,
                  chainConfig: collectionMode === 'chain' ? chainConfig : undefined,
                  scheduleConfig: collectionMode === 'schedule' ? scheduleConfig : undefined,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 大图预览 */}
      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 bg-slate-950/85 z-50 flex flex-col items-center justify-center p-6 cursor-zoom-out"
        >
          <img src={previewImg.url} alt={previewImg.title} className="max-w-full max-h-[82vh] rounded-2xl" />
          <div className="text-white/80 text-xs mt-3">{previewImg.title}</div>
        </div>
      )}

      {/* 已发记录 & 跨设备查汇总抽屉 */}
      {showHistoryDrawer && (
        <div className="apple-backdrop-in fixed inset-0 bg-slate-950/35 backdrop-blur-md z-50 flex justify-end">
          <div className="apple-drawer-in bg-white w-full max-w-md h-full p-6 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">已发记录 & 跨设备查汇总</h3>
              <button
                onClick={() => setShowHistoryDrawer(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCrossDeviceUnlock}
              className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5"
            >
              <div className="text-xs font-semibold text-slate-700">
                换设备查汇总（粘贴任务号或同学链接 + 管理口令）
              </div>
              <input
                type="text"
                value={crossTaskInput}
                onChange={(e) => setCrossTaskInput(e.target.value)}
                placeholder="任务编号或同学填报链接"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              />
              <div className="flex gap-2">
                <input
                  type="password"
                  value={crossPasscodeInput}
                  onChange={(e) => setCrossPasscodeInput(e.target.value)}
                  placeholder="管理口令"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                />
                <button
                  type="submit"
                  disabled={crossLoading}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shrink-0 cursor-pointer inline-flex items-center gap-1"
                >
                  {crossLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlock className="w-3.5 h-3.5" />}
                  进入
                </button>
              </div>
              {crossError && <div className="text-[11px] text-rose-600">{crossError}</div>}
            </form>

            <div className="text-[11px] font-medium text-slate-400 mt-5 mb-2">本机已发布的通知</div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {taskList.length === 0 ? (
                <div className="text-center text-xs text-slate-400 py-10">暂无记录</div>
              ) : (
                taskList.map((t) => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-2xl border border-slate-200/80 hover:border-slate-400 flex items-center justify-between gap-3 transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{t.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        已交 {t.submissionCount} 人 · 截止 {t.deadline}
                      </div>
                    </div>
                    <button
                      onClick={() => handleQuickOpenTask(t)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 text-xs font-semibold shrink-0 transition cursor-pointer"
                    >
                      查看
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* 个人任务钥匙串备份与恢复（防换设备忘口令） */}
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-500 inline-flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" /> 任务钥匙串（防忘口令）
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const kc = loadKeychain();
                    const count = Object.keys(kc).length;
                    if (count === 0) {
                      alert('当前本机尚未保存任何任务口令');
                      return;
                    }
                    const backup = btoa(unescape(encodeURIComponent(JSON.stringify(kc))));
                    navigator.clipboard?.writeText(backup);
                    setStatusNote(`已复制 ${count} 个任务的钥匙串备份码，可发到微信文件传输助手保存`);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                >
                  备份钥匙串
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const code = prompt('请粘贴之前备份的任务钥匙串码：');
                    if (!code?.trim()) return;
                    try {
                      const parsed = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
                      const merged = { ...loadKeychain(), ...parsed };
                      localStorage.setItem(ADMIN_KEYCHAIN_KEY, JSON.stringify(merged));
                      setStatusNote(`已成功导入钥匙串（共 ${Object.keys(merged).length} 把任务钥匙）`);
                    } catch {
                      alert('钥匙串格式无效，请确认完整复制');
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 hover:border-slate-400 text-slate-600 font-medium cursor-pointer"
                >
                  导入
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 口令解锁弹窗 */}
      {unlockTarget && (
        <div className="apple-backdrop-in fixed inset-0 bg-slate-950/45 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleUnlockTask}
            className="apple-modal-in bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900">输入管理口令</h3>
              <p className="text-xs text-slate-500 mt-1 truncate">{unlockTarget.title}</p>
            </div>
            <input
              type="password"
              autoFocus
              value={unlockInput}
              onChange={(e) => setUnlockInput(e.target.value)}
              placeholder="请输入发布时设置的口令"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-slate-400"
            />
            {unlockError && <div className="text-xs text-rose-600">{unlockError}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnlockTarget(null)}
                className="px-4 py-2 rounded-xl text-slate-500 hover:bg-slate-100 text-xs font-medium cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                进入汇总
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 图片拖入/粘贴后的智能选择弹窗：OCR 识图转文字 OR 专项收图片 */}
      {(pendingImageFile || ocrProgress) && (
        <div className="apple-backdrop-in fixed inset-0 bg-slate-950/45 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="apple-modal-in bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            {ocrProgress ? (
              <div className="space-y-4 py-2 text-center">
                <Loader2 className="w-8 h-8 animate-spin text-slate-900 mx-auto" />
                <div>
                  <div className="text-sm font-bold text-slate-900">{ocrProgress.status}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    浏览器本地离线识别中（首次加载中文模型约需 5-10 秒）
                  </div>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-900 transition-all duration-300"
                    style={{ width: `${ocrProgress.progress}%` }}
                  />
                </div>
              </div>
            ) : (
              pendingImageFile && (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        检测到图片《{pendingImageFile.name || '微信截图'}》
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        请选择你想用这张图片做什么：
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingImageFile(null)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const file = pendingImageFile;
                        setPendingImageFile(null);
                        setOcrProgress({ status: '正在启动本地文字识别...', progress: 10 });
                        try {
                          const text = await recognizeNoticeImage(file, (pct) =>
                            setOcrProgress({
                              status: `正在识别图片文字 (${pct}%)...`,
                              progress: Math.max(10, pct),
                            })
                          );
                          if (!text) {
                            setStatusNote('未在图片中识别到清晰文字，请尝试更清晰的截图');
                          } else {
                            setRawText(text);
                            const autoParsed = parseNoticeLocally(text);
                            const autoFields = extractFieldsFromNoticeText(
                              text,
                              autoParsed.allowedCategories
                            );
                            if (autoFields.length > 0) setFields(autoFields);
                            setNotice({ ...autoParsed, rawText: text, theme: notice.theme });
                            setLastParsedRaw(text);
                            setStatusNote(
                              `已通过本地 OCR 提取图片文字（共 ${text.length} 字），可直接核对并生成填报页`
                            );
                          }
                        } catch (err) {
                          alert(
                            '图片文字识别失败：' + (err instanceof Error ? err.message : String(err))
                          );
                        } finally {
                          setOcrProgress(null);
                        }
                      }}
                      className="apple-tap w-full p-4 rounded-2xl border border-slate-900 bg-slate-900 text-white text-left flex items-center gap-3 cursor-pointer"
                    >
                      <ScanText className="w-5 h-5 shrink-0" />
                      <div>
                        <div className="text-xs font-bold">识别图片中的通知文字（免费本地 OCR）</div>
                        <div className="text-[11px] text-white/75 mt-0.5">
                          把微信长截图 / 纸质红头文件自动转成通知正文与填报项
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const file = pendingImageFile;
                        setPendingImageFile(null);
                        setCollectionMode('images');
                        setSourceFileName(file.name || '微信图片');
                        setFields(buildFieldsForMode('images', notice));
                        setStatusNote(
                          `已接收图片《${file.name || '微信截图'}》，已自动切换为「专项收图片/照片」模式`
                        );
                      }}
                      className="apple-tap w-full p-4 rounded-2xl border border-slate-200 hover:border-slate-400 bg-white text-slate-900 text-left flex items-center gap-3 cursor-pointer"
                    >
                      <ImageIcon className="w-5 h-5 shrink-0 text-slate-600" />
                      <div>
                        <div className="text-xs font-bold">切换为「专项收图片 / 照片」模式</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          向全班同学收集证件照、回执截图等并按学号姓名自动打包
                        </div>
                      </div>
                    </button>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};

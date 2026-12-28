import React, { useEffect, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  FileText,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Wand2,
  Lock,
  Loader2,
  RefreshCw,
  Check,
  X,
  ShieldCheck,
  Vote,
  ListOrdered,
  Calendar,
  Paperclip,
} from 'lucide-react';
import { ChainEntry, NoticeTaskPublic, ScheduleResponse, VoteTally } from '../types/task';
import { FormField, UploadedImageItem } from '../types/form';
import {
  castAnonymousVote,
  checkPublicBinding,
  fetchPublicChain,
  fetchPublicSchedule,
  fetchPublicTask,
  fetchPublicVoteResults,
  joinPublicChain,
  reportPublicRead,
  submitPublicSchedule,
  submitStudentResponse,
  verifyPublicIdentity,
} from '../utils/taskApi';
import { SignaturePad } from '../components/SignaturePad';
import { WanWeiLogo } from '../components/WanWeiLogo';
import { normalizeFieldValue, shouldShowNormalizeButton } from '../utils/formatNormalizer';

interface StudentTaskPageProps {
  taskId: string;
  /** 发布前手机预览模式：传入本地草稿任务，不请求网络、不产生正式提交记录 */
  previewTask?: NoticeTaskPublic;
}

const STUDENT_PROFILE_KEY = 'nv_student_local_profile_v1';

type StudentProfileKey = 'name' | 'sid' | 'phone' | 'college' | 'clazz' | 'grade' | 'dorm' | 'email';

function matchProfileKey(label: string): StudentProfileKey | null {
  if (/^姓名$|学生姓名|本人姓名/.test(label)) return 'name';
  if (/^学号$|学生学号/.test(label)) return 'sid';
  if (/手机|电话|联系方式/.test(label)) return 'phone';
  if (/学院|院系/.test(label)) return 'college';
  if (/班级/.test(label)) return 'clazz';
  if (/年级/.test(label)) return 'grade';
  if (/宿舍|寝室/.test(label)) return 'dorm';
  if (/邮箱|email/i.test(label)) return 'email';
  return null;
}

function loadStudentProfile(): Partial<Record<StudentProfileKey, string>> {
  try {
    return JSON.parse(localStorage.getItem(STUDENT_PROFILE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveStudentProfile(fields: FormField[], values: Record<string, string>) {
  try {
    const prev = loadStudentProfile();
    let changed = false;
    for (const f of fields) {
      const k = matchProfileKey(f.label);
      const v = String(values[f.id] || '').trim();
      if (k && v && !v.includes(';')) {
        prev[k] = v;
        changed = true;
      }
    }
    if (changed) localStorage.setItem(STUDENT_PROFILE_KEY, JSON.stringify(prev));
  } catch {
    // ignore
  }
}

function readRawFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formatSemicolon(raw: string): string {
  return raw
    .trim()
    .split(/[\s,，、；;/|]+/)
    .filter(Boolean)
    .join(';');
}

function readFileAsCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function renderHighlightedRawText(rawText: string) {
  const lines = rawText.split(/\r?\n/);
  const highlightRegex =
    /(\d{4}年\d{1,2}月\d{1,2}日|\d{1,2}月\d{1,2}日(?:（[^）]+）)?\s*(?:上午|下午|晚上)?\s*\d{0,2}[点:：]?\d{0,2}前?|英文分号|不要上报|务必|截止时间|限以下[^：:—\-]*|“无”|填2026)/g;

  return lines.map((line, i) => {
    if (!line.trim()) return <div key={i} className="h-2" />;
    const parts = line.split(highlightRegex);
    return (
      <p key={i} className="leading-relaxed">
        {parts.map((part, idx) =>
          highlightRegex.test(part) ? (
            <mark
              key={idx}
              className="bg-amber-100 text-slate-900 font-semibold px-1 rounded"
            >
              {part}
            </mark>
          ) : (
            <React.Fragment key={idx}>{part}</React.Fragment>
          )
        )}
      </p>
    );
  });
}

export const StudentTaskPage: React.FC<StudentTaskPageProps> = ({ taskId, previewTask }) => {
  const isPreview = Boolean(previewTask);
  const [task, setTask] = useState<NoticeTaskPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [showRawNotice, setShowRawNotice] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formImages, setFormImages] = useState<Record<string, UploadedImageItem[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{ existingSubmittedAt: string } | null>(
    null
  );
  const [receipt, setReceipt] = useState<{
    receiptCode: string;
    submittedAt: string;
    updated?: boolean;
  } | null>(null);

  // 匿名/实名投票状态
  const [voterName, setVoterName] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [selectedVotes, setSelectedVotes] = useState<string[]>([]);
  const [ballotCode, setBallotCode] = useState('');
  const [voteTally, setVoteTally] = useState<VoteTally | null>(null);
  const [voteError, setVoteError] = useState('');

  // 接龙状态
  const [chainEntries, setChainEntries] = useState<ChainEntry[]>([]);
  const [chainTotal, setChainTotal] = useState(0);
  const [chainHidden, setChainHidden] = useState(false);
  const [chainName, setChainName] = useState('');
  const [chainNote, setChainNote] = useState('');
  const [chainError, setChainError] = useState('');
  const [chainJoined, setChainJoined] = useState(false);

  // 群约时间排期状态（借鉴 Framadate）
  const [scheduleItems, setScheduleItems] = useState<ScheduleResponse[]>([]);
  const [scheduleName, setScheduleName] = useState('');
  const [selectedSlots, setSelectedSlots] = useState<string[]>([]);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleSaved, setScheduleSaved] = useState(false);

  // 常用个人信息自动填充标记
  const [autoFilledCount, setAutoFilledCount] = useState(0);
  // 已读回执状态
  const [readerNameInput, setReaderNameInput] = useState('');
  const [readConfirmedName, setReadConfirmedName] = useState('');
  const [readSaving, setReadSaving] = useState(false);
  const [notApplicableReported, setNotApplicableReported] = useState(false);
  const [normalizedFlashId, setNormalizedFlashId] = useState<string>('');

  const handleApplyNormalize = (field: FormField) => {
    const cur = formValues[field.id] || '';
    const fixed = normalizeFieldValue(cur, field);
    setFormValues((p) => ({ ...p, [field.id]: fixed }));
    setNormalizedFlashId(field.id);
    window.setTimeout(() => {
      setNormalizedFlashId((prev) => (prev === field.id ? '' : prev));
    }, 1500);
  };

  // 严格身份核验与一机一人锁状态
  const [verifiedName, setVerifiedName] = useState('');
  const [gateName, setGateName] = useState('');
  const [gateCode, setGateCode] = useState('');
  const [gateError, setGateError] = useState('');
  const [gateLoading, setGateLoading] = useState(false);

  const getDeviceToken = () => {
    try {
      let t = localStorage.getItem('nv_voter_device_token') || '';
      if (!t) {
        t = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem('nv_voter_device_token', t);
      }
      return t;
    } catch {
      return `dev_${Date.now()}`;
    }
  };

  useEffect(() => {
    const hydrateTask = (t: NoticeTaskPublic) => {
      setTask(t);
      const profile = isPreview ? {} : loadStudentProfile();
      const defaults: Record<string, string> = {};
      let filled = 0;
      t.fields.forEach((f) => {
        if (f.defaultValue) {
          defaults[f.id] = f.defaultValue;
        } else {
          const pk = matchProfileKey(f.label);
          if (pk && profile[pk]) {
            defaults[f.id] = profile[pk]!;
            filled++;
          }
        }
      });
      setFormValues(defaults);
      setAutoFilledCount(filled);
      if (profile.name) {
        setVoterName(profile.name);
        setChainName(profile.name);
        setScheduleName(profile.name);
        setReaderNameInput(profile.name);
        setGateName(profile.name);
      }
      if (profile.sid) {
        setVerifyCode(profile.sid.slice(-4));
        setGateCode(profile.sid.slice(-4));
      }
      // 若开启严格身份核验：只读查询后端当前设备绑定状态！
      // 1) 若后端仍绑定着，则免输直通并锁定本人姓名；
      // 2) 若发起人已在后台点过「解绑」，后端返回 bound: false，绝不自动用本地旧姓名重绑，立刻停在核验页允许改绑他人！
      if (!isPreview && t.strictIdentity) {
        const token = getDeviceToken();
        checkPublicBinding(t.id, token)
          .then((cb) => {
            if (cb.bound && cb.matchedName) {
              setVerifiedName(cb.matchedName);
              setReadConfirmedName(cb.matchedName);
              setVoterName(cb.matchedName);
              setChainName(cb.matchedName);
              setScheduleName(cb.matchedName);
              const nameF = t.fields.find((f) => /姓名/.test(f.label));
              if (nameF) {
                setFormValues((prev) => ({ ...prev, [nameF.id]: cb.matchedName! }));
              }
            } else {
              // 未绑定或已被发起人解绑：清空门禁默认旧信息，方便直接改填新成员
              setVerifiedName('');
              setGateName('');
              setGateCode('');
            }
          })
          .catch(() => {});
      }
    };

    if (previewTask) {
      setLoading(false);
      setLoadError('');
      hydrateTask(previewTask);
      return;
    }

    setLoading(true);
    setLoadError('');
    fetchPublicTask(taskId)
      .then((t) => {
        hydrateTask(t);
        if (t.collectionMode === 'vote') {
          fetchPublicVoteResults(t.id).then(setVoteTally).catch(() => {});
        } else if (t.collectionMode === 'chain') {
          fetchPublicChain(t.id)
            .then((c) => {
              setChainEntries(c.entries);
              setChainTotal(c.total);
              setChainHidden(Boolean(c.hidden));
            })
            .catch(() => {});
        } else if (t.collectionMode === 'schedule') {
          fetchPublicSchedule(t.id).then(setScheduleItems).catch(() => {});
        }
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : '加载通知失败');
      })
      .finally(() => setLoading(false));
  }, [taskId, previewTask]);

  // 停留满 2 秒自动上报已读回执（借鉴企业级阅读确认机制：防误点假已读；若本机已记住姓名则全自动实名已读！）
  useEffect(() => {
    if (isPreview || !task) return;
    let clientToken = '';
    try {
      clientToken = localStorage.getItem('nv_voter_device_token') || '';
      if (!clientToken) {
        clientToken = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem('nv_voter_device_token', clientToken);
      }
    } catch {
      // ignore
    }
    const profile = loadStudentProfile();
    const knownName = (profile.name || '').trim();
    const timer = window.setTimeout(() => {
      reportPublicRead(task.id, { readerName: knownName, clientToken }).then((res) => {
        if (res.ok && knownName) setReadConfirmedName(knownName);
      });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [task?.id, isPreview]);

  const handleConfirmRead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    const name = readerNameInput.trim();
    if (!name) return;
    if (isPreview) {
      setReadConfirmedName(name);
      return;
    }
    setReadSaving(true);
    try {
      const clientToken = localStorage.getItem('nv_voter_device_token') || '';
      await reportPublicRead(task.id, { readerName: name, clientToken });
      setReadConfirmedName(name);
      // 同步记住姓名到本机，下次看班长发的新通知自动免点已读
      try {
        const cur = loadStudentProfile();
        localStorage.setItem(STUDENT_PROFILE_KEY, JSON.stringify({ ...cur, name }));
      } catch {
        // ignore
      }
    } finally {
      setReadSaving(false);
    }
  };

  const handleVerifyGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setGateError('');
    if (!gateName.trim()) {
      setGateError('请输入你的真实姓名');
      return;
    }
    if (task.hasVerifyCodes && !gateCode.trim()) {
      setGateError('请输入学号后 4 位 / 校验码');
      return;
    }
    setGateLoading(true);
    try {
      const token = getDeviceToken();
      const res = await verifyPublicIdentity(task.id, {
        name: gateName.trim(),
        verifyCode: gateCode.trim(),
        clientToken: token,
      });
      if (!res.ok) {
        setGateError(res.error);
      } else {
        setVerifiedName(res.matchedName);
        setReadConfirmedName(res.matchedName);
        setVoterName(res.matchedName);
        setChainName(res.matchedName);
        setScheduleName(res.matchedName);
        const nameF = task.fields.find((f) => /姓名/.test(f.label));
        if (nameF) {
          setFormValues((prev) => ({ ...prev, [nameF.id]: res.matchedName }));
        }
        try {
          const cur = loadStudentProfile();
          localStorage.setItem(
            STUDENT_PROFILE_KEY,
            JSON.stringify({
              ...cur,
              name: res.matchedName,
              ...(gateCode.trim() ? { sid: cur.sid || gateCode.trim() } : {}),
            })
          );
        } catch {
          // ignore
        }
      }
    } catch (err) {
      setGateError(err instanceof Error ? err.message : '核验失败，请稍后重试');
    } finally {
      setGateLoading(false);
    }
  };

  const handleConfirmNotApplicable = async (explicitName?: string) => {
    if (!task) return;
    const name = (explicitName || verifiedName || readConfirmedName || readerNameInput).trim();
    if (!name) return;
    if (isPreview) {
      setReadConfirmedName(name);
      setNotApplicableReported(true);
      return;
    }
    setReadSaving(true);
    try {
      await reportPublicRead(task.id, {
        readerName: name,
        clientToken: getDeviceToken(),
        status: 'not_applicable',
        forceStatus: true,
      });
      setReadConfirmedName(name);
      setNotApplicableReported(true);
      try {
        const cur = loadStudentProfile();
        localStorage.setItem(STUDENT_PROFILE_KEY, JSON.stringify({ ...cur, name }));
      } catch {
        // ignore
      }
    } finally {
      setReadSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex flex-col items-center justify-center text-slate-400 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-slate-900" />
        <p className="text-xs font-medium tracking-wide">正在加载通知...</p>
      </div>
    );
  }

  if (loadError || !task) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center p-5">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200/80 p-8 text-center">
          <AlertCircle className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">无法打开该通知</h2>
          <p className="text-xs text-slate-500 mt-1.5">{loadError || '链接无效或已关闭'}</p>
        </div>
      </div>
    );
  }

  // 严格身份核验门禁：仅限本群名单成员 + 一机一人防代读/代交
  if (!isPreview && task.strictIdentity && !verifiedName) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-5">
        <form
          onSubmit={handleVerifyGateSubmit}
          className="apple-modal-in max-w-sm w-full bg-white rounded-3xl border border-slate-200/80 p-7 shadow-[0_12px_40px_rgba(15,23,42,0.06)] space-y-5"
        >
          <div className="text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-900">{task.notice.title}</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              {task.lockDevice
                ? '发起人已开启「仅限名单 + 一机一人设备锁」，首次核验本人身份后即自动记为已读，以后再看新通知免输入直接进。'
                : '发起人已开启「仅限名单内成员参与」，核验本人身份后即可阅读与填报（支持本人在手机和电脑交替打开）。'}
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">真实姓名</label>
              <input
                type="text"
                autoFocus
                value={gateName}
                onChange={(e) => setGateName(e.target.value)}
                placeholder="请输入名单中的真实姓名"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900"
              />
            </div>

            {task.hasVerifyCodes && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  学号后 4 位 / 校验码
                </label>
                <input
                  type="text"
                  value={gateCode}
                  onChange={(e) => setGateCode(e.target.value)}
                  placeholder="防冒名核验，请输入学号后 4 位"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
            )}
          </div>

          {gateError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
              {gateError}
            </div>
          )}

          <button
            type="submit"
            disabled={gateLoading}
            className="apple-tap w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {gateLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            {gateLoading ? '核验中...' : '核验本人身份并进入阅读'}
          </button>

          <div className="text-center text-[11px] text-slate-400">
            {task.lockDevice
              ? '一机一人锁定，禁止他人手机代读或代交'
              : '仅限名单成员进入，支持本人手机与电脑交替使用'}
          </div>
        </form>
      </div>
    );
  }

  const { notice, fields } = task;
  const isClosed = Boolean(task.closed);
  const isExpired =
    isClosed ||
    Boolean(
      task.deadlineAt &&
        !Number.isNaN(Date.parse(task.deadlineAt)) &&
        Date.now() > Date.parse(task.deadlineAt)
    );

  // 计算当前全部图片/附件的编码总字节数，前置拦截超出 5.2MB 云端请求体上限
  const calcTotalAttachmentBytes = (
    imgMap: Record<string, UploadedImageItem[]>,
    extra: UploadedImageItem[] = []
  ) => {
    let total = 0;
    for (const arr of Object.values(imgMap)) {
      for (const it of arr || []) total += (it.dataUrl || '').length;
    }
    for (const it of extra) total += (it.dataUrl || '').length;
    return total;
  };
  const MAX_TOTAL_PAYLOAD_BYTES = 5_200_000;

  const conditionVals = notice.conditions.map((c) => answers[c.id]);
  const hasFailedEligibility = conditionVals.some((v) => v === false);
  const hasConditions = notice.conditions.length > 0;
  const hasPitfalls = notice.pitfalls.length > 0;

  const isFieldVisible = (f: FormField) => {
    if (!f.showWhen || !f.showWhen.fieldId) return true;
    return String(formValues[f.showWhen.fieldId] || '') === f.showWhen.equals;
  };
  const visibleFields = fields.filter(isFieldVisible);
  const isQuotaFull = Boolean(
    task.maxSubmissions &&
      task.maxSubmissions > 0 &&
      typeof task.currentCount === 'number' &&
      task.currentCount >= task.maxSubmissions
  );

  const requiredFields = visibleFields.filter((f) => f.required);
  const completedRequired = requiredFields.filter((f) =>
    f.type === 'image' || f.type === 'signature' || f.type === 'file'
      ? (formImages[f.id]?.length || 0) > 0
      : Boolean(String(formValues[f.id] || '').trim())
  ).length;
  const progressPct =
    requiredFields.length > 0
      ? Math.round((completedRequired / requiredFields.length) * 100)
      : 100;

  const handleFilePick = async (fieldId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: UploadedImageItem[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 4 * 1024 * 1024) {
        alert(`文件《${file.name}》超过 4MB 限制，请压缩后再上传`);
        continue;
      }
      const dataUrl = file.type.startsWith('image/')
        ? await readFileAsCompressedDataUrl(file)
        : await readRawFileAsDataUrl(file);
      if (calcTotalAttachmentBytes(formImages, [...added, { name: file.name, dataUrl }]) > MAX_TOTAL_PAYLOAD_BYTES) {
        alert(`所有附件总大小将超过 5MB 云端上限，已跳过《${file.name}》。请精简附件数量或压缩后再上传。`);
        break;
      }
      added.push({ name: file.name, dataUrl });
    }
    if (added.length > 0) {
      setFormImages((prev) => ({
        ...prev,
        [fieldId]: [...(prev[fieldId] || []), ...added],
      }));
    }
  };

  const handleImagePick = async (fieldId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: UploadedImageItem[] = [];
    for (const file of Array.from(files)) {
      const dataUrl = await readFileAsCompressedDataUrl(file);
      if (calcTotalAttachmentBytes(formImages, [...added, { name: file.name, dataUrl }]) > MAX_TOTAL_PAYLOAD_BYTES) {
        alert(`已上传图片/附件总大小将超过 5MB 上限，请减少数量后再试`);
        break;
      }
      added.push({ name: file.name, dataUrl });
    }
    setFormImages((prev) => ({
      ...prev,
      [fieldId]: [...(prev[fieldId] || []), ...added],
    }));
  };

  const doSubmit = async (overwrite: boolean) => {
    for (const f of visibleFields) {
      const val = String(formValues[f.id] || '').trim();
      if (f.required) {
        if (f.type === 'image' || f.type === 'signature' || f.type === 'file') {
          if (!formImages[f.id] || formImages[f.id].length === 0) {
            alert(`请先完成必填项：${f.label}`);
            return;
          }
        } else if (!val) {
          alert(`请先填写必填项：${f.label}`);
          return;
        }
      }
      if (val && f.maxLength && f.maxLength > 0 && val.length > f.maxLength) {
        alert(`「${f.label}」超过最大字数限制（最多 ${f.maxLength} 字）`);
        return;
      }
      if (val && f.type === 'phone' && !/^[0-9+\-\s]{7,20}$/.test(val)) {
        alert(`「${f.label}」格式不正确，请输入有效手机号或联系电话`);
        return;
      }
      if (val && f.type === 'number' && isNaN(Number(val))) {
        alert(`「${f.label}」请输入有效数字`);
        return;
      }
      if (val && f.pattern) {
        try {
          if (!new RegExp(f.pattern).test(val)) {
            alert(`「${f.label}」格式不符合要求，请核对后再提交`);
            return;
          }
        } catch {
          // ignore invalid regex
        }
      }
    }

    if (calcTotalAttachmentBytes(formImages) > MAX_TOTAL_PAYLOAD_BYTES) {
      alert('当前上传的所有图片/文件总大小超过 5MB 云端上限，请删除部分附件后再提交');
      return;
    }

    if (isPreview) {
      setReceipt({
        receiptCode: 'PREVIEW',
        submittedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      });
      return;
    }

    const cleanedValues: Record<string, string> = {};
    visibleFields.forEach((f) => {
      if (f.type === 'image' || f.type === 'signature' || f.type === 'file') return;
      const raw = formValues[f.id] ?? '';
      cleanedValues[f.id] = f.type === 'semicolon_list' ? formatSemicolon(raw) : raw.trim();
    });

    setSubmitting(true);
    setDuplicatePrompt(null);
    try {
      const res = await submitStudentResponse(
        task.id,
        { values: cleanedValues, images: formImages },
        overwrite,
        getDeviceToken()
      );
      if (res.ok) {
        saveStudentProfile(visibleFields, cleanedValues);
        setReceipt({
          receiptCode: res.receiptCode,
          submittedAt: res.submittedAt,
          updated: res.updated,
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if ('duplicate' in res && res.duplicate) {
        setDuplicatePrompt({ existingSubmittedAt: res.existingSubmittedAt });
      } else if (('expired' in res && res.expired) || ('full' in res && res.full)) {
        alert(res.error);
      }
    } catch (err) {
      alert('提交失败：' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    doSubmit(false);
  };

  const handleCastVote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task?.voteConfig) return;
    setVoteError('');
    const needsIdentity = task.voteConfig.trackVoters !== false || task.voteConfig.anonymous === false;
    if (needsIdentity && !voterName.trim()) {
      setVoteError('请输入你的姓名或学号');
      return;
    }
    if (selectedVotes.length === 0) {
      setVoteError('请至少选择一个候选项');
      return;
    }
    if (calcTotalAttachmentBytes(formImages) > MAX_TOTAL_PAYLOAD_BYTES) {
      alert('当前上传的所有图片/文件总大小超过 5MB 云端上限，请删除部分附件后再提交');
      return;
    }

    if (isPreview) {
      setBallotCode('PREVIEW-VOTE');
      return;
    }
    setSubmitting(true);
    try {
      let clientToken = localStorage.getItem('nv_voter_device_token') || '';
      if (!clientToken) {
        clientToken = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem('nv_voter_device_token', clientToken);
      }
      const res = await castAnonymousVote(task.id, {
        voterName: voterName.trim(),
        verifyCode: verifyCode.trim(),
        choices: selectedVotes,
        clientToken,
      });
      if (!res.ok) {
        setVoteError(res.error);
      } else {
        setBallotCode(res.ballotCode);
        fetchPublicVoteResults(task.id).then(setVoteTally).catch(() => {});
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : '投票失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinChain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setChainError('');
    if (!chainName.trim()) {
      setChainError('请填写你的姓名');
      return;
    }
    if (calcTotalAttachmentBytes(formImages) > MAX_TOTAL_PAYLOAD_BYTES) {
      alert('当前上传的所有图片/文件总大小超过 5MB 云端上限，请删除部分附件后再提交');
      return;
    }

    if (isPreview) {
      setChainJoined(true);
      setChainEntries((prev) => [
        ...prev,
        { id: 'preview', name: chainName.trim(), note: chainNote.trim(), submittedAt: '预览模拟' },
      ]);
      return;
    }
    setSubmitting(true);
    try {
      const res = await joinPublicChain(task.id, {
        name: chainName.trim(),
        note: chainNote.trim(),
        clientToken: getDeviceToken(),
      });
      if (!res.ok) {
        setChainError(res.error);
      } else {
        setChainJoined(true);
        const latest = await fetchPublicChain(task.id);
        setChainEntries(latest.entries);
        setChainTotal(latest.total);
        setChainHidden(Boolean(latest.hidden));
      }
    } catch (err) {
      setChainError(err instanceof Error ? err.message : '接龙失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setScheduleError('');
    if (!scheduleName.trim()) {
      setScheduleError('请填写你的姓名');
      return;
    }
    if (selectedSlots.length === 0) {
      setScheduleError('请至少勾选 1 个你有空的时段');
      return;
    }
    if (calcTotalAttachmentBytes(formImages) > MAX_TOTAL_PAYLOAD_BYTES) {
      alert('当前上传的所有图片/文件总大小超过 5MB 云端上限，请删除部分附件后再提交');
      return;
    }

    if (isPreview) {
      setScheduleSaved(true);
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitPublicSchedule(task.id, {
        name: scheduleName.trim(),
        availableSlots: selectedSlots,
        clientToken: getDeviceToken(),
      });
      if (!res.ok) {
        setScheduleError(res.error);
      } else {
        setScheduleSaved(true);
        const latest = await fetchPublicSchedule(task.id);
        setScheduleItems(latest);
      }
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`${isPreview ? 'bg-[#F7F8FA] py-4 px-3 pb-10' : 'min-h-screen bg-[#F7F8FA] py-8 px-4 pb-20'} text-slate-900`}>
      <div className="apple-step-enter max-w-[540px] mx-auto space-y-5">
        {isPreview && (
          <div className="px-3.5 py-2 rounded-2xl bg-slate-900 text-white text-[11px] font-medium flex items-center justify-between">
            <span>同学视角预览模式</span>
            <span className="text-white/70">试填不会产生正式记录</span>
          </div>
        )}
        {/* 提交成功回执 */}
        {receipt && (
          <div className="bg-white rounded-3xl border border-emerald-200 p-7 text-center shadow-[0_4px_24px_rgba(16,185,129,0.08)] space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <Check className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {receipt.updated ? '已覆盖更新你的提交' : '提交成功'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                信息已自动汇总给 {notice.sender}，无需重复私信或发送表格。
              </p>
            </div>
            <div className="bg-slate-50 rounded-2xl py-3 px-4 text-xs text-slate-600 flex items-center justify-between font-mono">
              <span>回执号 {receipt.receiptCode}</span>
              <span>{receipt.submittedAt}</span>
            </div>
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 transition cursor-pointer"
            >
              返回查看或修改重交
            </button>
          </div>
        )}

        {/* 截止提示 */}
        {isExpired && (
          <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-4 flex items-start gap-3">
            <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <div className="font-semibold">本次收集已截止</div>
              <div className="text-rose-700 mt-0.5">
                截止时间：{task.deadlineAt?.replace('T', ' ')}。如需补交请联系 {notice.sender}。
              </div>
            </div>
          </div>
        )}

        {/* 1. 极简通知头卡 */}
        <header className="bg-white rounded-3xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="h-1.5 bg-slate-900" />
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="font-medium text-slate-600">{notice.sender} 发布</span>
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Lock className="w-3 h-3" /> 原文已锁定
              </span>
            </div>

            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 leading-snug">
                {notice.title}
              </h1>
              {notice.subtitle && (
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{notice.subtitle}</p>
              )}
            </div>

            {/* 截止时间条 */}
            <div className="flex items-center justify-between gap-3 bg-slate-50 rounded-2xl px-4 py-3 border border-slate-100">
              <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-rose-500" /> 截止时间
              </span>
              <span className="text-xs font-bold text-rose-600">{notice.deadline}</span>
            </div>

            {/* 核心要点 */}
            {notice.scopeSummary && (
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50/70 rounded-2xl px-4 py-3 border border-slate-100">
                {notice.scopeSummary}
              </p>
            )}

            {/* 展开完整原文 */}
            {notice.rawText && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowRawNotice((v) => !v)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{showRawNotice ? '收起通知原文' : '查看通知完整原文'}</span>
                  {showRawNotice ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <div className="apple-collapse" data-open={showRawNotice}>
                  <div>
                    <div className="mt-3 p-4 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700 space-y-1">
                      {renderHighlightedRawText(notice.rawText)}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {/* 极简已读回执签收条（本机已记姓名自动已读；首次打开 1 秒确认已读） */}
            <div className="pt-3 mt-1 border-t border-slate-100">
              {readConfirmedName ? (
                <div className="flex items-center justify-between text-[11px] text-emerald-700 bg-emerald-50/70 px-3 py-2 rounded-xl">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    {task.strictIdentity && verifiedName
                      ? task.lockDevice
                        ? `本人身份已锁定并已读 · ${verifiedName}（一机一人）`
                        : `已核验名单身份并已读 · ${verifiedName}`
                      : `已向发起人回执「已读」· ${readConfirmedName}`}
                  </span>
                  {!(task.strictIdentity && verifiedName) && (
                    <button
                      type="button"
                      onClick={() => setReadConfirmedName('')}
                      className="text-emerald-700/70 hover:text-emerald-900 underline cursor-pointer"
                    >
                      切换姓名
                    </button>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleConfirmRead}
                  className="flex items-center gap-2 bg-slate-50/80 border border-slate-200/70 p-1.5 pl-3 rounded-xl"
                >
                  <input
                    type="text"
                    value={readerNameInput}
                    onChange={(e) => setReaderNameInput(e.target.value)}
                    placeholder="输入姓名，确认已读本通知（下次自动已读）"
                    className="flex-1 min-w-0 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={readSaving || !readerNameInput.trim()}
                    className="apple-tap px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0 disabled:opacity-35 cursor-pointer"
                  >
                    {readSaving ? '签收中...' : '确认已读'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </header>

        {/* 2. 资格自查（仅在有条件时显示，无则完全隐藏） */}
        {hasConditions && (
          <section className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">先确认是否需要填写</h2>
              <span className="text-[11px] text-slate-400">按实际情况点选</span>
            </div>

            <div className="space-y-3">
              {notice.conditions.map((c, idx) => {
                const val = answers[c.id];
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl p-3.5 bg-slate-50/80 border border-slate-100 space-y-2.5"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {idx + 1}. {c.question}
                      </div>
                      {c.detail && <div className="text-[11px] text-slate-500 mt-0.5">{c.detail}</div>}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const nextAnswers = { ...answers, [c.id]: true };
                          setAnswers(nextAnswers);
                          // 若此前误点过「不符合」，改回「符合」后若所有已选项都不再为 false，立刻清除「无需填报」状态
                          const stillFailed = notice.conditions.some((item) => nextAnswers[item.id] === false);
                          if (!stillFailed && notApplicableReported) {
                            setNotApplicableReported(false);
                            const known = (verifiedName || readConfirmedName || readerNameInput).trim();
                            if (known && !isPreview && task) {
                              reportPublicRead(task.id, {
                                readerName: known,
                                clientToken: getDeviceToken(),
                                status: 'read',
                                forceStatus: true,
                              });
                            }
                          }
                        }}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          val === true
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> 符合
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAnswers((p) => ({ ...p, [c.id]: false }));
                          const known = (verifiedName || readConfirmedName || readerNameInput).trim();
                          if (known) handleConfirmNotApplicable(known);
                        }}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          val === false
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" /> 不符合
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasFailedEligibility && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5 text-xs">
                <div className="font-semibold text-slate-800">
                  你不符合本次统计范围，无需填写表格。
                </div>
                {notApplicableReported ? (
                  <div className="text-emerald-700 font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    已自动回执发起人：{readConfirmedName} 已读（无需填报），不会被重复催交，现在可以直接关闭页面。
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleConfirmNotApplicable();
                    }}
                    className="flex items-center gap-2 bg-white border border-slate-200 p-1.5 pl-3 rounded-xl"
                  >
                    <input
                      type="text"
                      value={readerNameInput}
                      onChange={(e) => setReaderNameInput(e.target.value)}
                      placeholder="输入姓名点确认已读，避免被班长误催交"
                      className="flex-1 min-w-0 text-xs text-slate-800 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={readSaving || !readerNameInput.trim()}
                      className="apple-tap px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold shrink-0 disabled:opacity-35 cursor-pointer"
                    >
                      {readSaving ? '回执中...' : '确认已读（无需填报）'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </section>
        )}

        {/* 3. 填写注意事项（仅在有避坑提醒时显示） */}
        {hasPitfalls && !hasFailedEligibility && (
          <section className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="text-sm font-bold text-slate-900">填写注意</span>
              <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                {showGuide ? '收起' : '展开'}
                {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>

            <div className="apple-collapse" data-open={showGuide}>
              <div>
                <div className="mt-4 space-y-2.5">
                  {notice.pitfalls.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl p-3.5 bg-slate-50/80 border border-slate-100 space-y-1.5 text-xs"
                    >
                      <div className="font-semibold text-slate-800">{p.label}</div>
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium">
                          正确：{p.correct}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">
                          避免：{p.wrong}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {isExpired && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center shadow-[0_2px_12px_rgba(0,0,0,0.02)] space-y-2">
            <Lock className="w-7 h-7 text-slate-400 mx-auto" />
            <h3 className="text-base font-bold text-slate-900">
              {isClosed ? '发起人已停止本次收集' : '本次收集已截止'}
            </h3>
            <p className="text-xs text-slate-500">
              {isClosed
                ? `本次收集已由 ${notice.sender} 手动关闭，如需补交请联系发起人。`
                : `已于 ${task.deadlineAt?.replace('T', ' ')} 自动锁单，如需补交请联系 ${notice.sender}。`}
            </p>
          </div>
        )}

        {/* 4. 匿名投票区 OR 极简填报表 */}
        {task.collectionMode === 'vote' && task.voteConfig && !isExpired ? (
          ballotCode ? (
            <div className="bg-white rounded-3xl border border-slate-200/80 p-7 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-5">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <Check className="w-6 h-6 stroke-[2.5]" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">匿名投票已生效</h2>
                <p className="text-xs text-slate-500">
                  你的选票已脱敏存入匿名票箱，无人可反查你的具体选择。
                </p>
                <div className="inline-block px-3.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-600">
                  匿名验票码：{ballotCode}
                </div>
              </div>

              {voteTally && !voteTally.hidden ? (
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div className="text-xs font-semibold text-slate-500">
                    当前匿名计票（共 {voteTally.totalBallots} 票）
                  </div>
                  {task.voteConfig.options.map((opt) => {
                    const cnt = voteTally.counts[opt] || 0;
                    const pct =
                      voteTally.totalBallots > 0
                        ? Math.round((cnt / voteTally.totalBallots) * 100)
                        : 0;
                    return (
                      <div key={opt} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-800">{opt}</span>
                          <span className="font-mono text-slate-500">
                            {cnt} 票 ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-slate-900 rounded-full transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-slate-50 text-center text-xs text-slate-500">
                  发起人已开启防跟风隐藏，将在投票截止或公布后展示最终票数。
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleCastVote}
              className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Vote className="w-4 h-4" />
                  {task.voteConfig.anonymous !== false ? '匿名投票' : '实名投票'}（
                  {task.voteConfig.maxSelect === 1 ? '单选' : `最多选 ${task.voteConfig.maxSelect} 项`}）
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  <ShieldCheck className="w-3 h-3" />
                  {task.voteConfig.anonymous !== false ? '绝对匿名' : '实名表决'}
                </span>
              </div>

              {(task.voteConfig.trackVoters !== false || task.voteConfig.anonymous === false) && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-800">
                    {task.voteConfig.anonymous !== false ? '身份核验（姓名或学号）' : '投票人姓名/学号'}
                    <span className="text-rose-500 ml-1">*</span>
                  </label>
                  <p className="text-[11px] text-slate-400">
                    {task.voteConfig.anonymous !== false
                      ? '仅用于核对选民名单与防重复投票，提交后立即与你的选票彻底脱钩，发起人也无法查看你投给了谁。'
                      : '本次为实名表决，发起人后台将记录你的选择。'}
                  </p>
                  <input
                    type="text"
                    value={voterName}
                    onChange={(e) => setVoterName(e.target.value)}
                    placeholder="请输入你的真实姓名"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm focus:outline-none focus:border-slate-400"
                  />
                  {(task as NoticeTaskPublic & { hasVerifyCodes?: boolean }).hasVerifyCodes && (
                    <input
                      type="text"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      placeholder="请输入学号后 4 位 / 核验码（防冒名顶替）*"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm focus:outline-none focus:border-slate-400"
                    />
                  )}
                </div>
              )}

              <div className="space-y-2.5">
                {task.voteConfig.options.map((opt) => {
                  const picked = selectedVotes.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        if (task.voteConfig!.maxSelect === 1) {
                          setSelectedVotes([opt]);
                        } else if (picked) {
                          setSelectedVotes((prev) => prev.filter((x) => x !== opt));
                        } else if (selectedVotes.length < task.voteConfig!.maxSelect) {
                          setSelectedVotes((prev) => [...prev, opt]);
                        }
                      }}
                      className={`apple-tap w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                        picked
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-400 text-slate-800'
                      }`}
                    >
                      <span className="text-sm font-semibold">{opt}</span>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          picked ? 'border-white bg-white text-slate-900' : 'border-slate-300'
                        }`}
                      >
                        {picked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {voteError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {voteError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="apple-tap w-full py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? '正在提交...' : '确认投票'}
              </button>
            </form>
          )
        ) : task.collectionMode === 'chain' && !isExpired ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                <ListOrdered className="w-4 h-4" />
                群接龙（已接 {chainTotal} 人）
              </h2>
              {task.chainConfig?.exampleText && (
                <span className="text-[11px] text-slate-400">{task.chainConfig.exampleText}</span>
              )}
            </div>

            {!chainHidden && chainEntries.length > 0 && (
              <div className="rounded-2xl bg-slate-50 border border-slate-100 divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
                {chainEntries.map((entry, idx) => (
                  <div key={entry.id} className="px-4 py-2.5 flex items-center gap-2.5">
                    <span className="font-mono text-slate-400 w-5">{idx + 1}.</span>
                    <span className="font-semibold text-slate-900">{entry.name}</span>
                    {entry.note && <span className="text-slate-600">{entry.note}</span>}
                  </div>
                ))}
              </div>
            )}

            {chainJoined && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4" /> 你已成功加入接龙！如需修改备注，直接重填姓名再点一次即可覆盖更新。
              </div>
            )}

            <form onSubmit={handleJoinChain} className="space-y-3">
              <input
                type="text"
                value={chainName}
                readOnly={Boolean(task.strictIdentity && verifiedName)}
                onChange={(e) => setChainName(e.target.value)}
                placeholder="输入你的姓名 *"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                  task.strictIdentity && verifiedName
                    ? 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                    : 'border-slate-200 bg-slate-50/50 focus:bg-white focus:border-slate-400'
                }`}
              />
              {task.chainConfig?.noteLabel && (
                <input
                  type="text"
                  value={chainNote}
                  onChange={(e) => setChainNote(e.target.value)}
                  placeholder={`输入${task.chainConfig.noteLabel}${task.chainConfig.noteRequired ? ' *' : '（可选）'}`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm focus:outline-none focus:border-slate-400"
                />
              )}
              {chainError && (
                <div className="text-xs text-rose-600 font-medium">{chainError}</div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="apple-tap w-full py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {chainJoined ? '更新我的接龙信息' : '+1 参与接龙'}
              </button>
            </form>
          </div>
        ) : task.collectionMode === 'schedule' && task.scheduleConfig && !isExpired ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                勾选你有空的时段（已有 {scheduleItems.length} 人填写）
              </h2>
            </div>

            {scheduleSaved && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4" /> 已保存你的空闲时间！随时可重新勾选覆盖更新。
              </div>
            )}

            <form onSubmit={handleSubmitSchedule} className="space-y-4">
              <input
                type="text"
                value={scheduleName}
                readOnly={Boolean(task.strictIdentity && verifiedName)}
                onChange={(e) => setScheduleName(e.target.value)}
                placeholder="输入你的姓名 *"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                  task.strictIdentity && verifiedName
                    ? 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                    : 'border-slate-200 bg-slate-50/50 focus:bg-white focus:border-slate-400'
                }`}
              />

              <div className="space-y-2">
                {task.scheduleConfig.slots.map((slot) => {
                  const picked = selectedSlots.includes(slot);
                  const count = scheduleItems.filter((it) => it.availableSlots.includes(slot)).length;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() =>
                        setSelectedSlots((prev) =>
                          prev.includes(slot) ? prev.filter((x) => x !== slot) : [...prev, slot]
                        )
                      }
                      className={`apple-tap w-full px-4 py-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                        picked
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-400 text-slate-800'
                      }`}
                    >
                      <span className="text-sm font-semibold">{slot}</span>
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`text-[11px] font-mono ${
                            picked ? 'text-white/75' : 'text-slate-400'
                          }`}
                        >
                          {count} 人有空
                        </span>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                            picked ? 'border-white bg-white text-slate-900' : 'border-slate-300'
                          }`}
                        >
                          {picked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {scheduleError && <div className="text-xs text-rose-600 font-medium">{scheduleError}</div>}

              <button
                type="submit"
                disabled={submitting}
                className="apple-tap w-full py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {scheduleSaved ? '更新我的空闲时间' : '确认提交空闲时间'}
              </button>
            </form>
          </div>
        ) : isQuotaFull ? (
          <div className="bg-white rounded-3xl border border-rose-200 p-6 text-center space-y-2">
            <Lock className="w-6 h-6 text-rose-500 mx-auto" />
            <div className="text-sm font-bold text-slate-900">
              报名名额已满（限报 {task.maxSubmissions} 人）
            </div>
            <p className="text-xs text-slate-500">如需调整，请联系 {notice.sender}。</p>
          </div>
        ) : !hasFailedEligibility && !isExpired && (
          <form
            onSubmit={handleFormSubmit}
            className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-5"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">填写信息</h2>
                  {task.maxSubmissions && task.maxSubmissions > 0 && typeof task.currentCount === 'number' && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">
                      剩余名额 {Math.max(0, task.maxSubmissions - task.currentCount)}/{task.maxSubmissions}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  已完成 {completedRequired}/{requiredFields.length} 项必填
                </span>
              </div>
              {autoFilledCount > 0 && (
                <div className="flex items-center justify-between text-[11px] text-emerald-700 bg-emerald-50/70 px-3 py-1.5 rounded-xl">
                  <span>已从本机自动填充 {autoFilledCount} 项常用个人信息，无需重打</span>
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem(STUDENT_PROFILE_KEY);
                      setAutoFilledCount(0);
                    }}
                    className="underline text-emerald-800 cursor-pointer"
                  >
                    清除记忆
                  </button>
                </div>
              )}
              <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-slate-900 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-4">
              {visibleFields.map((field) => (
                <div key={field.id} className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-800">
                    {field.label}
                    {field.required && <span className="text-rose-500 ml-1">*</span>}
                  </label>

                  {field.type === 'select' ? (
                    <select
                      value={formValues[field.id] || ''}
                      onChange={(e) =>
                        setFormValues((p) => ({ ...p, [field.id]: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
                    >
                      <option value="">请选择{field.label}</option>
                      {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'semicolon_list' ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly={Boolean(task.strictIdentity && verifiedName && /姓名/.test(field.label))}
                        value={formValues[field.id] || ''}
                        onChange={(e) =>
                          setFormValues((p) => ({ ...p, [field.id]: e.target.value }))
                        }
                        onBlur={(e) =>
                          setFormValues((p) => ({
                            ...p,
                            [field.id]: formatSemicolon(e.target.value),
                          }))
                        }
                        placeholder={field.placeholder || `请输入${field.label}`}
                        className={`flex-1 px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition ${
                          task.strictIdentity && verifiedName && /姓名/.test(field.label)
                            ? 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                            : 'border-slate-200 bg-slate-50/50 focus:bg-white text-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormValues((p) => ({
                            ...p,
                            [field.id]: formatSemicolon(p[field.id] || ''),
                          }))
                        }
                        className="px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1 shrink-0 transition cursor-pointer"
                        title="自动用英文分号 ; 隔开"
                      >
                        <Wand2 className="w-3.5 h-3.5" /> 规范格式
                      </button>
                    </div>
                  ) : field.type === 'signature' ? (
                    <SignaturePad
                      value={formImages[field.id]?.[0]?.dataUrl || ''}
                      onChange={(dataUrl) =>
                        setFormImages((prev) => ({
                          ...prev,
                          [field.id]: dataUrl ? [{ name: '电子签名.png', dataUrl }] : [],
                        }))
                      }
                    />
                  ) : field.type === 'file' ? (
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleFilePick(field.id, e.dataTransfer.files);
                      }}
                    >
                      <label className="flex flex-col items-center justify-center gap-1.5 py-5 px-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 hover:bg-slate-100/70 text-xs font-medium text-slate-600 transition cursor-pointer">
                        <Paperclip className="w-5 h-5 text-slate-400" />
                        <span>点击选择或拖入 PDF / Word / PPT / 压缩包（≤4MB）</span>
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.rar,image/*"
                          multiple
                          onChange={(e) => handleFilePick(field.id, e.target.files)}
                          className="hidden"
                        />
                      </label>
                      {(formImages[field.id] || []).length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {(formImages[field.id] || []).map((fItem, i) => (
                            <div
                              key={i}
                              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                            >
                              <span className="truncate font-medium text-slate-700">{fItem.name}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setFormImages((prev) => ({
                                    ...prev,
                                    [field.id]: (prev[field.id] || []).filter((_, idx) => idx !== i),
                                  }))
                                }
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : field.type === 'image' ? (
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleImagePick(field.id, e.dataTransfer.files);
                      }}
                      onPaste={(e) => {
                        const files = e.clipboardData?.files;
                        if (files && files.length > 0) handleImagePick(field.id, files);
                      }}
                    >
                      <label className="flex flex-col items-center justify-center gap-1.5 py-6 px-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 hover:bg-slate-100/70 text-xs font-medium text-slate-600 transition cursor-pointer">
                        <ImagePlus className="w-5 h-5 text-slate-400" />
                        <span>点击拍照、选图，或直接拖入/粘贴微信图片</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={(e) => handleImagePick(field.id, e.target.files)}
                          className="hidden"
                        />
                      </label>
                      {(formImages[field.id] || []).length > 0 && (
                        <div className="mt-2.5 grid grid-cols-3 gap-2">
                          {(formImages[field.id] || []).map((img, i) => (
                            <div
                              key={i}
                              className="relative rounded-xl overflow-hidden border border-slate-200 aspect-square bg-slate-50"
                            >
                              <img
                                src={img.dataUrl}
                                alt={img.name}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setFormImages((prev) => ({
                                    ...prev,
                                    [field.id]: (prev[field.id] || []).filter(
                                      (_, idx) => idx !== i
                                    ),
                                  }))
                                }
                                className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-slate-900/75 text-white flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : field.type === 'checkbox' ? (
                    <div className="flex flex-wrap gap-2">
                      {(field.options || ['选项1', '选项2']).map((opt) => {
                        const selected = (formValues[field.id] || '')
                          .split('、')
                          .filter(Boolean);
                        const active = selected.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? selected.filter((x) => x !== opt)
                                : [...selected, opt];
                              setFormValues((p) => ({ ...p, [field.id]: next.join('、') }));
                            }}
                            className={`px-3 py-2 rounded-xl border text-xs font-medium transition cursor-pointer ${
                              active
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-400'
                            }`}
                          >
                            {active ? '✓ ' : ''}
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : field.type === 'textarea' ? (
                    <div className="space-y-1">
                      <div className="flex gap-2 items-start">
                        <textarea
                          rows={3}
                          maxLength={field.maxLength || undefined}
                          value={formValues[field.id] || ''}
                          onChange={(e) =>
                            setFormValues((p) => ({ ...p, [field.id]: e.target.value }))
                          }
                          placeholder={field.placeholder || `请输入${field.label}`}
                          className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition resize-y"
                        />
                        {shouldShowNormalizeButton(field) && (
                          <button
                            type="button"
                            onClick={() => handleApplyNormalize(field)}
                            className={`px-3 py-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-1 shrink-0 transition cursor-pointer ${
                              normalizedFlashId === field.id
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                            title="按发起人格式要求一键规整内容"
                          >
                            {normalizedFlashId === field.id ? (
                              <>
                                <Check className="w-3.5 h-3.5" /> 已规范
                              </>
                            ) : (
                              <>
                                <Wand2 className="w-3.5 h-3.5" /> 规范格式
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      {field.maxLength && field.maxLength > 0 && (
                        <div className="text-right text-[10px] text-slate-400">
                          {(formValues[field.id] || '').length} / {field.maxLength}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex gap-2">
                        <input
                          type={
                            field.type === 'date'
                              ? 'date'
                              : field.type === 'phone'
                              ? 'tel'
                              : field.type === 'number'
                              ? 'number'
                              : 'text'
                          }
                          readOnly={Boolean(task.strictIdentity && verifiedName && /姓名/.test(field.label))}
                          maxLength={field.maxLength || undefined}
                          value={formValues[field.id] || ''}
                          onChange={(e) =>
                            setFormValues((p) => ({ ...p, [field.id]: e.target.value }))
                          }
                          placeholder={field.placeholder || `请输入${field.label}`}
                          className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition ${
                            task.strictIdentity && verifiedName && /姓名/.test(field.label)
                              ? 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                              : 'border-slate-200 bg-slate-50/50 focus:bg-white text-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400'
                          }`}
                        />
                        {shouldShowNormalizeButton(field) &&
                          !(task.strictIdentity && verifiedName && /姓名/.test(field.label)) && (
                            <button
                              type="button"
                              onClick={() => handleApplyNormalize(field)}
                              className={`px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1 shrink-0 transition cursor-pointer ${
                                normalizedFlashId === field.id
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                              }`}
                              title="按发起人格式要求一键规整内容"
                            >
                              {normalizedFlashId === field.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5" /> 已规范
                                </>
                              ) : (
                                <>
                                  <Wand2 className="w-3.5 h-3.5" /> 规范格式
                                </>
                              )}
                            </button>
                          )}
                      </div>
                      {task.strictIdentity && verifiedName && /姓名/.test(field.label) && (
                        <div className="text-[10px] text-slate-400">
                          已锁定本人身份，不可修改替他人代填
                        </div>
                      )}
                      {field.maxLength && field.maxLength > 0 && (
                        <div className="text-right text-[10px] text-slate-400">
                          {(formValues[field.id] || '').length} / {field.maxLength}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 输入框正下方醒目展示发起人设置的填写格式要求 */}
                  {field.helperText && (
                    <div className="px-3 py-1.5 rounded-xl bg-amber-50/75 border border-amber-200/60 text-[11px] text-amber-900 leading-relaxed flex items-start gap-1.5">
                      <span className="font-semibold shrink-0">格式要求：</span>
                      <span>{field.helperText}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* 防重复覆盖确认 */}
            {duplicatePrompt && (
              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-3">
                <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" />
                  你已在 {duplicatePrompt.existingSubmittedAt} 提交过，是否用最新内容覆盖？
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => doSubmit(true)}
                    disabled={submitting}
                    className="flex-1 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    确认覆盖更新
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicatePrompt(null)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-medium cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="apple-tap w-full py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? '正在提交...' : '确认无误，提交'}
            </button>
          </form>
        )}

        <footer className="flex flex-col items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-3">
          <div className="inline-flex items-center gap-1.5">
            <WanWeiLogo size={16} />
            <span className="font-medium text-slate-500">简明见微 · WW Studio</span>
          </div>
          <span>内容由发起人锁定，仅本人提交可见</span>
        </footer>
      </div>
    </div>
  );
};

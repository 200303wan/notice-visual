import { FormField, FormSubmission } from '../types/form';
import { NoticeData } from '../types/notice';
import {
  ChainConfig,
  ChainEntry,
  CollectionMode,
  ImageNamingRule,
  NoticeTaskPublic,
  NoticeTaskSummary,
  DeviceBinding,
  ReadReceipt,
  ScheduleConfig,
  ScheduleResponse,
  VoteConfig,
  VoteTally,
} from '../types/task';

const LOCAL_TASKS_KEY = 'nv_local_tasks_v2';
const LOCAL_SUBS_KEY = 'nv_local_subs_v2';
const KNOWN_IDS_KEY = 'nv_known_task_ids';

function getKnownIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KNOWN_IDS_KEY) || '[]');
  } catch {
    return [];
  }
}

function rememberTaskId(id: string) {
  try {
    const ids = getKnownIds().filter((x) => x !== id);
    ids.push(id);
    localStorage.setItem(KNOWN_IDS_KEY, JSON.stringify(ids.slice(-50)));
  } catch {
    // ignore
  }
}

interface StoredLocalTask extends NoticeTaskPublic {
  adminPasscode: string;
}

function readLocalTasks(): StoredLocalTask[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_TASKS_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeLocalTasks(list: StoredLocalTask[]) {
  try {
    localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function readLocalSubs(): (FormSubmission & { receiptCode?: string })[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_SUBS_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeLocalSubs(list: (FormSubmission & { receiptCode?: string })[]) {
  try {
    localStorage.setItem(LOCAL_SUBS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export async function listTasks(): Promise<NoticeTaskSummary[]> {
  try {
    const res = await fetch(`/api/tasks?ids=${encodeURIComponent(getKnownIds().join(','))}`);
    if (res.ok) {
      const data = await res.json();
      if (data.ok) return data.tasks;
    }
  } catch {
    // fallback
  }
  const tasks = readLocalTasks();
  const subs = readLocalSubs();
  return tasks
    .map((t) => ({
      id: t.id,
      title: t.notice.title,
      deadline: t.notice.deadline,
      deadlineAt: t.deadlineAt || '',
      collectionMode: t.collectionMode,
      sourceFileName: t.sourceFileName,
      updatedAt: t.updatedAt,
      submissionCount: subs.filter((s) => s.noticeId === t.id).length,
      rosterCount: t.roster?.length || 0,
    }))
    .reverse();
}

export interface TaskPayload {
  notice: NoticeData;
  collectionMode: CollectionMode;
  sourceFileName: string;
  fields: FormField[];
  imageNamingRule: ImageNamingRule;
  roster?: string[];
  deadlineAt?: string;
  maxSubmissions?: number;
  webhookUrl?: string;
  templateXlsxBase64?: string;
  templateHeaderRowIndex?: number;
  voteConfig?: VoteConfig;
  chainConfig?: ChainConfig;
  scheduleConfig?: ScheduleConfig;
  closed?: boolean;
  strictIdentity?: boolean;
  lockDevice?: boolean;
}

export async function publishTask(
  params: TaskPayload & { adminPasscode: string }
): Promise<{ task: NoticeTaskPublic; mode: 'server' | 'local' }> {
  try {
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '发布失败');
    rememberTaskId(data.task.id);
    return { task: data.task, mode: 'server' };
  } catch (err) {
    if (err instanceof TypeError || String(err).includes('Failed to fetch')) {
      const now = new Date().toLocaleString('zh-CN', { hour12: false });
      const id = `t_${Date.now().toString(36)}`;
      const localTask: StoredLocalTask = {
        id,
        createdAt: now,
        updatedAt: now,
        ...params,
        notice: { ...params.notice, id },
        adminPasscode: params.adminPasscode.trim(),
      };
      const all = readLocalTasks();
      all.push(localTask);
      writeLocalTasks(all);
      const { adminPasscode: _, ...pub } = localTask;
      return { task: pub, mode: 'local' };
    }
    throw err;
  }
}

export async function updateTask(
  taskId: string,
  adminPasscode: string,
  params: Partial<TaskPayload>
): Promise<NoticeTaskPublic> {
  try {
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Passcode': adminPasscode,
      },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '更新失败');
    return data.task;
  } catch (err) {
    if (err instanceof TypeError || String(err).includes('Failed to fetch')) {
      const all = readLocalTasks();
      const idx = all.findIndex((t) => t.id === taskId);
      if (idx === -1) throw new Error('任务不存在');
      if (all[idx].adminPasscode !== adminPasscode.trim()) {
        throw new Error('管理口令不正确，无权修改！');
      }
      all[idx] = {
        ...all[idx],
        ...params,
        updatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      };
      writeLocalTasks(all);
      const { adminPasscode: _, ...pub } = all[idx];
      return pub;
    }
    throw err;
  }
}

export async function fetchPublicTask(taskId: string): Promise<NoticeTaskPublic> {
  try {
    const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}`);
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '任务不存在');
    return data.task;
  } catch (err) {
    if (err instanceof TypeError || String(err).includes('Failed to fetch')) {
      const found = readLocalTasks().find((t) => t.id === taskId);
      if (!found) throw new Error('该通知任务不存在或已下线');
      const { adminPasscode: _, ...pub } = found;
      return pub;
    }
    throw err;
  }
}

export type SubmitResult =
  | { ok: true; receiptCode: string; submittedAt: string; updated?: boolean }
  | { ok: false; duplicate: true; existingSubmittedAt: string; error: string }
  | { ok: false; expired: true; error: string }
  | { ok: false; full: true; error: string };

export async function submitStudentResponse(
  taskId: string,
  submission: Omit<FormSubmission, 'id' | 'noticeId' | 'submittedAt'>,
  overwrite = false,
  clientToken = ''
): Promise<SubmitResult> {
  try {
    const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submission, overwrite, clientToken }),
    });
    const data = await res.json();
    if (res.status === 409 && data.duplicate) {
      return {
        ok: false,
        duplicate: true,
        existingSubmittedAt: data.existingSubmittedAt || '',
        error: data.error,
      };
    }
    if (res.status === 410 && data.full) {
      return { ok: false, full: true, error: data.error };
    }
    if (res.status === 410 && data.expired) {
      return { ok: false, expired: true, error: data.error };
    }
    if (!res.ok || !data.ok) throw new Error(data.error || '提交失败');
    return {
      ok: true,
      receiptCode: data.receiptCode,
      submittedAt: data.submittedAt,
      updated: data.updated,
    };
  } catch (err) {
    if (err instanceof TypeError || String(err).includes('Failed to fetch')) {
      const receiptCode = `R${Date.now().toString().slice(-6)}`;
      const submittedAt = new Date().toLocaleString('zh-CN', { hour12: false });
      const all = readLocalSubs();
      all.push({
        ...submission,
        id: `sub_${Date.now()}`,
        noticeId: taskId,
        submittedAt,
        receiptCode,
      });
      writeLocalSubs(all);
      return { ok: true, receiptCode, submittedAt };
    }
    throw err;
  }
}

export async function fetchAdminSubmissions(
  taskId: string,
  adminPasscode: string
): Promise<{ task: NoticeTaskPublic; items: (FormSubmission & { receiptCode?: string })[] }> {
  try {
    const res = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/submissions`, {
      headers: { 'X-Admin-Passcode': adminPasscode },
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '口令验证失败');
    rememberTaskId(taskId);
    // 云端版为避免单次响应过大，图片按人分批拉取并合并
    const items: (FormSubmission & { receiptCode?: string; imageCount?: number })[] = data.items;
    const pending = items.filter((s) => (s.imageCount || 0) > 0);
    let cursor = 0;
    const worker = async () => {
      while (cursor < pending.length) {
        const sub = pending[cursor++];
        try {
          const r = await fetch(
            `/api/admin/tasks/${encodeURIComponent(taskId)}/submissions/${encodeURIComponent(sub.id)}/images`,
            { headers: { 'X-Admin-Passcode': adminPasscode } }
          );
          const d = await r.json();
          if (r.ok && d.ok) sub.images = d.images;
        } catch {
          // 单人图片拉取失败不影响其余
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return { task: data.task, items };
  } catch (err) {
    if (err instanceof TypeError || String(err).includes('Failed to fetch')) {
      const found = readLocalTasks().find((t) => t.id === taskId);
      if (!found) throw new Error('任务不存在');
      if (found.adminPasscode !== adminPasscode.trim()) {
        throw new Error('管理口令错误，仅发起人可查看汇总数据！');
      }
      const { adminPasscode: _, ...pub } = found;
      const items = readLocalSubs().filter((s) => s.noticeId === taskId);
      return { task: pub, items };
    }
    throw err;
  }
}

export async function updateAdminSubmission(
  taskId: string,
  subId: string,
  values: Record<string, string>,
  adminPasscode: string,
  extra?: { reviewStatus?: 'pending' | 'approved' | 'rejected'; reviewNote?: string }
): Promise<void> {
  const res = await fetch(
    `/api/admin/tasks/${encodeURIComponent(taskId)}/submissions/${encodeURIComponent(subId)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Passcode': adminPasscode,
      },
      body: JSON.stringify({ values, ...(extra || {}) }),
    }
  );
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '修改保存失败');
}

export async function deleteAdminTask(taskId: string, adminPasscode: string): Promise<void> {
  const res = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    headers: { 'X-Admin-Passcode': adminPasscode },
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '删除任务失败');
}

export async function deleteAdminSubmission(
  taskId: string,
  subId: string,
  adminPasscode: string
): Promise<void> {
  try {
    const res = await fetch(
      `/api/admin/tasks/${encodeURIComponent(taskId)}/submissions/${encodeURIComponent(subId)}`,
      {
        method: 'DELETE',
        headers: { 'X-Admin-Passcode': adminPasscode },
      }
    );
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '删除失败');
  } catch (err) {
    if (err instanceof TypeError || String(err).includes('Failed to fetch')) {
      const all = readLocalSubs();
      writeLocalSubs(all.filter((s) => !(s.noticeId === taskId && s.id === subId)));
      return;
    }
    throw err;
  }
}

export async function castAnonymousVote(
  taskId: string,
  params: { voterName: string; verifyCode?: string; choices: string[]; clientToken?: string }
): Promise<{ ok: true; ballotCode: string } | { ok: false; error: string }> {
  const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || '投票失败' };
  }
  return { ok: true, ballotCode: data.ballotCode };
}

export async function fetchPublicVoteResults(taskId: string): Promise<VoteTally> {
  const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/vote-results`);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '获取票数失败');
  return {
    totalBallots: data.totalBallots || 0,
    counts: data.counts || {},
    hidden: Boolean(data.hidden),
  };
}

export async function fetchAdminVoteSummary(
  taskId: string,
  adminPasscode: string
): Promise<{ task: NoticeTaskPublic; tally: VoteTally }> {
  const res = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/vote-summary`, {
    headers: { 'X-Admin-Passcode': adminPasscode },
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '口令验证失败');
  rememberTaskId(taskId);
  return {
    task: data.task,
    tally: {
      totalBallots: data.totalBallots || 0,
      counts: data.counts || {},
      votedNames: data.votedNames || [],
      namedBallots: data.namedBallots,
    },
  };
}

export async function fetchPublicChain(
  taskId: string
): Promise<{ entries: ChainEntry[]; total: number; hidden?: boolean }> {
  const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/chain`);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '加载接龙失败');
  return { entries: data.entries || [], total: data.total || 0, hidden: Boolean(data.hidden) };
}

export async function joinPublicChain(
  taskId: string,
  params: { name: string; note: string; clientToken?: string }
): Promise<{ ok: true; updated: boolean; entry: ChainEntry } | { ok: false; error: string }> {
  const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/chain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) return { ok: false, error: data.error || '接龙失败' };
  return { ok: true, updated: Boolean(data.updated), entry: data.entry };
}

export async function fetchAdminChain(
  taskId: string,
  adminPasscode: string
): Promise<{ task: NoticeTaskPublic; entries: ChainEntry[] }> {
  const res = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/chain`, {
    headers: { 'X-Admin-Passcode': adminPasscode },
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '口令验证失败');
  rememberTaskId(taskId);
  return { task: data.task, entries: data.entries || [] };
}

export async function deleteAdminChainEntry(
  taskId: string,
  entryId: string,
  adminPasscode: string
): Promise<void> {
  const res = await fetch(
    `/api/admin/tasks/${encodeURIComponent(taskId)}/chain/${encodeURIComponent(entryId)}`,
    {
      method: 'DELETE',
      headers: { 'X-Admin-Passcode': adminPasscode },
    }
  );
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '删除失败');
}

export async function fetchPublicSchedule(taskId: string): Promise<ScheduleResponse[]> {
  const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/schedule`);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '加载排期失败');
  return data.items || [];
}

export async function submitPublicSchedule(
  taskId: string,
  params: { name: string; availableSlots: string[]; clientToken?: string }
): Promise<{ ok: true; updated: boolean; item: ScheduleResponse } | { ok: false; error: string }> {
  const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/schedule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) return { ok: false, error: data.error || '提交失败' };
  return { ok: true, updated: Boolean(data.updated), item: data.item };
}

export async function fetchAdminSchedule(
  taskId: string,
  adminPasscode: string
): Promise<{ task: NoticeTaskPublic; items: ScheduleResponse[] }> {
  const res = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/schedule`, {
    headers: { 'X-Admin-Passcode': adminPasscode },
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '口令验证失败');
  rememberTaskId(taskId);
  return { task: data.task, items: data.items || [] };
}

export async function deleteAdminScheduleItem(
  taskId: string,
  entryId: string,
  adminPasscode: string
): Promise<void> {
  const res = await fetch(
    `/api/admin/tasks/${encodeURIComponent(taskId)}/schedule/${encodeURIComponent(entryId)}`,
    {
      method: 'DELETE',
      headers: { 'X-Admin-Passcode': adminPasscode },
    }
  );
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '删除失败');
}

/** 同学端：静默上报已读或一键确认已读（支持 status 与 forceStatus 以最后一次操作为准） */
export async function reportPublicRead(
  taskId: string,
  params: {
    readerName?: string;
    clientToken?: string;
    status?: 'read' | 'not_applicable';
    forceStatus?: boolean;
  }
): Promise<{ ok: boolean; receipt?: ReadReceipt }> {
  try {
    const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (res.ok && data.ok) return { ok: true, receipt: data.receipt };
  } catch {
    // ignore network/offline
  }
  return { ok: false };
}

/** 发起人端：实时拉取已读回执名单与累计浏览人次 */
export async function fetchAdminReads(
  taskId: string,
  adminPasscode: string
): Promise<{ reads: ReadReceipt[]; totalViews: number }> {
  try {
    const res = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/reads`, {
      headers: { 'X-Admin-Passcode': adminPasscode },
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      return { reads: data.reads || [], totalViews: Number(data.totalViews || 0) };
    }
  } catch {
    // ignore
  }
  return { reads: [], totalViews: 0 };
}

/** 严格防代填：只读查询当前手机是否已被绑定（发起人解绑后立刻返回 bound: false，不会误自动重绑） */
export async function checkPublicBinding(
  taskId: string,
  clientToken: string
): Promise<{ bound: boolean; matchedName?: string }> {
  try {
    const res = await fetch(
      `/api/public/tasks/${encodeURIComponent(taskId)}/check-binding?clientToken=${encodeURIComponent(
        clientToken
      )}`
    );
    const data = await res.json();
    if (res.ok && data.ok && data.bound && data.matchedName) {
      return { bound: true, matchedName: data.matchedName };
    }
  } catch {
    // ignore
  }
  return { bound: false };
}

/** 严格防代填：核验名单 + 绑定一机一人设备通行证 */
export async function verifyPublicIdentity(
  taskId: string,
  params: { name: string; verifyCode?: string; clientToken: string }
): Promise<{ ok: true; matchedName: string; boundAt: string } | { ok: false; error: string }> {
  const res = await fetch(`/api/public/tasks/${encodeURIComponent(taskId)}/verify-identity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) return { ok: false, error: data.error || '身份核验失败' };
  return { ok: true, matchedName: data.matchedName, boundAt: data.boundAt };
}

/** 发起人端：拉取已绑定设备列表 */
export async function fetchAdminBindings(
  taskId: string,
  adminPasscode: string
): Promise<DeviceBinding[]> {
  try {
    const res = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/bindings`, {
      headers: { 'X-Admin-Passcode': adminPasscode },
    });
    const data = await res.json();
    if (res.ok && data.ok) return data.bindings || [];
  } catch {
    // ignore
  }
  return [];
}

/** 发起人端：重置某位成员的设备绑定（换新手机时解绑） */
export async function unbindAdminMember(
  taskId: string,
  memberName: string,
  adminPasscode: string
): Promise<void> {
  const res = await fetch(
    `/api/admin/tasks/${encodeURIComponent(taskId)}/bindings/${encodeURIComponent(memberName)}`,
    {
      method: 'DELETE',
      headers: { 'X-Admin-Passcode': adminPasscode },
    }
  );
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || '解绑失败');
}

/** 全局工作空间：新发起人创建专属全局管理口令 */
export async function registerWorkspace(
  passcode: string,
  displayName?: string
): Promise<{ ok: true; displayName: string; tasks: NoticeTaskSummary[] } | { ok: false; exists?: boolean; error: string }> {
  const res = await fetch('/api/admin/workspace/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode, displayName }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) return { ok: false, exists: Boolean(data.exists), error: data.error || '创建失败' };
  return { ok: true, displayName: data.workspace?.displayName || '通知发起人', tasks: data.tasks || [] };
}

/** 全局工作空间：老发起人凭全局管理口令登录并总览全部历史通知 */
export async function loginWorkspace(
  passcode: string
): Promise<{ ok: true; displayName: string; tasks: NoticeTaskSummary[] } | { ok: false; error: string }> {
  const res = await fetch('/api/admin/workspace/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) return { ok: false, error: data.error || '登录失败' };
  return { ok: true, displayName: data.workspace?.displayName || '通知发起人', tasks: data.tasks || [] };
}

import crypto from 'node:crypto';

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  NV_DB: D1DatabaseLike;
  ASSETS: AssetsBinding;
}

interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void;
}

let activeDb: D1DatabaseLike | null = null;

/**
 * 基于 Cloudflare D1（免费 SQLite 云端库：每天 500 万次读 + 10 万次写 + 无 list 限额）
 * 完全替代每日仅 1000 次 list/write 的免费 KV，彻底消除 429 额度报警！
 */
function getStore(opts: { name: string; consistency?: string }) {
  const ns = opts.name;
  const db = () => {
    if (!activeDb) throw new Error('Cloudflare D1 binding NV_DB is not initialized');
    return activeDb;
  };
  return {
    async get(key: string, options?: { type?: 'json' | 'text' }) {
      const row = await db()
        .prepare('SELECT v FROM kv_store WHERE ns = ? AND k = ?')
        .bind(ns, key)
        .first<{ v: string }>();
      if (!row || row.v === undefined || row.v === null) return null;
      if (options?.type === 'json') {
        try {
          return JSON.parse(row.v);
        } catch {
          return null;
        }
      }
      return row.v;
    },
    async setJSON(key: string, value: unknown) {
      await db()
        .prepare(
          'INSERT OR REPLACE INTO kv_store (ns, k, v, updated_at) VALUES (?, ?, ?, ?)'
        )
        .bind(ns, key, JSON.stringify(value), Date.now())
        .run();
    },
    async delete(key: string) {
      await db()
        .prepare('DELETE FROM kv_store WHERE ns = ? AND k = ?')
        .bind(ns, key)
        .run();
    },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix || '';
      const res = prefix
        ? await db()
            .prepare('SELECT k FROM kv_store WHERE ns = ? AND k >= ? AND k < ?')
            .bind(ns, prefix, `${prefix}\uffff`)
            .all<{ k: string }>()
        : await db()
            .prepare('SELECT k FROM kv_store WHERE ns = ?')
            .bind(ns)
            .all<{ k: string }>();
      return {
        blobs: (res.results || []).map((r) => ({ key: r.k })),
      };
    },
  };
}


/**
 * 通知秒懂工坊 · 公网云端后端（Netlify Function + Netlify Blobs）
 * 与本地 server/render-server.mjs 保持同一套接口：
 *  - 发起人接口需口令（X-Admin-Passcode），连续输错会被临时锁定，防止暴力破解
 *  - 同学接口只读通知 + 仅可提交自己的表单，看不到他人数据
 */

const tasksStore = () => getStore({ name: 'nv-tasks', consistency: 'strong' });
const subsStore = () => getStore({ name: 'nv-submissions', consistency: 'strong' });
const locksStore = () => getStore({ name: 'nv-locks', consistency: 'strong' });
// 匿名投票物理隔离双库（借鉴 Eligere / Helios）：
// nv-voters 仅记录“谁已投过”（防刷票、查未投），绝不记录投了谁；
// nv-ballots 仅记录随机匿名选票（投了谁），绝不记录任何身份信息！
const votersStore = () => getStore({ name: 'nv-voters', consistency: 'strong' });
const ballotsStore = () => getStore({ name: 'nv-ballots', consistency: 'strong' });
const chainsStore = () => getStore({ name: 'nv-chains', consistency: 'strong' });
const schedulesStore = () => getStore({ name: 'nv-schedules', consistency: 'strong' });
const readsStore = () => getStore({ name: 'nv-reads', consistency: 'strong' });
const bindingsStore = () => getStore({ name: 'nv-bindings', consistency: 'strong' });
const workspacesStore = () => getStore({ name: 'nv-workspaces', consistency: 'strong' });

const WEAK_PASSCODES = new Set([
  '123456', '654321', '000000', '111111', '222222', '333333', '444444',
  '555555', '666666', '777777', '888888', '999999', '12345678', 'abcdef', 'password',
]);

/** 校验名单 + 一机一人设备独占绑定（严防外人乱入与室友代读/代交） */
async function verifyAndBindIdentity(
  task: Task,
  rawName: string,
  verifyCode: string,
  clientToken: string
): Promise<{ ok: true; matchedName: string; boundAt: string } | { ok: false; status: number; error: string }> {
  const name = rawName.trim();
  const token = clientToken.trim();
  if (!name) return { ok: false, status: 400, error: '请输入你的真实姓名' };
  if (!token) return { ok: false, status: 400, error: '缺少设备识别令牌，请刷新页面重试' };

  const roster: string[] = Array.isArray(task.roster) ? task.roster : [];
  let matchedName = name;
  if (roster.length > 0) {
    const parsed = roster.map((line) => {
      const parts = String(line).trim().split(/[\s,，\t]+/).filter(Boolean);
      return { name: parts[0] || '', code: parts[1] || '' };
    });
    const entry = parsed.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!entry) {
      return { ok: false, status: 403, error: '你不在本次通知允许的名册内，无法进入或回复' };
    }
    if (entry.code) {
      const expect = entry.code.toLowerCase();
      const got = verifyCode.trim().toLowerCase();
      if (!got || (got !== expect && !expect.endsWith(got))) {
        return { ok: false, status: 403, error: '学号后 4 位 / 校验码不匹配，无法通过本人核验' };
      }
    }
    matchedName = entry.name;
  }

  const pKey = `${task.id}/p_${hashPasscode(matchedName.toLowerCase())}`;
  const dKey = `${task.id}/d_${hashPasscode(token)}`;
  const [pRec, dRec] = (await Promise.all([
    bindingsStore().get(pKey, { type: 'json' }),
    bindingsStore().get(dKey, { type: 'json' }),
  ])) as [Task | null, Task | null];

  if (task.lockDevice) {
    if (pRec && pRec.token !== token) {
      return {
        ok: false,
        status: 403,
        error: `「${matchedName}」已绑定至本人常用手机，禁止他人设备代读或代交！如本人换新手机，请联系发起人重置绑定。`,
      };
    }
    if (dRec && dRec.name.toLowerCase() !== matchedName.toLowerCase()) {
      return {
        ok: false,
        status: 403,
        error: `当前手机已绑定「${dRec.name}」，同一设备不可切换替「${matchedName}」代读或代交！`,
      };
    }
  }

  const boundAt = pRec?.boundAt || nowText();
  const rec = { name: matchedName, token, boundAt, createdMs: Date.now() };
  if (task.lockDevice) {
    if (!pRec || !dRec) {
      await Promise.all([
        bindingsStore().setJSON(pKey, rec),
        bindingsStore().setJSON(dKey, rec),
      ]);
    }
  } else {
    // 仅限名单、不锁设备模式：允许本人手机/电脑交替打开，只记录当前设备最近核验的本人身份
    await bindingsStore().setJSON(dKey, rec);
  }
  return { ok: true, matchedName, boundAt };
}

/** 非阻塞推送 Webhook 提醒（兼容企业微信 / 钉钉 / 飞书机器人，借鉴 NocoDB） */
async function fireWebhook(webhookUrl: string | undefined, content: string) {
  if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl.trim())) return;
  const url = webhookUrl.trim();
  const isFeishu = /feishu|larksuite/i.test(url);
  const payload = isFeishu
    ? { msg_type: 'text', content: { text: content } }
    : { msgtype: 'text', text: { content } };
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // 推送失败不影响正常提交
  }
}

const MAX_BODY_BYTES = 5.5 * 1024 * 1024; // Netlify 函数请求体上限约 6MB
const MAX_FAILS = 8;
const LOCK_MS = 15 * 60 * 1000;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function hashPasscode(code: string) {
  return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

function nowText() {
  return new Date().toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' });
}

type Task = Record<string, any>;

function stripSecret(task: Task) {
  const { adminPasscodeHash, ...pub } = task;
  return pub;
}

function stripForStudent(task: Task) {
  const { adminPasscodeHash, roster, templateXlsxBase64, webhookUrl, ...pub } = task;
  // 告知同学端是否启用了“姓名+校验码”防冒名（不泄露花名册内容）
  const hasVerifyCodes =
    Array.isArray(roster) && roster.some((line) => String(line).trim().split(/[\s,，\t]+/).length >= 2);
  return { ...pub, hasVerifyCodes };
}

function getSubmitterKey(task: Task, values: Record<string, string> | undefined) {
  const fields: any[] = Array.isArray(task.fields) ? task.fields : [];
  const idField = fields.find((f) => /学号/.test(f.label));
  const nameField = fields.find((f) => /姓名/.test(f.label));
  const idVal = idField ? String(values?.[idField.id] || '').trim().toLowerCase() : '';
  const nameVal = nameField ? String(values?.[nameField.id] || '').trim().toLowerCase() : '';
  if (idVal) return `id:${idVal}`;
  if (nameVal) return `name:${nameVal}`;
  return '';
}

async function listSubmissions(taskId: string): Promise<Task[]> {
  const store = subsStore();
  const { blobs } = await store.list({ prefix: `${taskId}/` });
  const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' }) as Promise<Task | null>));
  return (items.filter(Boolean) as Task[]).sort((a, b) =>
    String(a.createdMs || 0).localeCompare(String(b.createdMs || 0), undefined, { numeric: true })
  );
}

/** 校验发起人口令，含防暴力破解锁定 */
async function checkAdmin(task: Task, passcode: string): Promise<Response | null> {
  const locks = locksStore();
  const lock = (await locks.get(task.id, { type: 'json' })) as { count: number; until: number } | null;
  if (lock && lock.until && Date.now() < lock.until) {
    const mins = Math.ceil((lock.until - Date.now()) / 60000);
    return json({ ok: false, error: `口令错误次数过多，已临时锁定，请 ${mins} 分钟后再试` }, 429);
  }
  if (!passcode || hashPasscode(passcode) !== task.adminPasscodeHash) {
    const count = (lock?.count || 0) + 1;
    await locks.setJSON(task.id, {
      count: count >= MAX_FAILS ? 0 : count,
      until: count >= MAX_FAILS ? Date.now() + LOCK_MS : 0,
    });
    return json({ ok: false, error: '管理口令不正确，仅发起人可操作！' }, 403);
  }
  if (lock && lock.count) await locks.delete(task.id);
  return null;
}

async function handleApiRequest(req: Request, context: WorkerContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, '') || '/';
  const method = req.method;
  const passcode = String(req.headers.get('x-admin-passcode') || '').trim();

  try {
    if (path === '/health' && method === 'GET') return json({ ok: true, cloud: true });

    // ---------- 发起人：历史任务摘要（仅返回本浏览器记得的 id，避免泄露他人通知）----------
    if (path === '/tasks' && method === 'GET') {
      const ids = (url.searchParams.get('ids') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 50);
      const tasks = (await Promise.all(ids.map((id) => tasksStore().get(id, { type: 'json' })))) as (Task | null)[];
      const out = [];
      for (const t of tasks) {
        if (!t) continue;
        const { blobs } =
          t.collectionMode === 'vote'
            ? await ballotsStore().list({ prefix: `${t.id}/` })
            : t.collectionMode === 'chain'
            ? await chainsStore().list({ prefix: `${t.id}/` })
            : t.collectionMode === 'schedule'
            ? await schedulesStore().list({ prefix: `${t.id}/` })
            : await subsStore().list({ prefix: `${t.id}/` });
        out.push({
          id: t.id,
          title: t.notice?.title || '未命名通知',
          deadline: t.notice?.deadline || '',
          deadlineAt: t.deadlineAt || '',
          collectionMode: t.collectionMode || 'info',
          sourceFileName: t.sourceFileName || '',
          updatedAt: t.updatedAt,
          submissionCount: blobs.length,
          rosterCount: Array.isArray(t.roster) ? t.roster.length : 0,
        });
      }
      return json({ ok: true, tasks: out.reverse() });
    }

    // ---------- 发起人全局工作空间：新发起人创建专属全局口令 ----------
    if (path === '/admin/workspace/register' && method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const code = String(body.passcode || '').trim();
      const displayName = String(body.displayName || '').trim().slice(0, 24);
      if (code.length < 6) {
        return json({ ok: false, error: '管理口令至少需要 6 位字符' }, 400);
      }
      if (WEAK_PASSCODES.has(code.toLowerCase())) {
        return json({ ok: false, error: '该口令过于简单容易与他人重复，请设置专属组合（如姓名缩写+数字）' }, 400);
      }
      const pHash = hashPasscode(code);
      const existingWs = (await workspacesStore().get(pHash, { type: 'json' })) as Task | null;
      const { blobs: taskBlobs } = await tasksStore().list();
      const allTasks = (
        await Promise.all(taskBlobs.map((b) => tasksStore().get(b.key, { type: 'json' }) as Promise<Task | null>))
      ).filter(Boolean) as Task[];
      const hasLegacyTasks = allTasks.some((t) => t.adminPasscodeHash === pHash);
      if (existingWs || hasLegacyTasks) {
        return json(
          { ok: false, exists: true, error: '该管理口令已被使用。若这是你之前设过的口令，请点「已有管理口令 · 直接登录」进入！' },
          409
        );
      }
      const ws = { passcodeHash: pHash, displayName: displayName || '通知发起人', createdAt: nowText() };
      await workspacesStore().setJSON(pHash, ws);
      return json({ ok: true, workspace: { displayName: ws.displayName }, tasks: [] });
    }

    // ---------- 发起人全局工作空间：老发起人凭全局口令总览全部历史通知 ----------
    if (path === '/admin/workspace/login' && method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const code = String(body.passcode || passcode || '').trim();
      if (code.length < 4) {
        return json({ ok: false, error: '请输入你的全局管理口令' }, 400);
      }
      const pHash = hashPasscode(code);
      const ws = (await workspacesStore().get(pHash, { type: 'json' })) as Task | null;
      const { blobs: taskBlobs } = await tasksStore().list();
      const allTasks = (
        await Promise.all(taskBlobs.map((b) => tasksStore().get(b.key, { type: 'json' }) as Promise<Task | null>))
      ).filter(Boolean) as Task[];
      const owned = allTasks.filter((t) => t.adminPasscodeHash === pHash);
      if (!ws && owned.length === 0) {
        return json(
          { ok: false, error: '未找到该口令对应的工作空间或历史通知，请检查口令或选择「我是首次使用」创建。' },
          404
        );
      }
      const summaries = await Promise.all(
        owned.map(async (t) => {
          const { blobs: subBlobs } =
            t.collectionMode === 'vote'
              ? await votersStore().list({ prefix: `${t.id}/` })
              : t.collectionMode === 'chain'
              ? await chainsStore().list({ prefix: `${t.id}/` })
              : t.collectionMode === 'schedule'
              ? await schedulesStore().list({ prefix: `${t.id}/` })
              : await subsStore().list({ prefix: `${t.id}/` });
          return {
            id: t.id,
            title: t.notice?.title || '未命名通知',
            deadline: t.notice?.deadline || '',
            deadlineAt: t.deadlineAt || '',
            collectionMode: t.collectionMode,
            sourceFileName: t.sourceFileName || '',
            updatedAt: t.updatedAt || t.createdAt || '',
            submissionCount: subBlobs.length,
            rosterCount: Array.isArray(t.roster) ? t.roster.length : 0,
            closed: Boolean(t.closed),
          };
        })
      );
      summaries.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return json({
        ok: true,
        workspace: { displayName: ws?.displayName || owned[0]?.notice?.sender || '通知发起人' },
        tasks: summaries,
      });
    }

    // ---------- 发起人：发布 ----------
    if (path === '/tasks' && method === 'POST') {
      const body = await req.json();
      const { notice, adminPasscode } = body;
      if (!notice || !adminPasscode || String(adminPasscode).trim().length < 6) {
        return json({ ok: false, error: '请填写通知内容，并设置至少 6 位管理口令' }, 400);
      }
      const id = `t_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const task: Task = {
        id,
        createdAt: nowText(),
        updatedAt: nowText(),
        adminPasscodeHash: hashPasscode(adminPasscode),
        notice: { ...notice, id },
        collectionMode: body.collectionMode || 'info',
        sourceFileName: body.sourceFileName || '',
        fields: Array.isArray(body.fields) ? body.fields : [],
        imageNamingRule: body.imageNamingRule || 'seq_id_name',
        roster: Array.isArray(body.roster) ? body.roster : [],
        deadlineAt: body.deadlineAt || '',
        maxSubmissions: Number(body.maxSubmissions || 0) || 0,
        webhookUrl: String(body.webhookUrl || '').trim(),
        templateXlsxBase64: body.templateXlsxBase64 || '',
        templateHeaderRowIndex: typeof body.templateHeaderRowIndex === 'number' ? body.templateHeaderRowIndex : 0,
        voteConfig: body.voteConfig || undefined,
        chainConfig: body.chainConfig || undefined,
        scheduleConfig: body.scheduleConfig || undefined,
        strictIdentity: Boolean(body.strictIdentity),
        lockDevice: Boolean(body.lockDevice),
      };
      await tasksStore().setJSON(id, task);
      return json({ ok: true, task: stripSecret(task) });
    }

    // ---------- 发起人：修改 ----------
    let m = path.match(/^\/tasks\/([^/]+)$/);
    if (m && method === 'PUT') {
      const id = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(id, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const body = await req.json();
      const updated: Task = {
        ...task,
        updatedAt: nowText(),
        notice: body.notice ? { ...body.notice, id } : task.notice,
        collectionMode: body.collectionMode ?? task.collectionMode,
        sourceFileName: body.sourceFileName ?? task.sourceFileName,
        fields: Array.isArray(body.fields) ? body.fields : task.fields,
        imageNamingRule: body.imageNamingRule ?? task.imageNamingRule,
        roster: Array.isArray(body.roster) ? body.roster : task.roster,
        deadlineAt: body.deadlineAt !== undefined ? body.deadlineAt : task.deadlineAt,
        maxSubmissions:
          body.maxSubmissions !== undefined ? Number(body.maxSubmissions || 0) || 0 : task.maxSubmissions || 0,
        webhookUrl: body.webhookUrl !== undefined ? String(body.webhookUrl || '').trim() : task.webhookUrl || '',
        templateXlsxBase64: body.templateXlsxBase64 !== undefined ? body.templateXlsxBase64 : task.templateXlsxBase64,
        templateHeaderRowIndex:
          body.templateHeaderRowIndex !== undefined ? body.templateHeaderRowIndex : task.templateHeaderRowIndex,
        voteConfig: body.voteConfig !== undefined ? body.voteConfig : task.voteConfig,
        chainConfig: body.chainConfig !== undefined ? body.chainConfig : task.chainConfig,
        scheduleConfig: body.scheduleConfig !== undefined ? body.scheduleConfig : task.scheduleConfig,
        closed: body.closed !== undefined ? Boolean(body.closed) : Boolean(task.closed),
        strictIdentity:
          body.strictIdentity !== undefined ? Boolean(body.strictIdentity) : Boolean(task.strictIdentity),
        lockDevice:
          body.lockDevice !== undefined ? Boolean(body.lockDevice) : Boolean(task.lockDevice),
      };
      await tasksStore().setJSON(id, updated);
      return json({ ok: true, task: stripSecret(updated) });
    }

    // ---------- 发起人：彻底删除任务及全部关联数据 ----------
    m = path.match(/^\/admin\/tasks\/([^/]+)$/);
    if (m && method === 'DELETE') {
      const id = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(id, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const stores = [subsStore(), votersStore(), ballotsStore(), chainsStore(), schedulesStore(), readsStore(), bindingsStore()];
      await Promise.all(
        stores.map(async (st) => {
          const { blobs } = await st.list({ prefix: `${id}/` });
          await Promise.all(blobs.map((b) => st.delete(b.key)));
        })
      );
      await tasksStore().delete(id);
      return json({ ok: true });
    }

    // ---------- 发起人：查看汇总（图片另行按人拉取，避免单次响应超过 6MB）----------
    m = path.match(/^\/admin\/tasks\/([^/]+)\/submissions$/);
    if (m && method === 'GET') {
      const id = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(id, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const items = (await listSubmissions(id)).map((s) => {
        const images: Record<string, { name: string; dataUrl: string }[]> = {};
        let imageCount = 0;
        for (const [k, arr] of Object.entries((s.images || {}) as Record<string, any[]>)) {
          images[k] = (arr || []).map((x) => ({ name: x.name, dataUrl: '' }));
          imageCount += (arr || []).length;
        }
        return { ...s, images, imageCount };
      });
      return json({ ok: true, task: stripSecret(task), items });
    }

    m = path.match(/^\/admin\/tasks\/([^/]+)\/submissions\/([^/]+)\/images$/);
    if (m && method === 'GET') {
      const id = decodeURIComponent(m[1]);
      const subId = decodeURIComponent(m[2]);
      const task = (await tasksStore().get(id, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const sub = (await subsStore().get(`${id}/${subId}`, { type: 'json' })) as Task | null;
      return json({ ok: true, images: sub?.images || {} });
    }

    // ---------- 发起人：内联修改某条提交记录（借鉴 NocoDB，免删重交）----------
    m = path.match(/^\/admin\/tasks\/([^/]+)\/submissions\/([^/]+)$/);
    if (m && method === 'PUT') {
      const id = decodeURIComponent(m[1]);
      const subId = decodeURIComponent(m[2]);
      const task = (await tasksStore().get(id, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const existing = (await subsStore().get(`${id}/${subId}`, { type: 'json' })) as Task | null;
      if (!existing) return json({ ok: false, error: '记录不存在' }, 404);
      const body = await req.json();
      const updatedSub = {
        ...existing,
        values: { ...(existing.values || {}), ...(body.values || {}) },
        reviewStatus: body.reviewStatus !== undefined ? body.reviewStatus : existing.reviewStatus,
        reviewNote: body.reviewNote !== undefined ? body.reviewNote : existing.reviewNote,
      };
      await subsStore().setJSON(`${id}/${subId}`, updatedSub);
      return json({ ok: true, item: updatedSub });
    }

    // ---------- 发起人：删除一条 ----------
    m = path.match(/^\/admin\/tasks\/([^/]+)\/submissions\/([^/]+)$/);
    if (m && method === 'DELETE') {
      const id = decodeURIComponent(m[1]);
      const subId = decodeURIComponent(m[2]);
      const task = (await tasksStore().get(id, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      await subsStore().delete(`${id}/${subId}`);
      return json({ ok: true });
    }

    // ---------- 同学：只读读取通知（附带当前已报人数用于名额显示）----------
    m = path.match(/^\/public\/tasks\/([^/]+)$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '该通知任务不存在或已下线' }, 404);
      let currentCount = 0;
      if (task.maxSubmissions && task.maxSubmissions > 0) {
        const { blobs } =
          task.collectionMode === 'chain'
            ? await chainsStore().list({ prefix: `${taskId}/` })
            : await subsStore().list({ prefix: `${taskId}/` });
        currentCount = blobs.length;
      }
      return json({ ok: true, task: { ...stripForStudent(task), currentCount } });
    }

    // ---------- 同学：提交（到期锁单 + 防重复 + 覆盖更新）----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/submit$/);
    if (m && method === 'POST') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '该通知任务不存在' }, 404);
      if (task.closed) {
        return json({ ok: false, closed: true, error: '发起人已停止本次收集，无法继续提交' }, 410);
      }

      if (task.deadlineAt) {
        // datetime-local 无时区，按北京时间解释
        const ms = Date.parse(`${task.deadlineAt}:00+08:00`);
        if (!Number.isNaN(ms) && Date.now() > ms) {
          return json(
            { ok: false, expired: true, error: `本次收集已于 ${String(task.deadlineAt).replace('T', ' ')} 截止，如需补交请联系发起人！` },
            410
          );
        }
      }

      const raw = await req.text();
      if (raw.length > MAX_BODY_BYTES) {
        return json({ ok: false, error: '图片总体积过大，请减少图片数量后重试' }, 413);
      }
      const body = JSON.parse(raw || '{}');
      if (!body.submission) return json({ ok: false, error: '缺少提交数据' }, 400);

      // 门禁核验模式下：校验当前操作人已通过群内名单身份核验（防外人），但允许表单内姓名/学号等字段自由编辑（如多人参赛）
      if (task.strictIdentity) {
        const token = String(body.clientToken || '').trim();
        const dRec = token
          ? ((await bindingsStore().get(`${taskId}/d_${hashPasscode(token)}`, { type: 'json' })) as Task | null)
          : null;
        if (!dRec) {
          return json({ ok: false, error: '请先完成本人身份核验后再提交' }, 403);
        }
        body.submission.verifiedSubmitter = dRec.name;
      }

      const key = getSubmitterKey(task, body.submission.values);
      const allSubs = await listSubmissions(taskId);
      const existing = key ? allSubs.find((s) => getSubmitterKey(task, s.values) === key) : null;

      // 名额上限校验（借鉴 OpnForm：仅拦截新增，允许已报者覆盖修改）
      if (!existing && task.maxSubmissions && task.maxSubmissions > 0 && allSubs.length >= task.maxSubmissions) {
        return json(
          { ok: false, full: true, error: `名额已满（限报 ${task.maxSubmissions} 人），已停止提交！` },
          410
        );
      }

      if (existing && !body.overwrite) {
        return json(
          {
            ok: false,
            duplicate: true,
            existingSubmittedAt: existing.submittedAt,
            error: `检测到你已于 ${existing.submittedAt} 提交过，是否覆盖更新为最新内容？`,
          },
          409
        );
      }

      const receiptCode = `R${Date.now().toString().slice(-6)}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
      const subId = existing ? existing.id : `sub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const record = {
        values: body.submission.values || {},
        images: body.submission.images || {},
        id: subId,
        noticeId: taskId,
        receiptCode,
        submittedAt: nowText(),
        createdMs: existing ? existing.createdMs : Date.now(),
      };
      await subsStore().setJSON(`${taskId}/${subId}`, record);
      // 以最后一次操作为准：一旦正式提交表单，自动将已读状态更新为普通 'read'（清除此前误点的 'not_applicable'）
      const submitNameField = (task.fields || []).find((f: any) => /姓名/.test(f.label));
      const submitName = submitNameField ? String(record.values?.[submitNameField.id] || '').trim() : '';
      if (submitName) {
        const rKey = hashPasscode(`${taskId}:n:${submitName.toLowerCase()}`);
        const prevRead = (await readsStore().get(`${taskId}/${rKey}`, { type: 'json' })) as Task | null;
        await readsStore().setJSON(`${taskId}/${rKey}`, {
          id: rKey,
          name: submitName,
          status: 'read',
          readAt: prevRead?.readAt || nowText(),
          lastReadAt: nowText(),
          createdMs: prevRead?.createdMs || Date.now(),
        });
      }
      if (task.webhookUrl) {
        const who = Object.values(record.values).filter(Boolean).slice(0, 2).join(' / ') || '有同学';
        context.waitUntil(
          fireWebhook(
            task.webhookUrl,
            `【简明见微】《${task.notice?.title}》收到新提交：${who}（当前共 ${existing ? allSubs.length : allSubs.length + 1} 人）`
          )
        );
      }
      return json({ ok: true, updated: Boolean(existing), receiptCode, submittedAt: record.submittedAt });
    }

    // ---------- 同学：匿名投票（选民签到与匿名票箱物理彻底分离）----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/vote$/);
    if (m && method === 'POST') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task || task.collectionMode !== 'vote' || !task.voteConfig) {
        return json({ ok: false, error: '该投票任务不存在' }, 404);
      }
      if (task.closed) {
        return json({ ok: false, closed: true, error: '发起人已结束本次投票' }, 410);
      }
      if (task.deadlineAt) {
        const ms = Date.parse(`${task.deadlineAt}:00+08:00`);
        if (!Number.isNaN(ms) && Date.now() > ms) {
          return json({ ok: false, expired: true, error: '本次投票已截止' }, 410);
        }
      }
      const body = await req.json();
      const voterName = String(body.voterName || '').trim();
      const verifyCode = String(body.verifyCode || '').trim();
      const choices: string[] = Array.isArray(body.choices)
        ? Array.from(new Set(body.choices.map((c: unknown) => String(c).trim()).filter(Boolean)))
        : [];
      const validOptions: string[] = Array.isArray(task.voteConfig.options) ? task.voteConfig.options : [];
      const maxSelect = Math.max(1, Number(task.voteConfig.maxSelect || 1));

      if (choices.length === 0 || choices.length > maxSelect) {
        return json({ ok: false, error: `请选择 1 至 ${maxSelect} 个选项` }, 400);
      }
      if (choices.some((c) => !validOptions.includes(c))) {
        return json({ ok: false, error: '包含无效的投票选项' }, 400);
      }

      // 1) 选民核验与防冒名（若花名册行含“姓名 学号/校验码”，强制比对后4位防冒名顶替！）
      const roster: string[] = Array.isArray(task.roster) ? task.roster : [];
      const isAnonymous = task.voteConfig.anonymous !== false;
      const trackVoters = task.voteConfig.trackVoters !== false;
      let voterKeyHash = '';
      let matchedName = voterName;

      if (trackVoters || !isAnonymous) {
        if (!voterName) return json({ ok: false, error: '请输入你的姓名' }, 400);
        if (task.voteConfig.requireRoster && roster.length > 0) {
          const parsedRoster = roster.map((line) => {
            const parts = String(line).trim().split(/[\s,，\t]+/).filter(Boolean);
            return { name: parts[0] || '', code: parts[1] || '' };
          });
          const found = parsedRoster.find((r) => r.name.toLowerCase() === voterName.toLowerCase());
          if (!found) {
            return json({ ok: false, error: '你不在本次投票的选民名单中，无法投票' }, 403);
          }
          if (found.code) {
            const expectedTail = found.code.slice(-4).toLowerCase();
            const inputLow = verifyCode.toLowerCase();
            if (!inputLow || (inputLow !== found.code.toLowerCase() && inputLow !== expectedTail)) {
              return json({ ok: false, error: '学号后4位/核验码不匹配，无法通过防冒名验证！' }, 403);
            }
          }
          matchedName = found.name;
        }
        voterKeyHash = hashPasscode(`${taskId}:${matchedName.toLowerCase()}`);
      } else {
        const clientToken = String(body.clientToken || '').trim();
        if (!clientToken) return json({ ok: false, error: '缺少投票凭证' }, 400);
        voterKeyHash = hashPasscode(`${taskId}:${clientToken.toLowerCase()}`);
      }

      // 原子检查是否已投过票
      const existingVoter = await votersStore().get(`${taskId}/${voterKeyHash}`, { type: 'json' });
      if (existingVoter) {
        return json({ ok: false, duplicate: true, error: '你已经投过票了，每人仅限 1 票！' }, 409);
      }
      await votersStore().setJSON(`${taskId}/${voterKeyHash}`, {
        name: trackVoters || !isAnonymous ? matchedName : '匿名选民',
        votedAt: nowText(),
      });

      // 2) 写入票箱：匿名投票绝不保存任何身份信息；仅实名投票保存 voterName
      const ballotCode = `B-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      await ballotsStore().setJSON(
        `${taskId}/${ballotCode}`,
        isAnonymous
          ? { choices }
          : { choices, voterName: matchedName, votedAt: nowText() }
      );

      return json({ ok: true, ballotCode });
    }

    // ---------- 同学：查看投票统计（仅返回汇总票数，若发起人开启隐藏则不返回）----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/vote-results$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task || task.collectionMode !== 'vote' || !task.voteConfig) {
        return json({ ok: false, error: '投票任务不存在' }, 404);
      }
      const isExpired = Boolean(
        task.deadlineAt && !Number.isNaN(Date.parse(`${task.deadlineAt}:00+08:00`)) && Date.now() > Date.parse(`${task.deadlineAt}:00+08:00`)
      );
      if (task.voteConfig.hideLiveResults && !task.voteConfig.resultsPublished && !isExpired) {
        const { blobs } = await ballotsStore().list({ prefix: `${taskId}/` });
        return json({ ok: true, totalBallots: blobs.length, counts: {}, hidden: true });
      }
      const { blobs } = await ballotsStore().list({ prefix: `${taskId}/` });
      const ballots = await Promise.all(blobs.map((b) => ballotsStore().get(b.key, { type: 'json' }) as Promise<{ choices: string[] } | null>));
      const counts: Record<string, number> = {};
      for (const opt of task.voteConfig.options || []) counts[opt] = 0;
      for (const b of ballots) {
        for (const c of b?.choices || []) counts[c] = (counts[c] || 0) + 1;
      }
      return json({ ok: true, totalBallots: ballots.filter(Boolean).length, counts, hidden: false });
    }

    // ---------- 发起人：查看匿名投票汇总（可看谁投了/谁没投 + 总票数，绝对看不到谁投给谁）----------
    m = path.match(/^\/admin\/tasks\/([^/]+)\/vote-summary$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;

      const [voterList, ballotList] = await Promise.all([
        votersStore().list({ prefix: `${taskId}/` }),
        ballotsStore().list({ prefix: `${taskId}/` }),
      ]);
      const [voters, ballots] = await Promise.all([
        Promise.all(voterList.blobs.map((b) => votersStore().get(b.key, { type: 'json' }) as Promise<{ name: string } | null>)),
        Promise.all(
          ballotList.blobs.map(
            (b) =>
              ballotsStore().get(b.key, { type: 'json' }) as Promise<{
                choices: string[];
                voterName?: string;
                votedAt?: string;
              } | null>
          )
        ),
      ]);
      const counts: Record<string, number> = {};
      for (const opt of task.voteConfig?.options || []) counts[opt] = 0;
      for (const b of ballots) {
        for (const c of b?.choices || []) counts[c] = (counts[c] || 0) + 1;
      }
      const isAnonymous = task.voteConfig?.anonymous !== false;
      const votedNames = voters.filter(Boolean).map((v) => v!.name);
      const namedBallots = isAnonymous
        ? undefined
        : ballots
            .filter((b): b is { choices: string[]; voterName?: string; votedAt?: string } => Boolean(b))
            .map((b) => ({
              voterName: b.voterName || '未知',
              choices: b.choices || [],
              votedAt: b.votedAt || '',
            }));
      return json({
        ok: true,
        task: stripSecret(task),
        totalBallots: ballots.filter(Boolean).length,
        counts,
        votedNames,
        namedBallots,
      });
    }

    // ---------- 接龙（群接龙）：读取公开接龙列表 ----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/chain$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task || task.collectionMode !== 'chain') {
        return json({ ok: false, error: '接龙任务不存在' }, 404);
      }
      const { blobs } = await chainsStore().list({ prefix: `${taskId}/` });
      if (task.chainConfig && !task.chainConfig.showPublicList) {
        return json({ ok: true, entries: [], total: blobs.length, hidden: true });
      }
      const rawEntries = (await Promise.all(
        blobs.map((b) => chainsStore().get(b.key, { type: 'json' }) as Promise<Task | null>)
      )).filter(Boolean) as Task[];
      rawEntries.sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
      return json({
        ok: true,
        total: rawEntries.length,
        entries: rawEntries.map((e) => ({
          id: e.id,
          name: e.name,
          note: e.note || '',
          submittedAt: e.submittedAt,
        })),
      });
    }

    // ---------- 接龙（群接龙）：同学参与接龙（同姓名自动覆盖防重）----------
    if (m && method === 'POST') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task || task.collectionMode !== 'chain') {
        return json({ ok: false, error: '接龙任务不存在' }, 404);
      }
      if (task.closed) {
        return json({ ok: false, closed: true, error: '发起人已结束本次接龙' }, 410);
      }
      if (task.deadlineAt) {
        const ms = Date.parse(`${task.deadlineAt}:00+08:00`);
        if (!Number.isNaN(ms) && Date.now() > ms) {
          return json({ ok: false, expired: true, error: '本次接龙已截止' }, 410);
        }
      }
      const body = await req.json();
      let name = String(body.name || '').trim();
      const note = String(body.note || '').trim();
      if (task.strictIdentity) {
        const token = String(body.clientToken || '').trim();
        const dRec = token
          ? ((await bindingsStore().get(`${taskId}/d_${hashPasscode(token)}`, { type: 'json' })) as Task | null)
          : null;
        if (!dRec) return json({ ok: false, error: '请先完成本人身份核验后再接龙' }, 403);
        if (name && name.toLowerCase() !== String(dRec.name).toLowerCase()) {
          return json({ ok: false, error: `本机已绑定「${dRec.name}」，不可替他人接龙！` }, 403);
        }
        name = dRec.name;
      }
      if (!name) return json({ ok: false, error: '请填写你的姓名' }, 400);
      if (task.chainConfig?.noteRequired && !note) {
        return json({ ok: false, error: `请填写${task.chainConfig.noteLabel || '接龙内容'}` }, 400);
      }
      const keyHash = hashPasscode(`${taskId}:${name.toLowerCase()}`);
      const existing = (await chainsStore().get(`${taskId}/${keyHash}`, { type: 'json' })) as Task | null;
      const entry = {
        id: keyHash,
        name,
        note,
        submittedAt: nowText(),
        createdMs: existing?.createdMs || Date.now(),
      };
      await chainsStore().setJSON(`${taskId}/${keyHash}`, entry);
      return json({ ok: true, updated: Boolean(existing), entry });
    }

    // ---------- 发起人：查看全部接龙明细 & 删除 ----------
    m = path.match(/^\/admin\/tasks\/([^/]+)\/chain$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const { blobs } = await chainsStore().list({ prefix: `${taskId}/` });
      const entries = (await Promise.all(
        blobs.map((b) => chainsStore().get(b.key, { type: 'json' }) as Promise<Task | null>)
      )).filter(Boolean) as Task[];
      entries.sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
      return json({ ok: true, task: stripSecret(task), entries });
    }

    m = path.match(/^\/admin\/tasks\/([^/]+)\/chain\/([^/]+)$/);
    if (m && method === 'DELETE') {
      const taskId = decodeURIComponent(m[1]);
      const entryId = decodeURIComponent(m[2]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      await chainsStore().delete(`${taskId}/${entryId}`);
      return json({ ok: true });
    }

    // ---------- 群约时间排期（借鉴 Framadate）----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/schedule$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task || task.collectionMode !== 'schedule') {
        return json({ ok: false, error: '约时间任务不存在' }, 404);
      }
      const { blobs } = await schedulesStore().list({ prefix: `${taskId}/` });
      const items = (await Promise.all(
        blobs.map((b) => schedulesStore().get(b.key, { type: 'json' }) as Promise<Task | null>)
      )).filter(Boolean) as Task[];
      items.sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
      return json({ ok: true, items });
    }

    if (m && method === 'POST') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task || task.collectionMode !== 'schedule') {
        return json({ ok: false, error: '约时间任务不存在' }, 404);
      }
      if (task.closed) {
        return json({ ok: false, closed: true, error: '发起人已结束本次约时间' }, 410);
      }
      if (task.deadlineAt) {
        const ms = Date.parse(`${task.deadlineAt}:00+08:00`);
        if (!Number.isNaN(ms) && Date.now() > ms) {
          return json({ ok: false, expired: true, error: '本次约时间已截止' }, 410);
        }
      }
      const body = await req.json();
      let name = String(body.name || '').trim();
      const availableSlots: string[] = Array.isArray(body.availableSlots)
        ? body.availableSlots.map((s: unknown) => String(s).trim()).filter(Boolean)
        : [];
      if (task.strictIdentity) {
        const token = String(body.clientToken || '').trim();
        const dRec = token
          ? ((await bindingsStore().get(`${taskId}/d_${hashPasscode(token)}`, { type: 'json' })) as Task | null)
          : null;
        if (!dRec) return json({ ok: false, error: '请先完成本人身份核验后再提交' }, 403);
        if (name && name.toLowerCase() !== String(dRec.name).toLowerCase()) {
          return json({ ok: false, error: `本机已绑定「${dRec.name}」，不可替他人提交！` }, 403);
        }
        name = dRec.name;
      }
      if (!name) return json({ ok: false, error: '请填写你的姓名' }, 400);
      if (availableSlots.length === 0) return json({ ok: false, error: '请至少勾选 1 个你有空的时段' }, 400);
      const keyHash = hashPasscode(`${taskId}:${name.toLowerCase()}`);
      const existing = (await schedulesStore().get(`${taskId}/${keyHash}`, { type: 'json' })) as Task | null;
      const item = {
        id: keyHash,
        name,
        availableSlots,
        submittedAt: nowText(),
        createdMs: existing?.createdMs || Date.now(),
      };
      await schedulesStore().setJSON(`${taskId}/${keyHash}`, item);
      return json({ ok: true, updated: Boolean(existing), item });
    }

    m = path.match(/^\/admin\/tasks\/([^/]+)\/schedule$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const { blobs } = await schedulesStore().list({ prefix: `${taskId}/` });
      const items = (await Promise.all(
        blobs.map((b) => schedulesStore().get(b.key, { type: 'json' }) as Promise<Task | null>)
      )).filter(Boolean) as Task[];
      items.sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
      return json({ ok: true, task: stripSecret(task), items });
    }

    m = path.match(/^\/admin\/tasks\/([^/]+)\/schedule\/([^/]+)$/);
    if (m && method === 'DELETE') {
      const taskId = decodeURIComponent(m[1]);
      const entryId = decodeURIComponent(m[2]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      await schedulesStore().delete(`${taskId}/${entryId}`);
      return json({ ok: true });
    }

    // ---------- 已读回执：同学打开或确认已读 ----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/read$/);
    if (m && method === 'POST') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const body = await req.json().catch(() => ({}));
      const readerName = String(body.readerName || '').trim().slice(0, 40);
      const clientToken = String(body.clientToken || '').trim().slice(0, 64);
      const nextStatus = body.status === 'not_applicable' ? 'not_applicable' : 'read';
      const forceStatus = Boolean(body.forceStatus);
      if (!readerName && !clientToken) {
        return json({ ok: false, error: '缺少已读标识' }, 400);
      }
      const key = readerName
        ? hashPasscode(`${taskId}:n:${readerName.toLowerCase()}`)
        : hashPasscode(`${taskId}:c:${clientToken}`);
      const existing = (await readsStore().get(`${taskId}/${key}`, { type: 'json' })) as Task | null;
      const receipt = {
        id: key,
        name: readerName,
        status: forceStatus
          ? nextStatus
          : nextStatus === 'not_applicable'
          ? 'not_applicable'
          : existing?.status === 'not_applicable'
          ? 'not_applicable'
          : 'read',
        readAt: existing?.readAt || nowText(),
        lastReadAt: nowText(),
        createdMs: existing?.createdMs || Date.now(),
      };
      await readsStore().setJSON(`${taskId}/${key}`, receipt);
      return json({ ok: true, receipt });
    }

    // ---------- 已读回执：发起人实时查看谁已读 / 谁未读 ----------
    m = path.match(/^\/admin\/tasks\/([^/]+)\/reads$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const { blobs } = await readsStore().list({ prefix: `${taskId}/` });
      const all = (
        await Promise.all(
          blobs.map((b) => readsStore().get(b.key, { type: 'json' }) as Promise<Task | null>)
        )
      ).filter(Boolean) as Task[];
      all.sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
      const named = all
        .filter((r) => Boolean(r.name))
        .map((r) => ({
          id: r.id,
          name: r.name,
          readAt: r.readAt,
          createdMs: r.createdMs,
          status: r.status === 'not_applicable' ? 'not_applicable' : 'read',
        }));
      return json({ ok: true, reads: named, totalViews: all.length });
    }

    // ---------- 严格防代填：只读查询本机当前绑定态（绝不自动重绑，确保发起人解绑后手机立刻可改绑！）----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/check-binding$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const token = String(url.searchParams.get('clientToken') || '').trim();
      if (!token) return json({ ok: true, bound: false });
      const dRec = (await bindingsStore().get(`${taskId}/d_${hashPasscode(token)}`, {
        type: 'json',
      })) as Task | null;
      if (!dRec?.name) return json({ ok: true, bound: false });
      return json({ ok: true, bound: true, matchedName: dRec.name, boundAt: dRec.boundAt });
    }

    // ---------- 严格防代填：同学核验并绑定「一机一人」设备通行证（首次即 1 秒记已读）----------
    m = path.match(/^\/public\/tasks\/([^/]+)\/verify-identity$/);
    if (m && method === 'POST') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const body = await req.json().catch(() => ({}));
      const res = await verifyAndBindIdentity(
        task,
        String(body.name || ''),
        String(body.verifyCode || ''),
        String(body.clientToken || '')
      );
      if (!res.ok) return json({ ok: false, error: res.error }, res.status);

      const readKey = hashPasscode(`${taskId}:n:${res.matchedName.toLowerCase()}`);
      const existingRead = (await readsStore().get(`${taskId}/${readKey}`, { type: 'json' })) as Task | null;
      await readsStore().setJSON(`${taskId}/${readKey}`, {
        id: readKey,
        name: res.matchedName,
        readAt: existingRead?.readAt || nowText(),
        lastReadAt: nowText(),
        createdMs: existingRead?.createdMs || Date.now(),
      });
      return json({ ok: true, matchedName: res.matchedName, boundAt: res.boundAt });
    }

    // ---------- 发起人：查看已绑定设备列表 & 一键重置某同学设备绑定（换新手机兜底）----------
    m = path.match(/^\/admin\/tasks\/([^/]+)\/bindings$/);
    if (m && method === 'GET') {
      const taskId = decodeURIComponent(m[1]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const { blobs } = await bindingsStore().list({ prefix: `${taskId}/p_` });
      const items = (
        await Promise.all(
          blobs.map((b) => bindingsStore().get(b.key, { type: 'json' }) as Promise<Task | null>)
        )
      )
        .filter(Boolean)
        .map((r: any) => ({ name: r.name, boundAt: r.boundAt }));
      return json({ ok: true, bindings: items });
    }

    m = path.match(/^\/admin\/tasks\/([^/]+)\/bindings\/([^/]+)$/);
    if (m && method === 'DELETE') {
      const taskId = decodeURIComponent(m[1]);
      const memberName = decodeURIComponent(m[2]);
      const task = (await tasksStore().get(taskId, { type: 'json' })) as Task | null;
      if (!task) return json({ ok: false, error: '任务不存在' }, 404);
      const denied = await checkAdmin(task, passcode);
      if (denied) return denied;
      const pKey = `${taskId}/p_${hashPasscode(memberName.trim().toLowerCase())}`;
      const pRec = (await bindingsStore().get(pKey, { type: 'json' })) as Task | null;
      if (pRec?.token) {
        await bindingsStore().delete(`${taskId}/d_${hashPasscode(pRec.token)}`);
      }
      await bindingsStore().delete(pKey);
      return json({ ok: true });
    }

    return json({ ok: false, error: 'Not Found' }, 404);
  } catch (err) {
    console.error('[api] error', err);
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
};


export default {
  async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      activeDb = env.NV_DB;
      return await handleApiRequest(request, ctx);
    }
    return await env.ASSETS.fetch(request);
  },
};

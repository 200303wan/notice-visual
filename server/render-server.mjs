import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENTRY_POINT = path.join(ROOT_DIR, 'src', 'remotion', 'index.ts');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');
const SUBMISSIONS_FILE = path.join(DATA_DIR, 'submissions.json');
const READS_FILE = path.join(DATA_DIR, 'reads.json');
const BINDINGS_FILE = path.join(DATA_DIR, 'bindings.json');
const WORKSPACES_FILE = path.join(DATA_DIR, 'workspaces.json');
const PORT = Number(process.env.RENDER_PORT || 3456);

const WEAK_PASSCODES = new Set([
  '123456', '654321', '000000', '111111', '222222', '333333', '444444',
  '555555', '666666', '777777', '888888', '999999', '12345678', 'abcdef', 'password',
]);

let cachedBundleLocation = null;

function ensureDataFiles() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(TASKS_FILE)) fs.writeFileSync(TASKS_FILE, '[]', 'utf8');
  if (!fs.existsSync(SUBMISSIONS_FILE)) fs.writeFileSync(SUBMISSIONS_FILE, '[]', 'utf8');
  if (!fs.existsSync(READS_FILE)) fs.writeFileSync(READS_FILE, '[]', 'utf8');
  if (!fs.existsSync(BINDINGS_FILE)) fs.writeFileSync(BINDINGS_FILE, '[]', 'utf8');
  if (!fs.existsSync(WORKSPACES_FILE)) fs.writeFileSync(WORKSPACES_FILE, '[]', 'utf8');
}

function readJsonFile(filePath) {
  ensureDataFiles();
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonFile(filePath, data) {
  ensureDataFiles();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function hashPasscode(code) {
  return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

function stripSecret(task) {
  const { adminPasscodeHash, ...pub } = task;
  return pub;
}

/** 仅向同学端暴露必要字段（隐藏口令哈希、花名册与原模板 base64 减小传输） */
function stripForStudent(task) {
  const { adminPasscodeHash, roster, templateXlsxBase64, ...studentPub } = task;
  const hasVerifyCodes =
    Array.isArray(roster) &&
    roster.some((line) => String(line).trim().split(/[\s,，\t]+/).length >= 2);
  return { ...studentPub, hasVerifyCodes };
}

/** 提取一条提交记录的身份指纹（优先学号，其次姓名），用于防重复提交与覆盖更新 */
function getSubmitterKey(task, values) {
  const fields = Array.isArray(task.fields) ? task.fields : [];
  const idField = fields.find((f) => /学号/.test(f.label));
  const nameField = fields.find((f) => /姓名/.test(f.label));
  const idVal = idField ? String(values?.[idField.id] || '').trim().toLowerCase() : '';
  const nameVal = nameField ? String(values?.[nameField.id] || '').trim().toLowerCase() : '';
  if (idVal) return `id:${idVal}`;
  if (nameVal) return `name:${nameVal}`;
  return '';
}

function findLocalBrowser() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function getBundleLocation() {
  if (cachedBundleLocation && fs.existsSync(cachedBundleLocation)) {
    return cachedBundleLocation;
  }
  cachedBundleLocation = await bundle({ entryPoint: ENTRY_POINT });
  return cachedBundleLocation;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Passcode');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;
  const passcodeHeader = String(req.headers['x-admin-passcode'] || '').trim();

  // 返回本机局域网 IP，供发起人生成手机可访问的分享链接
  if (pathname === '/api/network-info' && req.method === 'GET') {
    const ips = [];
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const n of nets[name] || []) {
        if (
          n.family === 'IPv4' &&
          !n.internal &&
          !n.address.startsWith('169.254.') &&
          !n.address.startsWith('198.18.') // 过滤 VPN/代理虚拟网卡
        ) {
          ips.push(n.address);
        }
      }
    }
    sendJson(res, 200, { ok: true, ips });
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, browser: findLocalBrowser() || 'remotion-default' });
    return;
  }

  // 发起人全局工作空间：新发起人注册专属全局口令
  if (pathname === '/api/admin/workspace/register' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const code = String(body.passcode || '').trim();
      const displayName = String(body.displayName || '').trim().slice(0, 24);
      if (code.length < 6) {
        sendJson(res, 400, { ok: false, error: '管理口令至少需要 6 位字符' });
        return;
      }
      if (WEAK_PASSCODES.has(code.toLowerCase())) {
        sendJson(res, 400, { ok: false, error: '该口令过于简单容易与他人重复，请设置专属组合（如姓名缩写+数字）' });
        return;
      }
      const pHash = hashPasscode(code);
      const allWs = readJsonFile(WORKSPACES_FILE);
      const allTasks = readJsonFile(TASKS_FILE);
      if (allWs.some((w) => w.passcodeHash === pHash) || allTasks.some((t) => t.adminPasscodeHash === pHash)) {
        sendJson(res, 409, {
          ok: false,
          exists: true,
          error: '该管理口令已被使用。若这是你之前设过的口令，请点「已有管理口令 · 直接登录」进入！',
        });
        return;
      }
      const ws = {
        passcodeHash: pHash,
        displayName: displayName || '通知发起人',
        createdAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      };
      allWs.push(ws);
      writeJsonFile(WORKSPACES_FILE, allWs);
      sendJson(res, 200, { ok: true, workspace: { displayName: ws.displayName }, tasks: [] });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 发起人全局工作空间：老发起人凭全局口令总览全部历史通知
  if (pathname === '/api/admin/workspace/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const code = String(body.passcode || passcodeHeader || '').trim();
      if (code.length < 4) {
        sendJson(res, 400, { ok: false, error: '请输入你的全局管理口令' });
        return;
      }
      const pHash = hashPasscode(code);
      const ws = readJsonFile(WORKSPACES_FILE).find((w) => w.passcodeHash === pHash);
      const allTasks = readJsonFile(TASKS_FILE);
      const owned = allTasks.filter((t) => t.adminPasscodeHash === pHash);
      if (!ws && owned.length === 0) {
        sendJson(res, 404, {
          ok: false,
          error: '未找到该口令对应的工作空间或历史通知，请检查口令或选择「我是首次使用」创建。',
        });
        return;
      }
      const allSubs = readJsonFile(SUBMISSIONS_FILE);
      const summaries = owned
        .map((t) => ({
          id: t.id,
          title: t.notice?.title || '未命名通知',
          deadline: t.notice?.deadline || '',
          deadlineAt: t.deadlineAt || '',
          collectionMode: t.collectionMode,
          sourceFileName: t.sourceFileName || '',
          updatedAt: t.updatedAt || t.createdAt || '',
          submissionCount: allSubs.filter((s) => s.noticeId === t.id).length,
          rosterCount: Array.isArray(t.roster) ? t.roster.length : 0,
          closed: Boolean(t.closed),
        }))
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      sendJson(res, 200, {
        ok: true,
        workspace: { displayName: ws?.displayName || owned[0]?.notice?.sender || '通知发起人' },
        tasks: summaries,
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 获取历史任务列表摘要
  if (pathname === '/api/tasks' && req.method === 'GET') {
    const tasks = readJsonFile(TASKS_FILE);
    const subs = readJsonFile(SUBMISSIONS_FILE);
    const summaries = tasks.map((t) => ({
      id: t.id,
      title: t.notice?.title || '未命名通知',
      deadline: t.notice?.deadline || '',
      deadlineAt: t.deadlineAt || '',
      collectionMode: t.collectionMode || 'info',
      sourceFileName: t.sourceFileName || '',
      updatedAt: t.updatedAt,
      submissionCount: subs.filter((s) => s.noticeId === t.id).length,
      rosterCount: Array.isArray(t.roster) ? t.roster.length : 0,
    }));
    sendJson(res, 200, { ok: true, tasks: summaries.reverse() });
    return;
  }

  // 发起人发布新任务
  if (pathname === '/api/tasks' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const {
        notice,
        collectionMode,
        sourceFileName,
        fields,
        imageNamingRule,
        adminPasscode,
        roster,
        deadlineAt,
        templateXlsxBase64,
        templateHeaderRowIndex,
      } = body;
      if (!notice || !adminPasscode || String(adminPasscode).trim().length < 4) {
        sendJson(res, 400, { ok: false, error: '请填写通知内容，并设置至少 4 位管理口令' });
        return;
      }

      const now = new Date().toLocaleString('zh-CN', { hour12: false });
      const id = `t_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const newTask = {
        id,
        createdAt: now,
        updatedAt: now,
        adminPasscodeHash: hashPasscode(adminPasscode),
        notice: { ...notice, id },
        collectionMode: collectionMode || 'info',
        sourceFileName: sourceFileName || '',
        fields: Array.isArray(fields) ? fields : [],
        imageNamingRule: imageNamingRule || 'seq_id_name',
        roster: Array.isArray(roster) ? roster : [],
        deadlineAt: deadlineAt || '',
        templateXlsxBase64: templateXlsxBase64 || '',
        templateHeaderRowIndex: typeof templateHeaderRowIndex === 'number' ? templateHeaderRowIndex : 0,
        strictIdentity: Boolean(body.strictIdentity),
        lockDevice: Boolean(body.lockDevice),
      };

      const tasks = readJsonFile(TASKS_FILE);
      tasks.push(newTask);
      writeJsonFile(TASKS_FILE, tasks);

      sendJson(res, 200, { ok: true, task: stripSecret(newTask) });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 发起人更新任务（严格口令鉴权）
  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch && req.method === 'PUT') {
    try {
      const taskId = decodeURIComponent(taskMatch[1]);
      const tasks = readJsonFile(TASKS_FILE);
      const idx = tasks.findIndex((t) => t.id === taskId);
      if (idx === -1) {
        sendJson(res, 404, { ok: false, error: '任务不存在' });
        return;
      }
      if (!passcodeHeader || hashPasscode(passcodeHeader) !== tasks[idx].adminPasscodeHash) {
        sendJson(res, 403, { ok: false, error: '管理口令不正确，无权修改该通知！' });
        return;
      }
      const body = await readJsonBody(req);
      const updated = {
        ...tasks[idx],
        updatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
        notice: body.notice ? { ...body.notice, id: taskId } : tasks[idx].notice,
        collectionMode: body.collectionMode ?? tasks[idx].collectionMode,
        sourceFileName: body.sourceFileName ?? tasks[idx].sourceFileName,
        fields: Array.isArray(body.fields) ? body.fields : tasks[idx].fields,
        imageNamingRule: body.imageNamingRule ?? tasks[idx].imageNamingRule,
        roster: Array.isArray(body.roster) ? body.roster : tasks[idx].roster,
        deadlineAt: body.deadlineAt !== undefined ? body.deadlineAt : tasks[idx].deadlineAt,
        closed: body.closed !== undefined ? Boolean(body.closed) : Boolean(tasks[idx].closed),
        strictIdentity:
          body.strictIdentity !== undefined ? Boolean(body.strictIdentity) : Boolean(tasks[idx].strictIdentity),
        lockDevice:
          body.lockDevice !== undefined ? Boolean(body.lockDevice) : Boolean(tasks[idx].lockDevice),
        templateXlsxBase64:
          body.templateXlsxBase64 !== undefined
            ? body.templateXlsxBase64
            : tasks[idx].templateXlsxBase64,
        templateHeaderRowIndex:
          body.templateHeaderRowIndex !== undefined
            ? body.templateHeaderRowIndex
            : tasks[idx].templateHeaderRowIndex,
      };
      tasks[idx] = updated;
      writeJsonFile(TASKS_FILE, tasks);
      sendJson(res, 200, { ok: true, task: stripSecret(updated) });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 发起人查看全班汇总（严格口令鉴权）
  const adminSubMatch = pathname.match(/^\/api\/admin\/tasks\/([^/]+)\/submissions$/);
  if (adminSubMatch && req.method === 'GET') {
    const taskId = decodeURIComponent(adminSubMatch[1]);
    const tasks = readJsonFile(TASKS_FILE);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) {
      sendJson(res, 404, { ok: false, error: '任务不存在' });
      return;
    }
    if (!passcodeHeader || hashPasscode(passcodeHeader) !== task.adminPasscodeHash) {
      sendJson(res, 403, { ok: false, error: '管理口令错误，仅发起人可查看汇总数据！' });
      return;
    }
    const subs = readJsonFile(SUBMISSIONS_FILE).filter((s) => s.noticeId === taskId);
    sendJson(res, 200, { ok: true, task: stripSecret(task), items: subs });
    return;
  }

  // 发起人彻底删除任务及全部关联数据
  const adminDelTaskMatch = pathname.match(/^\/api\/admin\/tasks\/([^/]+)$/);
  if (adminDelTaskMatch && req.method === 'DELETE') {
    const taskId = decodeURIComponent(adminDelTaskMatch[1]);
    const tasks = readJsonFile(TASKS_FILE);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) {
      sendJson(res, 404, { ok: false, error: '任务不存在' });
      return;
    }
    if (!passcodeHeader || hashPasscode(passcodeHeader) !== task.adminPasscodeHash) {
      sendJson(res, 403, { ok: false, error: '管理口令错误，无权删除！' });
      return;
    }
    writeJsonFile(TASKS_FILE, tasks.filter((t) => t.id !== taskId));
    writeJsonFile(SUBMISSIONS_FILE, readJsonFile(SUBMISSIONS_FILE).filter((s) => s.noticeId !== taskId));
    writeJsonFile(READS_FILE, readJsonFile(READS_FILE).filter((r) => r.taskId !== taskId));
    writeJsonFile(BINDINGS_FILE, readJsonFile(BINDINGS_FILE).filter((b) => b.taskId !== taskId));
    sendJson(res, 200, { ok: true });
    return;
  }

  // 发起人行内修改提交记录 & 审核通过 / 退回补填
  const adminPutSubMatch = pathname.match(/^\/api\/admin\/tasks\/([^/]+)\/submissions\/([^/]+)$/);
  if (adminPutSubMatch && req.method === 'PUT') {
    try {
      const taskId = decodeURIComponent(adminPutSubMatch[1]);
      const subId = decodeURIComponent(adminPutSubMatch[2]);
      const tasks = readJsonFile(TASKS_FILE);
      const task = tasks.find((t) => t.id === taskId);
      if (!task) {
        sendJson(res, 404, { ok: false, error: '任务不存在' });
        return;
      }
      if (!passcodeHeader || hashPasscode(passcodeHeader) !== task.adminPasscodeHash) {
        sendJson(res, 403, { ok: false, error: '管理口令错误，无权修改！' });
        return;
      }
      const body = await readJsonBody(req);
      const all = readJsonFile(SUBMISSIONS_FILE);
      const idx = all.findIndex((s) => s.noticeId === taskId && s.id === subId);
      if (idx === -1) {
        sendJson(res, 404, { ok: false, error: '提交记录不存在' });
        return;
      }
      const updated = {
        ...all[idx],
        values: { ...(all[idx].values || {}), ...(body.values || {}) },
        reviewStatus: body.reviewStatus !== undefined ? body.reviewStatus : all[idx].reviewStatus,
        reviewNote: body.reviewNote !== undefined ? body.reviewNote : all[idx].reviewNote,
      };
      all[idx] = updated;
      writeJsonFile(SUBMISSIONS_FILE, all);
      sendJson(res, 200, { ok: true, item: updated });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 发起人删除单条记录
  const adminDelSubMatch = pathname.match(/^\/api\/admin\/tasks\/([^/]+)\/submissions\/([^/]+)$/);
  if (adminDelSubMatch && req.method === 'DELETE') {
    const taskId = decodeURIComponent(adminDelSubMatch[1]);
    const subId = decodeURIComponent(adminDelSubMatch[2]);
    const tasks = readJsonFile(TASKS_FILE);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) {
      sendJson(res, 404, { ok: false, error: '任务不存在' });
      return;
    }
    if (!passcodeHeader || hashPasscode(passcodeHeader) !== task.adminPasscodeHash) {
      sendJson(res, 403, { ok: false, error: '管理口令错误，无权删除！' });
      return;
    }
    const all = readJsonFile(SUBMISSIONS_FILE);
    const next = all.filter((s) => !(s.noticeId === taskId && s.id === subId));
    writeJsonFile(SUBMISSIONS_FILE, next);
    sendJson(res, 200, { ok: true, remaining: next.filter((s) => s.noticeId === taskId).length });
    return;
  }

  // 已读回执：同学打开或一键确认已读
  const pubReadMatch = pathname.match(/^\/api\/public\/tasks\/([^/]+)\/read$/);
  if (pubReadMatch && req.method === 'POST') {
    try {
      const taskId = decodeURIComponent(pubReadMatch[1]);
      const body = await readJsonBody(req);
      const readerName = String(body.readerName || '').trim().slice(0, 40);
      const clientToken = String(body.clientToken || '').trim().slice(0, 64);
      const nextStatus = body.status === 'not_applicable' ? 'not_applicable' : 'read';
      const forceStatus = Boolean(body.forceStatus);
      if (!readerName && !clientToken) {
        sendJson(res, 400, { ok: false, error: '缺少已读标识' });
        return;
      }
      const key = readerName
        ? hashPasscode(`${taskId}:n:${readerName.toLowerCase()}`)
        : hashPasscode(`${taskId}:c:${clientToken}`);
      const all = readJsonFile(READS_FILE);
      const idx = all.findIndex((r) => r.taskId === taskId && r.id === key);
      const now = new Date().toLocaleString('zh-CN', { hour12: false });
      const receipt = {
        taskId,
        id: key,
        name: readerName,
        status: forceStatus
          ? nextStatus
          : nextStatus === 'not_applicable'
          ? 'not_applicable'
          : idx >= 0 && all[idx].status === 'not_applicable'
          ? 'not_applicable'
          : 'read',
        readAt: idx >= 0 ? all[idx].readAt : now,
        lastReadAt: now,
        createdMs: idx >= 0 ? all[idx].createdMs : Date.now(),
      };
      if (idx >= 0) all[idx] = receipt;
      else all.push(receipt);
      writeJsonFile(READS_FILE, all);
      sendJson(res, 200, { ok: true, receipt });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 已读回执：发起人查看谁已读 / 谁未读
  const adminReadsMatch = pathname.match(/^\/api\/admin\/tasks\/([^/]+)\/reads$/);
  if (adminReadsMatch && req.method === 'GET') {
    const taskId = decodeURIComponent(adminReadsMatch[1]);
    const tasks = readJsonFile(TASKS_FILE);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) {
      sendJson(res, 404, { ok: false, error: '任务不存在' });
      return;
    }
    if (!passcodeHeader || hashPasscode(passcodeHeader) !== task.adminPasscodeHash) {
      sendJson(res, 403, { ok: false, error: '管理口令错误' });
      return;
    }
    const all = readJsonFile(READS_FILE)
      .filter((r) => r.taskId === taskId)
      .sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
    const reads = all
      .filter((r) => Boolean(r.name))
      .map((r) => ({
        id: r.id,
        name: r.name,
        readAt: r.readAt,
        createdMs: r.createdMs,
        status: r.status === 'not_applicable' ? 'not_applicable' : 'read',
      }));
    sendJson(res, 200, { ok: true, reads, totalViews: all.length });
    return;
  }

  // 严格防代填：只读查询本机当前绑定态（绝不自动重绑，确保发起人解绑后手机立刻可改绑！）
  const checkBindMatch = pathname.match(/^\/api\/public\/tasks\/([^/]+)\/check-binding$/);
  if (checkBindMatch && req.method === 'GET') {
    const taskId = decodeURIComponent(checkBindMatch[1]);
    const reqUrlObj = new URL(req.url || '/', `http://localhost:${PORT}`);
    const token = String(reqUrlObj.searchParams.get('clientToken') || '').trim();
    if (!token) {
      sendJson(res, 200, { ok: true, bound: false });
      return;
    }
    const dRec = readJsonFile(BINDINGS_FILE).find((b) => b.taskId === taskId && b.token === token);
    if (!dRec?.name) {
      sendJson(res, 200, { ok: true, bound: false });
      return;
    }
    sendJson(res, 200, { ok: true, bound: true, matchedName: dRec.name, boundAt: dRec.boundAt });
    return;
  }

  // 严格防代填：核验名单并绑定一机一人设备通行证
  const verifyMatch = pathname.match(/^\/api\/public\/tasks\/([^/]+)\/verify-identity$/);
  if (verifyMatch && req.method === 'POST') {
    try {
      const taskId = decodeURIComponent(verifyMatch[1]);
      const task = readJsonFile(TASKS_FILE).find((t) => t.id === taskId);
      if (!task) {
        sendJson(res, 404, { ok: false, error: '任务不存在' });
        return;
      }
      const body = await readJsonBody(req);
      const rawName = String(body.name || '').trim();
      const verifyCode = String(body.verifyCode || '').trim();
      const token = String(body.clientToken || '').trim();
      if (!rawName || !token) {
        sendJson(res, 400, { ok: false, error: '请填写你的真实姓名' });
        return;
      }
      const roster = Array.isArray(task.roster) ? task.roster : [];
      let matchedName = rawName;
      if (roster.length > 0) {
        const parsed = roster.map((line) => {
          const parts = String(line).trim().split(/[\s,，\t]+/).filter(Boolean);
          return { name: parts[0] || '', code: parts[1] || '' };
        });
        const entry = parsed.find((p) => p.name.toLowerCase() === rawName.toLowerCase());
        if (!entry) {
          sendJson(res, 403, { ok: false, error: '你不在本次通知允许的名册内，无法进入或回复' });
          return;
        }
        if (entry.code) {
          const expect = entry.code.toLowerCase();
          const got = verifyCode.toLowerCase();
          if (!got || (got !== expect && !expect.endsWith(got))) {
            sendJson(res, 403, { ok: false, error: '学号后 4 位 / 校验码不匹配，无法通过本人核验' });
            return;
          }
        }
        matchedName = entry.name;
      }

      const allB = readJsonFile(BINDINGS_FILE);
      const pRec = allB.find(
        (b) => b.taskId === taskId && b.name.toLowerCase() === matchedName.toLowerCase()
      );
      const dRec = allB.find((b) => b.taskId === taskId && b.token === token);
      if (task.lockDevice) {
        if (pRec && pRec.token !== token) {
          sendJson(res, 403, {
            ok: false,
            error: `「${matchedName}」已绑定至本人常用手机，禁止他人设备代读或代交！如需换机请联系发起人重置绑定。`,
          });
          return;
        }
        if (dRec && dRec.name.toLowerCase() !== matchedName.toLowerCase()) {
          sendJson(res, 403, {
            ok: false,
            error: `当前手机已绑定「${dRec.name}」，同一设备不可切换替「${matchedName}」代读或代交！`,
          });
          return;
        }
      }
      const now = new Date().toLocaleString('zh-CN', { hour12: false });
      if (task.lockDevice) {
        if (!pRec) {
          allB.push({ taskId, name: matchedName, token, boundAt: now });
          writeJsonFile(BINDINGS_FILE, allB);
        }
      } else {
        // 仅限名单、不锁设备模式：允许同一人手机/电脑交替核验，按设备令牌更新最近核验身份
        const nextB = allB.filter((b) => !(b.taskId === taskId && b.token === token));
        nextB.push({ taskId, name: matchedName, token, boundAt: now });
        writeJsonFile(BINDINGS_FILE, nextB);
      }
      // 绑定通过即刻记为实名已读
      const allR = readJsonFile(READS_FILE);
      const rKey = hashPasscode(`${taskId}:n:${matchedName.toLowerCase()}`);
      if (!allR.some((r) => r.taskId === taskId && r.id === rKey)) {
        allR.push({ taskId, id: rKey, name: matchedName, readAt: now, lastReadAt: now, createdMs: Date.now() });
        writeJsonFile(READS_FILE, allR);
      }
      sendJson(res, 200, { ok: true, matchedName, boundAt: pRec?.boundAt || now });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 发起人查看 & 重置设备绑定
  const adminBindMatch = pathname.match(/^\/api\/admin\/tasks\/([^/]+)\/bindings$/);
  if (adminBindMatch && req.method === 'GET') {
    const taskId = decodeURIComponent(adminBindMatch[1]);
    const task = readJsonFile(TASKS_FILE).find((t) => t.id === taskId);
    if (!task) {
      sendJson(res, 404, { ok: false, error: '任务不存在' });
      return;
    }
    if (!passcodeHeader || hashPasscode(passcodeHeader) !== task.adminPasscodeHash) {
      sendJson(res, 403, { ok: false, error: '管理口令错误' });
      return;
    }
    const bindings = readJsonFile(BINDINGS_FILE)
      .filter((b) => b.taskId === taskId)
      .map((b) => ({ name: b.name, boundAt: b.boundAt }));
    sendJson(res, 200, { ok: true, bindings });
    return;
  }

  const adminUnbindMatch = pathname.match(/^\/api\/admin\/tasks\/([^/]+)\/bindings\/([^/]+)$/);
  if (adminUnbindMatch && req.method === 'DELETE') {
    const taskId = decodeURIComponent(adminUnbindMatch[1]);
    const memberName = decodeURIComponent(adminUnbindMatch[2]);
    const task = readJsonFile(TASKS_FILE).find((t) => t.id === taskId);
    if (!task) {
      sendJson(res, 404, { ok: false, error: '任务不存在' });
      return;
    }
    if (!passcodeHeader || hashPasscode(passcodeHeader) !== task.adminPasscodeHash) {
      sendJson(res, 403, { ok: false, error: '管理口令错误' });
      return;
    }
    const next = readJsonFile(BINDINGS_FILE).filter(
      (b) => !(b.taskId === taskId && b.name.toLowerCase() === memberName.trim().toLowerCase())
    );
    writeJsonFile(BINDINGS_FILE, next);
    sendJson(res, 200, { ok: true });
    return;
  }

  // 同学只读端：获取任务
  const publicTaskMatch = pathname.match(/^\/api\/public\/tasks\/([^/]+)$/);
  if (publicTaskMatch && req.method === 'GET') {
    const taskId = decodeURIComponent(publicTaskMatch[1]);
    const tasks = readJsonFile(TASKS_FILE);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) {
      sendJson(res, 404, { ok: false, error: '该通知任务不存在或已下线' });
      return;
    }
    sendJson(res, 200, { ok: true, task: stripForStudent(task) });
    return;
  }

  // 同学只读端：提交表单（支持到期自动锁单 + 防重复检测 & 自助覆盖更新）
  const publicSubmitMatch = pathname.match(/^\/api\/public\/tasks\/([^/]+)\/submit$/);
  if (publicSubmitMatch && req.method === 'POST') {
    try {
      const taskId = decodeURIComponent(publicSubmitMatch[1]);
      const tasks = readJsonFile(TASKS_FILE);
      const task = tasks.find((t) => t.id === taskId);
      if (!task) {
        sendJson(res, 404, { ok: false, error: '该通知任务不存在' });
        return;
      }
      if (task.closed) {
        sendJson(res, 410, { ok: false, closed: true, error: '发起人已停止本次收集，无法继续提交' });
        return;
      }

      // 1) 到期自动锁单检查（借鉴 EasyPicker）
      if (task.deadlineAt) {
        const deadlineMs = Date.parse(task.deadlineAt);
        if (!Number.isNaN(deadlineMs) && Date.now() > deadlineMs) {
          sendJson(res, 410, {
            ok: false,
            expired: true,
            error: `本次收集已于 ${task.deadlineAt.replace('T', ' ')} 截止，如需补交请联系发起人！`,
          });
          return;
        }
      }

      const body = await readJsonBody(req);
      if (!body || !body.submission) {
        sendJson(res, 400, { ok: false, error: '缺少提交数据' });
        return;
      }

      // 严格防代填模式下：校验当前手机已绑定本人身份，且禁止篡改姓名替他人代交
      if (task.strictIdentity) {
        const token = String(body.clientToken || '').trim();
        const allB = readJsonFile(BINDINGS_FILE);
        const dRec = token ? allB.find((b) => b.taskId === taskId && b.token === token) : null;
        if (!dRec) {
          sendJson(res, 403, { ok: false, error: '请先完成本人身份核验后再提交' });
          return;
        }
        const nameF = (task.fields || []).find((f) => /姓名/.test(f.label));
        if (nameF && body.submission.values) {
          const val = String(body.submission.values[nameF.id] || '').trim();
          if (val && val.toLowerCase() !== String(dRec.name).toLowerCase()) {
            sendJson(res, 403, {
              ok: false,
              error: `本机已绑定「${dRec.name}」，禁止替「${val}」代交！`,
            });
            return;
          }
          body.submission.values[nameF.id] = dRec.name;
        }
      }

      const overwrite = Boolean(body.overwrite);
      const all = readJsonFile(SUBMISSIONS_FILE);
      const submitterKey = getSubmitterKey(task, body.submission.values);

      // 2) 防重复检测 & 自助覆盖更新（借鉴 EasyPicker）
      let existingIdx = -1;
      if (submitterKey) {
        existingIdx = all.findIndex(
          (s) => s.noticeId === taskId && getSubmitterKey(task, s.values) === submitterKey
        );
      }

      if (existingIdx !== -1 && !overwrite) {
        sendJson(res, 409, {
          ok: false,
          duplicate: true,
          existingSubmittedAt: all[existingIdx].submittedAt,
          error: `检测到你已于 ${all[existingIdx].submittedAt} 提交过，是否覆盖更新为最新内容？`,
        });
        return;
      }

      const receiptCode = `R${Date.now().toString().slice(-6)}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
      const record = {
        ...body.submission,
        id: existingIdx !== -1 ? all[existingIdx].id : `sub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        noticeId: taskId,
        receiptCode,
        submittedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      };

      if (existingIdx !== -1) {
        all[existingIdx] = record;
      } else {
        all.push(record);
      }
      writeJsonFile(SUBMISSIONS_FILE, all);

      // 以最后一次操作为准：一旦正式提交，自动清除此前误点的「无需填报」状态，更新为普通已读
      const submitNameField = (task.fields || []).find((f) => /姓名/.test(f.label));
      const submitName = submitNameField ? String(record.values?.[submitNameField.id] || '').trim() : '';
      if (submitName) {
        const allR = readJsonFile(READS_FILE);
        const rKey = hashPasscode(`${taskId}:n:${submitName.toLowerCase()}`);
        const rIdx = allR.findIndex((r) => r.taskId === taskId && r.id === rKey);
        const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
        const nextRec = {
          taskId,
          id: rKey,
          name: submitName,
          status: 'read',
          readAt: rIdx >= 0 ? allR[rIdx].readAt : nowStr,
          lastReadAt: nowStr,
          createdMs: rIdx >= 0 ? allR[rIdx].createdMs : Date.now(),
        };
        if (rIdx >= 0) allR[rIdx] = nextRec;
        else allR.push(nextRec);
        writeJsonFile(READS_FILE, allR);
      }
      sendJson(res, 200, {
        ok: true,
        updated: existingIdx !== -1,
        receiptCode,
        submittedAt: record.submittedAt,
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // Remotion 高清 MP4 渲染
  if (pathname === '/api/render-mp4' && req.method === 'POST') {
    let outPath = '';
    try {
      const body = await readJsonBody(req);
      if (!body || !body.notice) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('缺少 notice 参数');
        return;
      }
      const serveUrl = await getBundleLocation();
      const browserExecutable = findLocalBrowser();
      const inputProps = { notice: body.notice };
      const composition = await selectComposition({
        serveUrl,
        id: 'NoticeVideo',
        inputProps,
        browserExecutable,
      });
      outPath = path.join(os.tmpdir(), `notice-video-${Date.now()}.mp4`);
      await renderMedia({
        composition,
        serveUrl,
        codec: 'h264',
        outputLocation: outPath,
        inputProps,
        browserExecutable,
      });
      const stat = fs.statSync(outPath);
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': stat.size });
      const stream = fs.createReadStream(outPath);
      stream.pipe(res);
      stream.on('close', () => fs.unlink(outPath, () => {}));
    } catch (err) {
      if (outPath && fs.existsSync(outPath)) fs.unlink(outPath, () => {});
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err instanceof Error ? err.message : String(err));
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: `接口不存在：${req.method} ${pathname}` });
});

server.listen(PORT, () => {
  console.log(`[Server] 通知秒懂工坊（双端鉴权 + 花名册/防重/锁单 + MP4渲染）已启动: http://localhost:${PORT}`);
});

// Pure validation shared by local server and Netlify; no data or network access.
export function validDeadline(value, now = Date.now()) {
  if (!value) return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + ':00+08:00');
  return Number.isFinite(ms) && new Date(ms + 8*3600000).toISOString().slice(0,16) === value && ms > now;
}
export function safeWebhook(value) {
  if (!value) return true;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      ((u.hostname === 'qyapi.weixin.qq.com' && u.pathname === '/cgi-bin/webhook/send') ||
      (u.hostname === 'oapi.dingtalk.com' && u.pathname === '/robot/send') ||
      (['open.feishu.cn','open.larksuite.com'].includes(u.hostname) && /^\/open-apis\/bot\/v2\/hook\/[\w-]+$/.test(u.pathname)));
  } catch { return false; }
}
const allowed = new Set(['text','textarea','number','select','multi_select','semicolon_list','phone','date','image','file','signature']);
export function validateTask(task, {existing = null, checkDate = true} = {}) {
  const mode = task.collectionMode || 'info';
  if (!['info','excel','word','images','ack_only','vote','chain','schedule'].includes(mode)) return '任务类型无效';
  if (!task.notice || typeof task.notice.title !== 'string' || !task.notice.title.trim()) return '缺少通知标题';
  if (checkDate && !validDeadline(task.deadlineAt)) return '自动锁单时间无效或已过期（北京时间）';
  if (!safeWebhook(task.webhookUrl)) return 'Webhook 仅支持企业微信、钉钉、飞书官方 HTTPS 机器人地址';
  if (existing && existing.collectionMode !== mode) return '已发布任务不能更换类型，请新建';
  const fields = Array.isArray(task.fields) ? task.fields : [];
  const ids = new Set(); const labels = new Set();
  if (fields.length > 150) return '字段过多（最多150项）';
  for (const f of fields) {
    if (!f || typeof f.id !== 'string' || !f.id || typeof f.label !== 'string' || !f.label.trim() || !allowed.has(f.type) || ids.has(f.id) || labels.has(f.label.trim())) return '存在无效、重复或未命名字段';
    ids.add(f.id); labels.add(f.label.trim());
    if (['select','multi_select'].includes(f.type)) {
      const opts = Array.isArray(f.options) ? f.options.filter(x => typeof x === 'string' && x.trim()) : [];
      if (opts.length < 2 || new Set(opts).size !== opts.length) return '下拉或多选至少需要两个不重复的选项';
    }
    if (f.showWhen) {
      const parent = fields.find(x => x.id === f.showWhen.fieldId);
      if (!parent || parent.id === f.id || parent.type !== 'select' || !parent.options?.includes(f.showWhen.equals)) return '字段显示条件无效';
      const visited=new Set([f.id]); let cursor=parent;
      while(cursor){if(visited.has(cursor.id))return '字段显示条件形成循环';visited.add(cursor.id);cursor=cursor.showWhen?fields.find(x=>x.id===cursor.showWhen.fieldId):undefined;}
    }
  }
  if (mode === 'vote') {
    const cfg = task.voteConfig || {};
    const opts = Array.isArray(cfg.options) ? cfg.options.map(s => String(s).trim()).filter(Boolean) : [];
    if (opts.length < 2 || new Set(opts).size !== opts.length || !Number.isInteger(cfg.maxSelect) || cfg.maxSelect < 1 || cfg.maxSelect > opts.length) return '投票选项或选择数量无效';
    if (cfg.requireRoster && (!Array.isArray(task.roster) || !task.roster.length || cfg.trackVoters === false)) return '名单限制投票必须提供名单并启用核验';
    if (existing && existing.voteConfig && existing.voteConfig.anonymous !== cfg.anonymous) return '已发布投票不能更换匿名规则';
  }
  if (mode === 'schedule') {
    const slots = task.scheduleConfig?.slots || [];
    if (!Array.isArray(slots) || slots.length < 2 || slots.some(x => typeof x !== 'string' || !x.trim()) || new Set(slots).size !== slots.length) return '候选时段无效或重复';
  }
  return null;
}

export function cleanSubmission(task, raw) {
  if (!raw || typeof raw !== 'object') return {error:'缺少提交数据'};
  if (['vote','chain','schedule'].includes(task.collectionMode)) return {error:'请使用本任务专用提交入口'};
  const fields = Array.isArray(task.fields) ? task.fields : [];
  const values = raw.values || {}; const files = raw.images || {};
  if (typeof values !== 'object' || typeof files !== 'object') return {error:'提交格式不正确'};
  const visible = (field, seen = new Set()) => {
    if (!field.showWhen) return true;
    if (seen.has(field.id)) return false;
    seen.add(field.id);
    const parent = fields.find(x => x.id === field.showWhen.fieldId);
    return !!parent && values[parent.id] === field.showWhen.equals && visible(parent, seen);
  };
  const cleaned = Object.create(null); const images = Object.create(null);
  for (const f of fields.filter(x => visible(x))) {
    const label = f.label;
    if (['image','file','signature'].includes(f.type)) {
      const arr = files[f.id] ?? [];
      if (!Array.isArray(arr) || arr.length > 20) return {error:label+'：附件格式或数量无效'};
      if (f.required && !arr.length) return {error:'请上传必填项：'+label};
      for (const x of arr) {
        const image = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
        const file = /^data:(?:application\/(?:pdf|msword|zip|octet-stream|vnd\.openxmlformats-officedocument\.wordprocessingml\.document|x-zip-compressed)|text\/plain);base64,[A-Za-z0-9+/=]+$/i;
        if (!x || typeof x.name !== 'string' || x.name.length > 250 || typeof x.dataUrl !== 'string' || !(image.test(x.dataUrl) || (f.type === 'file' && file.test(x.dataUrl)))) return {error:label+'：文件类型无效'};
      }
      if (arr.length) images[f.id] = arr.map(x => ({name:x.name,dataUrl:x.dataUrl}));
      continue;
    }
    if (values[f.id] != null && typeof values[f.id] !== 'string') return {error:label+'：格式无效'};
    const val = (values[f.id] || '').trim();
    if (!val && f.required) return {error:'请填写必填项：'+label};
    if (val.length > 10000) return {error:label+'：内容过长'};
    if (val && f.type === 'phone' && !/^1\d{10}$/.test(val)) return {error:label+'需为11位手机号'};
    if (val && f.type === 'number' && !Number.isFinite(Number(val))) return {error:label+'需为数字'};
    if (val && f.type === 'select' && !f.options?.includes(val)) return {error:label+'选项无效'};
    if (val && f.type === 'multi_select' && val.split(';').some(x => !f.options?.includes(x))) return {error:label+'选项无效'};
    cleaned[f.id] = val;
  }
  return {values:cleaned, images};
}

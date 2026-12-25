import { NoticeData } from '../types/notice';

function esc(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 生成零依赖、手机/电脑自适应的独立单文件 HTML 交互式自查指南
 * 可直接发到微信群或托管为网页链接，同学点开 3 秒自查 + 填表防错。
 */
export function buildStandaloneH5(notice: NoticeData): string {
  const themeAccent: Record<NoticeData['theme'], { primary: string; bg: string; badge: string }> = {
    crimson: { primary: '#dc2626', bg: '#fef2f2', badge: '#991b1b' },
    cobalt: { primary: '#2563eb', bg: '#eff6ff', badge: '#1e40af' },
    emerald: { primary: '#059669', bg: '#ecfdf5', badge: '#065f46' },
    dark: { primary: '#0f172a', bg: '#f1f5f9', badge: '#0f172a' },
  };
  const palette = themeAccent[notice.theme] || themeAccent.crimson;
  const safeDataJson = JSON.stringify(notice).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>${esc(notice.title)} · 通知秒懂指南</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      line-height: 1.55;
      padding: 16px 12px 48px;
    }
    .container { max-width: 540px; margin: 0 auto; }
    .hero {
      background: linear-gradient(135deg, ${palette.primary}, ${palette.badge});
      color: #fff;
      border-radius: 20px;
      padding: 22px 20px;
      box-shadow: 0 12px 30px -10px rgba(15, 23, 42, 0.25);
      margin-bottom: 16px;
    }
    .tag {
      display: inline-block;
      background: rgba(255,255,255,0.2);
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 10px;
    }
    .hero h1 { font-size: 22px; font-weight: 800; line-height: 1.3; margin-bottom: 6px; }
    .hero p { font-size: 13px; opacity: 0.92; }
    .deadline-box {
      margin-top: 14px;
      background: rgba(255,255,255,0.16);
      border: 1px solid rgba(255,255,255,0.28);
      border-radius: 14px;
      padding: 12px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .deadline-label { font-size: 12px; opacity: 0.88; }
    .deadline-val { font-size: 16px; font-weight: 800; color: #fef08a; }
    .card {
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 18px;
      padding: 18px;
      margin-bottom: 14px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.03);
    }
    .card-title {
      font-size: 16px;
      font-weight: 800;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .q-item {
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 12px;
      margin-bottom: 10px;
      background: #f8fafc;
    }
    .q-text { font-size: 14px; font-weight: 700; margin-bottom: 4px; }
    .q-detail { font-size: 12px; color: #64748b; margin-bottom: 10px; }
    .q-btns { display: flex; gap: 8px; }
    .btn {
      flex: 1;
      border: 1px solid #cbd5e1;
      background: #fff;
      color: #334155;
      border-radius: 10px;
      padding: 8px 10px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s;
    }
    .btn.yes.active { background: #10b981; border-color: #10b981; color: #fff; }
    .btn.no.active { background: #ef4444; border-color: #ef4444; color: #fff; }
    .verdict {
      margin-top: 12px;
      border-radius: 14px;
      padding: 14px;
      font-size: 14px;
      font-weight: 700;
      display: none;
    }
    .verdict.pass { display: block; background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; }
    .verdict.skip { display: block; background: #fef2f2; border: 1px solid #fca5a5; color: #991b1b; }
    .pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .pill {
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 999px;
      background: ${palette.bg};
      color: ${palette.badge};
      font-weight: 600;
    }
    .step-item {
      display: flex;
      gap: 12px;
      padding: 10px 0;
      border-bottom: 1px dashed #e2e8f0;
      cursor: pointer;
    }
    .step-item:last-child { border-bottom: none; }
    .step-check {
      width: 24px;
      height: 24px;
      border-radius: 8px;
      border: 2px solid #cbd5e1;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-size: 13px;
      font-weight: 800;
      margin-top: 2px;
    }
    .step-item.done .step-check { background: #10b981; border-color: #10b981; color: #fff; }
    .step-item.done .step-t { text-decoration: line-through; color: #94a3b8; }
    .step-t { font-size: 14px; font-weight: 700; }
    .step-d { font-size: 12px; color: #64748b; margin-top: 2px; }
    .pitfall {
      border-radius: 12px;
      border: 1px solid #fee2e2;
      background: #fffafb;
      padding: 12px;
      margin-bottom: 10px;
    }
    .pitfall-label { font-size: 13px; font-weight: 800; margin-bottom: 6px; }
    .ok-line { font-size: 12px; color: #047857; background: #ecfdf5; padding: 5px 8px; border-radius: 6px; margin-bottom: 4px; font-weight: 600; }
    .bad-line { font-size: 12px; color: #b91c1c; background: #fef2f2; padding: 5px 8px; border-radius: 6px; margin-bottom: 6px; }
    .tip-line { font-size: 12px; color: #475569; }
    .helper-input {
      width: 100%;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px;
      font-size: 13px;
      margin-bottom: 8px;
      font-family: inherit;
    }
    .helper-out {
      background: #0f172a;
      color: #4ade80;
      padding: 10px 12px;
      border-radius: 10px;
      font-family: monospace;
      font-size: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      word-break: break-all;
    }
    .copy-btn {
      background: #10b981;
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      flex-shrink: 0;
    }
    .footer { text-align: center; font-size: 12px; color: #64748b; margin-top: 18px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="hero">
      <div class="tag">${notice.urgency === 'urgent' ? '🔥 紧急通知 · 务必看清' : '📌 重要通知速览'}</div>
      <h1>${esc(notice.title)}</h1>
      <p>${esc(notice.subtitle)}</p>
      <div class="deadline-box">
        <div>
          <div class="deadline-label">⏰ 截止时间</div>
          <div class="deadline-val">${esc(notice.deadline)}</div>
        </div>
        <div style="text-align:right;font-size:12px;">
          <div style="opacity:.85;">联系人</div>
          <div style="font-weight:700;">${esc(notice.sender)}</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">🧭 第一步：3 秒自查（这通知跟我有关吗？）</div>
      <div id="questions"></div>
      <div id="verdict" class="verdict"></div>
    </div>

    ${
      notice.allowedCategories.length > 0
        ? `<div class="card">
      <div class="card-title">🏷️ 限定的 ${notice.allowedCategories.length} 类范围</div>
      <div class="pills">
        ${notice.allowedCategories.map((c) => `<span class="pill">${esc(c)}</span>`).join('')}
      </div>
    </div>`
        : ''
    }

    <div class="card">
      <div class="card-title">✅ 第二步：按步骤操作（点击可打勾）</div>
      <div id="steps"></div>
      ${
        notice.attachment
          ? `<div style="margin-top:10px;padding:10px 12px;background:#f1f5f9;border-radius:10px;font-size:12px;">📎 <b>群内附件：</b>${esc(notice.attachment)}</div>`
          : ''
      }
      <div style="margin-top:8px;padding:10px 12px;background:${palette.bg};color:${palette.badge};border-radius:10px;font-size:13px;font-weight:700;">
        📮 提交方式：${esc(notice.submitMethod)}
      </div>
    </div>

    <div class="card">
      <div class="card-title">⚠️ 第三步：填表避坑红黑榜（最容易被打回）</div>
      ${notice.pitfalls
        .map(
          (p) => `<div class="pitfall">
        <div class="pitfall-label">⚡ ${esc(p.label)}</div>
        <div class="ok-line">✅ 正确：${esc(p.correct)}</div>
        <div class="bad-line">❌ 错误：${esc(p.wrong)}</div>
        <div class="tip-line">💡 ${esc(p.tip)}</div>
      </div>`
        )
        .join('')}
    </div>

    <div class="card">
      <div class="card-title">🛠️ 多人姓名/学号一键格式化（自动转英文分号 ;）</div>
      <p style="font-size:12px;color:#64748b;margin-bottom:8px;">按证书顺序粘贴多人姓名或学号（逗号、顿号、空格、换行都行），自动生成标准英文分号格式：</p>
      <input id="fmtInput" class="helper-input" placeholder="例如：张三、李四 王五；赵六" />
      <div class="helper-out">
        <span id="fmtResult">张三;李四;王五;赵六</span>
        <button class="copy-btn" onclick="copyFmt()">复制</button>
      </div>
    </div>

    <div class="footer">
      <p>${esc(notice.footerNote)}</p>
      <p style="margin-top:6px;opacity:.7;">由 通知秒懂工坊 · NoticeVisual 生成</p>
    </div>
  </div>

  <script>
    const NOTICE = ${safeDataJson};
    const answers = {};

    function renderQuestions() {
      const box = document.getElementById('questions');
      box.innerHTML = NOTICE.conditions.map((c, idx) => {
        const val = answers[c.id];
        return '<div class="q-item">' +
          '<div class="q-text">' + (idx + 1) + '. ' + c.question + '</div>' +
          '<div class="q-detail">' + c.detail + '</div>' +
          '<div class="q-btns">' +
            '<button class="btn yes ' + (val === true ? 'active' : '') + '" onclick="pick(\\'' + c.id + '\\', true)">✅ 符合</button>' +
            '<button class="btn no ' + (val === false ? 'active' : '') + '" onclick="pick(\\'' + c.id + '\\', false)">❌ 不符合</button>' +
          '</div>' +
        '</div>';
      }).join('');
      updateVerdict();
    }

    function pick(id, val) {
      answers[id] = val;
      renderQuestions();
    }

    function updateVerdict() {
      const v = document.getElementById('verdict');
      const vals = NOTICE.conditions.map(c => answers[c.id]);
      if (vals.some(x => x === false)) {
        v.className = 'verdict skip';
        v.innerHTML = '🛑 结论：你【不需要上报】！存在不符合项，请勿上报，可直接关闭本页。';
      } else if (vals.length > 0 && vals.every(x => x === true)) {
        v.className = 'verdict pass';
        v.innerHTML = '🎉 结论：你【符合上报条件】！请立即按下方步骤填表，并在 ' + NOTICE.deadline + ' 提交。';
      } else {
        v.className = 'verdict';
      }
    }

    const doneSteps = {};
    function renderSteps() {
      const box = document.getElementById('steps');
      box.innerHTML = NOTICE.steps.map((s, idx) => {
        const done = !!doneSteps[s.id];
        return '<div class="step-item ' + (done ? 'done' : '') + '" onclick="toggleStep(\\'' + s.id + '\\')">' +
          '<div class="step-check">' + (done ? '✓' : (idx + 1)) + '</div>' +
          '<div><div class="step-t">' + s.title + '</div><div class="step-d">' + s.detail + '</div></div>' +
        '</div>';
      }).join('');
    }
    function toggleStep(id) {
      doneSteps[id] = !doneSteps[id];
      renderSteps();
    }

    const fmtInput = document.getElementById('fmtInput');
    const fmtResult = document.getElementById('fmtResult');
    fmtInput.addEventListener('input', () => {
      const raw = fmtInput.value.trim();
      if (!raw) {
        fmtResult.textContent = '张三;李四;王五;赵六';
        return;
      }
      const parts = raw.split(/[\\s,，、；;/|]+/).filter(Boolean);
      fmtResult.textContent = parts.join(';');
    });

    function copyFmt() {
      navigator.clipboard?.writeText(fmtResult.textContent);
      alert('已复制规范格式：' + fmtResult.textContent);
    }

    renderQuestions();
    renderSteps();
  </script>
</body>
</html>`;
}

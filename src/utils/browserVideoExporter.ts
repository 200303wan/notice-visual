import { NoticeData, PosterTheme } from '../types/notice';

const PALETTES: Record<
  PosterTheme,
  { bg1: string; bg2: string; accent: string; highlight: string }
> = {
  crimson: { bg1: '#7f1d1d', bg2: '#0f172a', accent: '#ef4444', highlight: '#fde047' },
  cobalt: { bg1: '#1e3a8a', bg2: '#0f172a', accent: '#3b82f6', highlight: '#38bdf8' },
  emerald: { bg1: '#064e3b', bg2: '#0f172a', accent: '#10b981', highlight: '#6ee7b7' },
  dark: { bg1: '#1e293b', bg2: '#020617', accent: '#f59e0b', highlight: '#fbbf24' },
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
): number {
  const chars = Array.from(text || '');
  let line = '';
  let currY = y;
  let count = 0;

  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      count++;
      if (count >= maxLines) {
        ctx.fillText(line.slice(0, -1) + '…', x, currY);
        return currY + lineHeight;
      }
      ctx.fillText(line, x, currY);
      line = chars[i];
      currY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currY);
    currY += lineHeight;
  }
  return currY;
}

/**
 * 纯浏览器端免后端视频导出：手把手操作流程教程版（联网打开即可导出）
 */
export async function exportVideoInBrowser(
  notice: NoticeData,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const W = 720;
  const H = 1280;
  const FPS = 30;
  const DURATION_SEC = 12;
  const TOTAL_FRAMES = FPS * DURATION_SEC;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D');

  const mimeCandidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' as const },
    { mime: 'video/mp4', ext: 'mp4' as const },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' as const },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' as const },
    { mime: 'video/webm', ext: 'webm' as const },
  ];

  const picked =
    mimeCandidates.find((c) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) ||
    { mime: 'video/webm', ext: 'webm' as const };

  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, {
    mimeType: picked.mime,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: picked.mime }));
    recorder.onerror = (e) => reject(e);
  });

  const palette = PALETTES[notice.theme] || PALETTES.crimson;
  const fontBase = '"PingFang SC", "Microsoft YaHei", sans-serif';

  const demoFields =
    notice.tableDemo.enabled && notice.tableDemo.headers.length > 0
      ? notice.tableDemo.headers.map((h, i) => ({
          label: h,
          value: notice.tableDemo.sampleRow[i] || '按要求填写',
          highlight: i === notice.tableDemo.highlightColIndex,
        }))
      : notice.steps.slice(0, 4).map((s, i) => ({
          label: `步骤 ${i + 1} · ${s.title}`,
          value: s.detail,
          highlight: i === 1,
        }));

  const drawFrame = (f: number) => {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, palette.bg1);
    grad.addColorStop(0.8, palette.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, 0, W, 8);
    ctx.fillStyle = palette.highlight;
    ctx.fillRect(0, 0, (f / TOTAL_FRAMES) * W, 8);

    const scene = Math.min(3, Math.floor(f / (FPS * 3)));
    const localF = f % (FPS * 3);
    const enter = Math.min(1, localF / 12);
    const ease = 1 - Math.pow(1 - enter, 3);
    const offsetY = (1 - ease) * 28;

    ctx.save();
    ctx.globalAlpha = ease;

    if (scene === 0) {
      // 场景 1：操作教程开场
      ctx.fillStyle = palette.accent;
      drawRoundRect(ctx, 48, 92 + offsetY, 320, 52, 26);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold 24px ${fontBase}`;
      ctx.fillText('🎬 手把手填报操作教程', 72, 126 + offsetY);

      ctx.font = `900 50px ${fontBase}`;
      const nextY = wrapText(ctx, notice.title, 48, 232 + offsetY, W - 96, 66, 3);

      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `600 26px ${fontBase}`;
      ctx.fillText('跟着下面 3 步操作，一次填对不被打回 👇', 48, nextY + 22);

      const cardY = 810 + offsetY;
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.strokeStyle = palette.highlight;
      ctx.lineWidth = 3;
      drawRoundRect(ctx, 48, cardY, W - 96, 270, 24);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = `bold 24px ${fontBase}`;
      ctx.fillText('⏰ 截止时间', 80, cardY + 54);

      ctx.fillStyle = palette.highlight;
      ctx.font = `900 40px ${fontBase}`;
      wrapText(ctx, notice.deadline, 80, cardY + 116, W - 160, 50, 2);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = `600 22px ${fontBase}`;
      ctx.fillText(`接收人：${notice.sender}`, 80, cardY + 236);
    } else if (scene === 1) {
      // 场景 2：逐项填表示范
      ctx.fillStyle = palette.accent;
      drawRoundRect(ctx, 48, 76 + offsetY, 270, 46, 23);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `800 22px ${fontBase}`;
      ctx.fillText('操作第 1 步 · 照着填', 70, 107 + offsetY);

      ctx.font = `900 46px ${fontBase}`;
      ctx.fillText('逐项填写示范', 48, 174 + offsetY);

      ctx.fillStyle = '#ffffff';
      drawRoundRect(ctx, 48, 210 + offsetY, W - 96, 910, 26);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = `900 24px ${fontBase}`;
      ctx.fillText(`📝 ${notice.attachment || '信息填报表'}`, 76, 260 + offsetY);

      const activeIdx = Math.min(
        demoFields.length - 1,
        Math.floor(localF / Math.max(12, Math.floor(90 / Math.max(1, demoFields.length))))
      );

      let currY = 290 + offsetY;
      demoFields.slice(0, 5).forEach((field, i) => {
        const isCurrent = i === activeIdx;
        ctx.fillStyle = isCurrent ? '#fff7ed' : field.highlight ? '#fefce8' : '#f8fafc';
        ctx.strokeStyle = isCurrent ? palette.accent : '#e2e8f0';
        ctx.lineWidth = isCurrent ? 3 : 1.5;
        drawRoundRect(ctx, 72, currY, W - 144, 134, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = `bold 20px ${fontBase}`;
        ctx.fillText(`${i + 1}. ${field.label}`, 94, currY + 42);

        ctx.fillStyle = field.highlight ? '#b91c1c' : '#0f172a';
        ctx.font = `900 28px ${fontBase}`;
        wrapText(ctx, field.value, 94, currY + 92, W - 200, 34, 1);

        currY += 154;
      });
    } else if (scene === 2) {
      // 场景 3：提交前格式核对
      ctx.fillStyle = '#f59e0b';
      drawRoundRect(ctx, 48, 76 + offsetY, 290, 46, 23);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = `900 22px ${fontBase}`;
      ctx.fillText('操作第 2 步 · 提交前核对', 68, 107 + offsetY);

      ctx.fillStyle = '#fff';
      ctx.font = `900 46px ${fontBase}`;
      ctx.fillText('这几个细节别填错', 48, 174 + offsetY);

      let currY = 224 + offsetY;
      notice.pitfalls.slice(0, 3).forEach((p, idx) => {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        drawRoundRect(ctx, 48, currY, W - 96, 230, 20);
        ctx.fill();

        ctx.fillStyle = '#fde047';
        ctx.font = `bold 25px ${fontBase}`;
        ctx.fillText(`🔍 核对项 ${idx + 1}：${p.label}`, 74, currY + 46);

        ctx.fillStyle = 'rgba(16,185,129,0.22)';
        drawRoundRect(ctx, 74, currY + 66, W - 148, 56, 12);
        ctx.fill();
        ctx.fillStyle = '#6ee7b7';
        ctx.font = `bold 22px ${fontBase}`;
        wrapText(ctx, `✅ 正确：${p.correct}`, 90, currY + 102, W - 180, 28, 1);

        ctx.fillStyle = 'rgba(239,68,68,0.22)';
        drawRoundRect(ctx, 74, currY + 136, W - 148, 56, 12);
        ctx.fill();
        ctx.fillStyle = '#fca5a5';
        ctx.font = `500 21px ${fontBase}`;
        wrapText(ctx, `❌ 避免：${p.wrong}`, 90, currY + 172, W - 180, 28, 1);

        currY += 256;
      });
    } else {
      // 场景 4：全流程收尾提交
      ctx.fillStyle = '#10b981';
      drawRoundRect(ctx, 48, 76 + offsetY, 290, 46, 23);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `900 22px ${fontBase}`;
      ctx.fillText('操作第 3 步 · 保存并提交', 68, 107 + offsetY);

      ctx.font = `900 46px ${fontBase}`;
      ctx.fillText('全流程 4 步收尾', 48, 174 + offsetY);

      let currY = 230 + offsetY;
      notice.steps.slice(0, 4).forEach((s, i) => {
        ctx.fillStyle = palette.highlight;
        drawRoundRect(ctx, 48, currY, 44, 44, 12);
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.font = `900 22px ${fontBase}`;
        ctx.fillText(String(i + 1), 63, currY + 30);

        ctx.fillStyle = '#fff';
        ctx.font = `bold 26px ${fontBase}`;
        ctx.fillText(s.title, 110, currY + 28);

        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.font = `400 20px ${fontBase}`;
        wrapText(ctx, s.detail, 110, currY + 62, W - 158, 28, 2);

        currY += 130;
      });

      const ctaY = 820 + offsetY;
      ctx.fillStyle = '#ffffff';
      drawRoundRect(ctx, 48, ctaY, W - 96, 320, 26);
      ctx.fill();

      ctx.fillStyle = '#64748b';
      ctx.font = `bold 22px ${fontBase}`;
      ctx.fillText('📮 最终提交方式', 78, ctaY + 52);

      ctx.fillStyle = '#0f172a';
      ctx.font = `900 28px ${fontBase}`;
      wrapText(ctx, notice.submitMethod, 78, ctaY + 104, W - 156, 38, 2);

      ctx.fillStyle = palette.accent;
      drawRoundRect(ctx, 78, ctaY + 215, W - 156, 72, 16);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 26px ${fontBase}`;
      ctx.fillText(`⏰ 截止：${notice.deadline}`, 102, ctaY + 261);
    }

    ctx.restore();
  };

  recorder.start();

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    drawFrame(f);
    if (onProgress && f % 10 === 0) {
      onProgress(Math.round((f / TOTAL_FRAMES) * 100));
    }
    await new Promise((r) => setTimeout(r, 1000 / FPS));
  }

  recorder.stop();
  const blob = await donePromise;
  if (onProgress) onProgress(100);
  return { blob, ext: picked.ext };
}

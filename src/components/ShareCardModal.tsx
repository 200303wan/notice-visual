import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Sparkles, X } from 'lucide-react';
import { NoticeTaskPublic } from '../types/task';

interface ShareCardModalProps {
  open: boolean;
  task: NoticeTaskPublic;
  qrCodeUrl: string;
  studentUrl: string;
  onClose: () => void;
}

type CardStyle = 'mist' | 'linen' | 'sage' | 'dusk';

interface CardTheme {
  label: string;
  swatch: string;
  bgTop: string;
  bgBottom: string;
  glow: string;
  cardBg: string;
  border: string;
  hairline: string;
  accent: string;
  title: string;
  sub: string;
  muted: string;
  pillBg: string;
  pillBorder: string;
  pillText: string;
  tagBg: string;
  tagText: string;
  qrPanelBg: string;
}

/**
 * 4 款高级淡雅莫兰迪 / 东方素雅配色：
 * 低饱和、柔和护眼、留白舒展，同时用克制的暖陶红/主题色稳稳托住重点信息
 */
const CARD_STYLES: Record<CardStyle, CardTheme> = {
  mist: {
    label: '云雾青瓷',
    swatch: '#DCE7EA',
    bgTop: '#F3F6F7',
    bgBottom: '#E7EEF0',
    glow: 'rgba(120, 162, 173, 0.14)',
    cardBg: '#FFFFFF',
    border: 'rgba(29, 41, 48, 0.08)',
    hairline: 'rgba(29, 41, 48, 0.07)',
    accent: '#3B6670',
    title: '#1C262B',
    sub: '#54646D',
    muted: '#8D9CA5',
    pillBg: '#FCF3F2',
    pillBorder: 'rgba(181, 84, 73, 0.18)',
    pillText: '#B55449',
    tagBg: '#F1F5F6',
    tagText: '#3A4F59',
    qrPanelBg: '#F7FAFB',
  },
  linen: {
    label: '素笺羊皮',
    swatch: '#EFE7DA',
    bgTop: '#F8F5EF',
    bgBottom: '#EFE9DE',
    glow: 'rgba(176, 146, 108, 0.14)',
    cardBg: '#FFFDF9',
    border: 'rgba(46, 38, 30, 0.08)',
    hairline: 'rgba(46, 38, 30, 0.07)',
    accent: '#8A6743',
    title: '#241F1A',
    sub: '#665D53',
    muted: '#9D9388',
    pillBg: '#FCF3F0',
    pillBorder: 'rgba(173, 79, 63, 0.18)',
    pillText: '#AD4F3F',
    tagBg: '#F5F0E7',
    tagText: '#4F463D',
    qrPanelBg: '#FAF7F1',
  },
  sage: {
    label: '疏竹青苔',
    swatch: '#DFE8DF',
    bgTop: '#F4F7F3',
    bgBottom: '#E7EFE6',
    glow: 'rgba(104, 148, 120, 0.14)',
    cardBg: '#FDFEFD',
    border: 'rgba(28, 41, 33, 0.08)',
    hairline: 'rgba(28, 41, 33, 0.07)',
    accent: '#3E6B52',
    title: '#1B261F',
    sub: '#526258',
    muted: '#8B9B91',
    pillBg: '#FCF3F2',
    pillBorder: 'rgba(176, 82, 70, 0.18)',
    pillText: '#B05246',
    tagBg: '#EFF4EE',
    tagText: '#384D40',
    qrPanelBg: '#F6FAF6',
  },
  dusk: {
    label: '暮山紫岚',
    swatch: '#E5E0EE',
    bgTop: '#F6F4F9',
    bgBottom: '#ECE8F3',
    glow: 'rgba(133, 114, 168, 0.14)',
    cardBg: '#FFFFFF',
    border: 'rgba(36, 31, 46, 0.08)',
    hairline: 'rgba(36, 31, 46, 0.07)',
    accent: '#64528A',
    title: '#221D2B',
    sub: '#60586F',
    muted: '#968FA6',
    pillBg: '#FDF2F5',
    pillBorder: 'rgba(173, 75, 97, 0.18)',
    pillText: '#AD4B61',
    tagBg: '#F3F0F8',
    tagText: '#4A405C',
    qrPanelBg: '#F8F6FB',
  },
};

function drawRoundedRect(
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
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text || '');
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      lines.push(line);
      line = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && chars.join('').length > lines.join('').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + '…';
  }
  return lines;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  open,
  task,
  qrCodeUrl,
  studentUrl,
  onClose,
}) => {
  const [styleKey, setStyleKey] = useState<CardStyle>('mist');
  const [warmNote, setWarmNote] = useState<string>('辛苦大家花 30 秒核对填写，有疑问随时群里联系');
  const [copiedImg, setCopiedImg] = useState(false);
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [cardDataUrl, setCardDataUrl] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const renderCard = async () => {
      // 2x Retina 极简邀请函比例（1080 x 640）
      const W = 1080;
      const H = 640;
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const theme = CARD_STYLES[styleKey];
      const fontSans =
        '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Microsoft YaHei", sans-serif';

      // 1. 淡雅氛围背景画布 + 角落轻光晕
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const radial = ctx.createRadialGradient(W * 0.85, H * 0.14, 20, W * 0.85, H * 0.14, 420);
      radial.addColorStop(0, theme.glow);
      radial.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, W, H);

      // 2. 主画纸卡片（Apple 轻柔长投影 + 发丝边框）
      const pad = 42;
      const cardX = pad;
      const cardY = pad;
      const cardW = W - pad * 2;
      const cardH = H - pad * 2;
      const cardR = 32;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 14;
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      ctx.restore();

      // 卡片顶部 4px 极简淡雅色带（裁切在圆角内）
      ctx.save();
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
      ctx.clip();
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(cardX, cardY, cardW, 5);
      ctx.restore();

      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 3. 顶栏：左侧极简品牌 + 通知类型，右侧截止时间柔光胶囊
      const innerPadX = 52;
      const leftX = cardX + innerPadX;
      const topY = cardY + 46;

      const modeName =
        task.collectionMode === 'vote'
          ? '投票通知'
          : task.collectionMode === 'chain'
          ? '群接龙'
          : task.collectionMode === 'schedule'
          ? '群约时间'
          : task.collectionMode === 'images'
          ? '图片收集'
          : '通知与填报';

      // 满幅圆角极简 W 徽标 + 金色光点
      drawRoundedRect(ctx, leftX, topY - 4, 38, 38, 10);
      ctx.fillStyle = '#1D1D1F';
      ctx.fill();
      ctx.fillStyle = '#F5B942';
      ctx.beginPath();
      ctx.arc(leftX + 19, topY + 6.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(leftX + 8.5, topY + 11.5);
      ctx.lineTo(leftX + 13.5, topY + 25);
      ctx.lineTo(leftX + 19, topY + 15);
      ctx.lineTo(leftX + 24.5, topY + 25);
      ctx.lineTo(leftX + 29.5, topY + 11.5);
      ctx.stroke();

      ctx.fillStyle = theme.title;
      ctx.font = `600 18px ${fontSans}`;
      ctx.fillText('简明见微', leftX + 50, topY + 13);
      ctx.fillStyle = theme.muted;
      ctx.font = `500 12px ${fontSans}`;
      ctx.fillText(`WW STUDIO  ·  ${modeName}`, leftX + 50, topY + 31);

      // 右上角柔和截止时间胶囊（重点醒目但不刺眼）
      const rawDl = task.notice.deadline || '请尽快办理';
      const dlText = `截止  ${rawDl.length > 22 ? rawDl.slice(0, 21) + '…' : rawDl}`;
      ctx.font = `600 15px ${fontSans}`;
      const dlW = Math.min(390, ctx.measureText(dlText).width + 44);
      const dlX = cardX + cardW - innerPadX - dlW;
      drawRoundedRect(ctx, dlX, topY - 2, dlW, 36, 18);
      ctx.fillStyle = theme.pillBg;
      ctx.fill();
      ctx.strokeStyle = theme.pillBorder;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 胶囊内小圆点
      ctx.fillStyle = theme.pillText;
      ctx.beginPath();
      ctx.arc(dlX + 18, topY + 16, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(dlText, dlX + 30, topY + 21);

      // 顶栏下方极细发丝分割线
      const headerLineY = topY + 56;
      ctx.strokeStyle = theme.hairline;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftX, headerLineY);
      ctx.lineTo(cardX + cardW - innerPadX, headerLineY);
      ctx.stroke();

      // 4. 中区：左栏核心重点（62%） + 右栏独立扫码区（38%，极细虚线竖隔）
      const dividerX = cardX + cardW - innerPadX - 278;
      const contentW = dividerX - leftX - 42;
      const bodyTopY = headerLineY + 52;

      // 极细虚线竖隔（高级邀请函 / 登机牌质感）
      ctx.save();
      ctx.strokeStyle = theme.hairline;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(dividerX, headerLineY + 26);
      ctx.lineTo(dividerX, cardY + cardH - 94);
      ctx.stroke();
      ctx.restore();

      // 主标题（最大视觉重心，舒展行高）
      let curY = bodyTopY;
      ctx.fillStyle = theme.title;
      ctx.font = `700 34px ${fontSans}`;
      const titleLines = wrapText(ctx, task.notice.title || '重要通知', contentW, 2);
      for (const line of titleLines) {
        ctx.fillText(line, leftX, curY);
        curY += 48;
      }

      // 摘要要点（留白呼吸，清晰阅读）
      curY += 6;
      ctx.fillStyle = theme.sub;
      ctx.font = `400 18px ${fontSans}`;
      const summary =
        task.notice.scopeSummary ||
        task.notice.subtitle ||
        '请长按右侧二维码查看通知重点并完成填写，提交后自动汇总给发起人。';
      const subLines = wrapText(ctx, summary, contentW, 3);
      for (const line of subLines) {
        ctx.fillText(line, leftX, curY);
        curY += 30;
      }

      // 需填关键项（淡雅轻胶囊，最多 4 个）
      const keyTags =
        task.collectionMode === 'vote'
          ? (task.voteConfig?.options || []).slice(0, 4)
          : task.collectionMode === 'schedule'
          ? (task.scheduleConfig?.slots || []).slice(0, 3)
          : (task.fields || []).map((f) => f.label).slice(0, 4);

      if (keyTags.length > 0) {
        curY += 16;
        ctx.fillStyle = theme.muted;
        ctx.font = `600 12px ${fontSans}`;
        ctx.fillText('需填核心项', leftX, curY);
        curY += 26;

        let tagX = leftX;
        ctx.font = `500 14px ${fontSans}`;
        for (const tag of keyTags) {
          const tText = tag.length > 10 ? tag.slice(0, 9) + '…' : tag;
          const tw = ctx.measureText(tText).width + 26;
          if (tagX + tw > leftX + contentW) break;
          drawRoundedRect(ctx, tagX, curY - 20, tw, 31, 10);
          ctx.fillStyle = theme.tagBg;
          ctx.fill();
          ctx.fillStyle = theme.tagText;
          ctx.fillText(tText, tagX + 13, curY + 1);
          tagX += tw + 10;
        }
      }

      // 5. 右栏：微凹托盘 + 立体浮雕凸起二维码陶瓷卡（Apple 硬件质感 + 微信秒识别）
      const qrPanelW = 248;
      const qrPanelH = 314;
      const qrPanelX = cardX + cardW - innerPadX - qrPanelW;
      const qrPanelY = headerLineY + 24;

      // 微凹雾面托盘（外浅内柔，衬托中间二维码立体凸起）
      drawRoundedRect(ctx, qrPanelX, qrPanelY, qrPanelW, qrPanelH, 26);
      const trayGrad = ctx.createLinearGradient(qrPanelX, qrPanelY, qrPanelX, qrPanelY + qrPanelH);
      trayGrad.addColorStop(0, theme.bgBottom);
      trayGrad.addColorStop(1, theme.qrPanelBg);
      ctx.fillStyle = trayGrad;
      ctx.fill();

      // 托盘顶部极轻内阴影线（制造微凹层次）
      ctx.save();
      drawRoundedRect(ctx, qrPanelX + 1, qrPanelY + 1, qrPanelW - 2, qrPanelH - 2, 25);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      const qrSize = 188;
      const qrX = qrPanelX + (qrPanelW - qrSize) / 2;
      const qrY = qrPanelY + 24;

      if (qrCodeUrl) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            // 第一层：柔和环境悬浮大投影（拉开立体纵深）
            ctx.save();
            ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
            ctx.shadowBlur = 30;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 16;
            drawRoundedRect(ctx, qrX, qrY, qrSize, qrSize, 20);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.restore();

            // 第二层：近距接触阴影（强化实体卡片“厚边凸起”感）
            ctx.save();
            ctx.shadowColor = 'rgba(15, 23, 42, 0.11)';
            ctx.shadowBlur = 7;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 4;
            drawRoundedRect(ctx, qrX, qrY, qrSize, qrSize, 20);
            const tileGrad = ctx.createLinearGradient(qrX, qrY, qrX + qrSize, qrY + qrSize);
            tileGrad.addColorStop(0, '#FFFFFF');
            tileGrad.addColorStop(1, '#F8FAFC');
            ctx.fillStyle = tileGrad;
            ctx.fill();
            ctx.restore();

            // 第三层：立体厚边高光斜切（左上亮光边 + 右下实体微暗边）
            ctx.save();
            drawRoundedRect(ctx, qrX + 0.75, qrY + 0.75, qrSize - 1.5, qrSize - 1.5, 19.25);
            const bevelGrad = ctx.createLinearGradient(qrX, qrY, qrX + qrSize, qrY + qrSize);
            bevelGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
            bevelGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.45)');
            bevelGrad.addColorStop(1, 'rgba(15, 23, 42, 0.13)');
            ctx.strokeStyle = bevelGrad;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();

            // 内部纯净白底静区 + 锐利不模糊的二维码（确保微信长按 0.2 秒极速识别）
            drawRoundedRect(ctx, qrX + 8, qrY + 8, qrSize - 16, qrSize - 16, 13);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();

            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, qrX + 14, qrY + 14, qrSize - 28, qrSize - 28);
            ctx.restore();
            resolve();
          };
          img.onerror = () => resolve();
          img.src = qrCodeUrl;
        });
      }

      // 扫码引导文字（克制高级）
      ctx.textAlign = 'center';
      ctx.fillStyle = theme.title;
      ctx.font = `600 16px ${fontSans}`;
      ctx.fillText('长按识别 · 直达填报', qrPanelX + qrPanelW / 2, qrY + qrSize + 44);
      ctx.fillStyle = theme.muted;
      ctx.font = `400 13px ${fontSans}`;
      ctx.fillText('免下载 · 自动汇总给发起人', qrPanelX + qrPanelW / 2, qrY + qrSize + 68);
      ctx.textAlign = 'left';

      // 6. 底栏：极细发丝线 + 暖心寄语与发起人落款
      const footerLineY = cardY + cardH - 74;
      ctx.strokeStyle = theme.hairline;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftX, footerLineY);
      ctx.lineTo(cardX + cardW - innerPadX, footerLineY);
      ctx.stroke();

      const footerTextY = footerLineY + 42;
      const senderLabel = `${task.notice.sender || '通知发起人'}`;
      ctx.fillStyle = theme.accent;
      ctx.font = `600 15px ${fontSans}`;
      ctx.fillText(senderLabel, leftX, footerTextY);
      const senderW = ctx.measureText(senderLabel).width;

      if (warmNote.trim()) {
        ctx.fillStyle = theme.muted;
        ctx.font = `400 15px ${fontSans}`;
        ctx.fillText('·', leftX + senderW + 12, footerTextY);
        ctx.fillStyle = theme.sub;
        const noteMaxW = cardW - innerPadX * 2 - senderW - 150;
        const noteLines = wrapText(ctx, warmNote.trim(), Math.max(120, noteMaxW), 1);
        if (noteLines[0]) {
          ctx.fillText(noteLines[0], leftX + senderW + 28, footerTextY);
        }
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = theme.muted;
      ctx.font = `500 12px ${fontSans}`;
      ctx.fillText('简明见微 · WW STUDIO', cardX + cardW - innerPadX, footerTextY - 1);
      ctx.textAlign = 'left';

      if (!cancelled) {
        setCardDataUrl(canvas.toDataURL('image/png'));
      }
    };

    renderCard();
    return () => {
      cancelled = true;
    };
  }, [open, task, qrCodeUrl, styleKey, warmNote]);

  if (!open) return null;

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedImg(true);
        setTimeout(() => setCopiedImg(false), 2200);
        return;
      }
    } catch {
      // fallback download
    }
    handleDownload();
  };

  const handleDownload = () => {
    if (!cardDataUrl) return;
    const a = document.createElement('a');
    a.href = cardDataUrl;
    a.download = `${task.notice.title || '通知邀请卡'}_小卡片.png`;
    a.click();
  };

  const handleCopyRichText = () => {
    const items = (task.fields || []).map((f) => f.label).slice(0, 6).join('、');
    const txt = [
      `【${task.notice.title}】`,
      `截止时间：${task.notice.deadline}`,
      items ? `需填内容：${items}` : '',
      warmNote ? `${warmNote}` : '',
      `直达链接（或长按上方小卡片扫码）：${studentUrl}`,
    ]
      .filter(Boolean)
      .join('\n');
    navigator.clipboard?.writeText(txt);
    setCopiedBundle(true);
    setTimeout(() => setCopiedBundle(false), 2200);
  };

  return (
    <div className="apple-backdrop-in fixed inset-0 bg-slate-950/45 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="apple-modal-in ds-modal-surface max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="shrink-0 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-slate-600" />
            <span className="ds-heading">
              通知邀请小卡片 · 淡雅高定版
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
          {/* 实时预览 */}
          <div className="rounded-2xl overflow-hidden border border-slate-200/70 bg-[#F5F5F7]">
            <canvas ref={canvasRef} className="hidden" />
            {cardDataUrl ? (
              <img src={cardDataUrl} alt="通知邀请小卡片" className="w-full h-auto block" />
            ) : (
              <div className="aspect-[1080/640] animate-pulse bg-slate-100" />
            )}
          </div>

          {/* 淡雅配色与暖心寄语定制 */}
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <div className="ds-caption font-semibold">选择淡雅配色</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(CARD_STYLES) as CardStyle[]).map((k) => {
                  const s = CARD_STYLES[k];
                  const active = styleKey === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setStyleKey(k)}
                      className={`apple-tap px-3 py-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition cursor-pointer ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                          : 'border-slate-200/90 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10 shrink-0"
                        style={{ backgroundColor: s.swatch }}
                      />
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="ds-caption font-semibold">卡片底部寄语（温润提醒，提升配合度）</div>
              <input
                type="text"
                value={warmNote}
                onChange={(e) => setWarmNote(e.target.value)}
                placeholder="如：辛苦大家花 30 秒核对填写，有疑问随时群里联系"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-xs text-slate-800 focus:outline-none focus:border-slate-400 transition"
              />
            </div>
          </div>

          {/* 快捷操作按钮 */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleCopyRichText}
              className="apple-tap px-4 py-2.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedBundle ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedBundle ? '已复制配套话术+链接' : '复制配套话术 + 链接'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="apple-tap px-4 py-2.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> 保存高清图
            </button>
            <button
              type="button"
              onClick={handleCopyImage}
              className="apple-tap px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedImg ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedImg ? '已复制！直接去微信群 Ctrl+V 粘贴' : '一键复制小卡片（直接贴微信群）'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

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

type CardStyle = 'snow' | 'obsidian' | 'warm';

const CARD_STYLES: Record<
  CardStyle,
  {
    label: string;
    bgTop: string;
    bgBottom: string;
    cardBg: string;
    border: string;
    title: string;
    sub: string;
    muted: string;
    pillBg: string;
    pillText: string;
    tagBg: string;
    tagText: string;
    accent: string;
  }
> = {
  snow: {
    label: '极简雪白',
    bgTop: '#F8FAFC',
    bgBottom: '#EEF2F7',
    cardBg: '#FFFFFF',
    border: '#E2E8F0',
    title: '#0F172A',
    sub: '#475569',
    muted: '#94A3B8',
    pillBg: '#FEF2F2',
    pillText: '#DC2626',
    tagBg: '#F1F5F9',
    tagText: '#334155',
    accent: '#0F172A',
  },
  obsidian: {
    label: '午夜黑金',
    bgTop: '#0B1120',
    bgBottom: '#111827',
    cardBg: '#141C2F',
    border: 'rgba(255,255,255,0.12)',
    title: '#F8FAFC',
    sub: '#CBD5E1',
    muted: '#64748B',
    pillBg: 'rgba(245,158,11,0.16)',
    pillText: '#FBBF24',
    tagBg: 'rgba(255,255,255,0.08)',
    tagText: '#E2E8F0',
    accent: '#F59E0B',
  },
  warm: {
    label: '暖光米白',
    bgTop: '#FAF7F2',
    bgBottom: '#F2ECE1',
    cardBg: '#FFFDF9',
    border: '#E7DFD1',
    title: '#1C1917',
    sub: '#57534E',
    muted: '#A8A29E',
    pillBg: '#FFF7ED',
    pillText: '#C2410C',
    tagBg: '#F5EFE6',
    tagText: '#44403C',
    accent: '#D97706',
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
  const [styleKey, setStyleKey] = useState<CardStyle>('snow');
  const [warmNote, setWarmNote] = useState<string>('辛苦大家花 30 秒核对填写，感谢配合 ✨');
  const [copiedImg, setCopiedImg] = useState(false);
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [cardDataUrl, setCardDataUrl] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const renderCard = async () => {
      const W = 900;
      const H = 560;
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const theme = CARD_STYLES[styleKey];
      // 外层渐变画布
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, theme.bgTop);
      grad.addColorStop(1, theme.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 主卡片容器
      const pad = 34;
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 32);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      ctx.restore();

      drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 32);
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 顶部品牌标识与模式标签
      const leftX = pad + 42;
      const topY = pad + 44;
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

      // W 徽标小方块
      drawRoundedRect(ctx, leftX, topY - 4, 34, 34, 9);
      ctx.fillStyle = styleKey === 'obsidian' ? '#FFFFFF' : '#0F172A';
      ctx.fill();
      ctx.strokeStyle = styleKey === 'obsidian' ? '#0F172A' : '#FFFFFF';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(leftX + 8, topY + 7);
      ctx.lineTo(leftX + 12.5, topY + 21);
      ctx.lineTo(leftX + 17, topY + 12);
      ctx.lineTo(leftX + 21.5, topY + 21);
      ctx.lineTo(leftX + 26, topY + 7);
      ctx.stroke();

      ctx.fillStyle = theme.title;
      ctx.font = '700 18px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('简明见微', leftX + 46, topY + 13);
      ctx.fillStyle = theme.muted;
      ctx.font = '600 11px "Inter", "Microsoft YaHei", sans-serif';
      ctx.fillText(`WW STUDIO · ${modeName}`, leftX + 46, topY + 29);

      // 右上角截止时间胶囊
      const dlText = `截止：${task.notice.deadline || '请尽快办理'}`;
      ctx.font = '600 14px "PingFang SC", "Microsoft YaHei", sans-serif';
      const dlW = Math.min(340, ctx.measureText(dlText).width + 32);
      const dlX = W - pad - 42 - dlW;
      drawRoundedRect(ctx, dlX, topY - 2, dlW, 32, 16);
      ctx.fillStyle = theme.pillBg;
      ctx.fill();
      ctx.fillStyle = theme.pillText;
      ctx.fillText(
        dlText.length > 22 ? dlText.slice(0, 21) + '…' : dlText,
        dlX + 16,
        topY + 19
      );

      // 左侧核心内容区
      const contentW = 510;
      let curY = topY + 84;
      ctx.fillStyle = theme.title;
      ctx.font = '700 32px "PingFang SC", "Microsoft YaHei", sans-serif';
      const titleLines = wrapText(ctx, task.notice.title || '重要通知', contentW, 2);
      for (const line of titleLines) {
        ctx.fillText(line, leftX, curY);
        curY += 44;
      }

      // 一句话摘要
      curY += 6;
      ctx.fillStyle = theme.sub;
      ctx.font = '400 17px "PingFang SC", "Microsoft YaHei", sans-serif';
      const summary =
        task.notice.scopeSummary ||
        task.notice.subtitle ||
        '请长按右侧二维码查看通知重点并完成填报，提交后自动汇总。';
      const subLines = wrapText(ctx, summary, contentW, 3);
      for (const line of subLines) {
        ctx.fillText(line, leftX, curY);
        curY += 28;
      }

      // 重点填报项标签（最多 4 个）
      const keyTags =
        task.collectionMode === 'vote'
          ? (task.voteConfig?.options || []).slice(0, 4)
          : task.collectionMode === 'schedule'
          ? (task.scheduleConfig?.slots || []).slice(0, 3)
          : (task.fields || []).map((f) => f.label).slice(0, 4);

      if (keyTags.length > 0) {
        curY += 12;
        let tagX = leftX;
        ctx.font = '600 13px "PingFang SC", "Microsoft YaHei", sans-serif';
        for (const tag of keyTags) {
          const tText = tag.length > 10 ? tag.slice(0, 9) + '…' : tag;
          const tw = ctx.measureText(tText).width + 22;
          if (tagX + tw > leftX + contentW) break;
          drawRoundedRect(ctx, tagX, curY - 18, tw, 28, 10);
          ctx.fillStyle = theme.tagBg;
          ctx.fill();
          ctx.fillStyle = theme.tagText;
          ctx.fillText(tText, tagX + 11, curY + 1);
          tagX += tw + 10;
        }
      }

      // 底部发起人与情绪价值暖心语
      const bottomY = H - pad - 42;
      ctx.fillStyle = theme.muted;
      ctx.font = '500 14px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(`发布人：${task.notice.sender || '通知发起人'}`, leftX, bottomY - 24);
      ctx.fillStyle = theme.sub;
      ctx.font = '500 15px "PingFang SC", "Microsoft YaHei", sans-serif';
      const noteLines = wrapText(ctx, warmNote, contentW, 1);
      if (noteLines[0]) ctx.fillText(noteLines[0], leftX, bottomY);

      // 右侧二维码卡片区
      const qrBoxW = 216;
      const qrBoxH = 276;
      const qrBoxX = W - pad - 42 - qrBoxW;
      const qrBoxY = topY + 66;
      drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxW, qrBoxH, 24);
      ctx.fillStyle = styleKey === 'obsidian' ? '#FFFFFF' : theme.tagBg;
      ctx.fill();

      if (qrCodeUrl) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            drawRoundedRect(ctx, qrBoxX + 18, qrBoxY + 18, 180, 180, 14);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.drawImage(img, qrBoxX + 24, qrBoxY + 24, 168, 168);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = qrCodeUrl;
        });
      }

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 15px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('长按扫码 · 直达填报', qrBoxX + qrBoxW / 2, qrBoxY + 228);
      ctx.fillStyle = '#64748B';
      ctx.font = '500 12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('免下载 · 自动汇总给发起人', qrBoxX + qrBoxW / 2, qrBoxY + 250);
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
      `✨【${task.notice.title}】`,
      `⏰ 截止时间：${task.notice.deadline}`,
      items ? `📌 需填内容：${items}` : '',
      warmNote ? `💬 ${warmNote}` : '',
      `👉 点击直达填报（或长按上方小卡片扫码）：${studentUrl}`,
    ]
      .filter(Boolean)
      .join('\n');
    navigator.clipboard?.writeText(txt);
    setCopiedBundle(true);
    setTimeout(() => setCopiedBundle(false), 2200);
  };

  return (
    <div className="apple-backdrop-in fixed inset-0 bg-slate-950/50 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="apple-modal-in bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="shrink-0 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span className="text-sm font-bold text-slate-900">
              通知邀请小卡片（发微信群 · 同学长按扫码直达）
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
          <div className="rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-50">
            <canvas ref={canvasRef} className="hidden" />
            {cardDataUrl ? (
              <img src={cardDataUrl} alt="通知邀请小卡片" className="w-full h-auto block" />
            ) : (
              <div className="aspect-[900/560] animate-pulse bg-slate-100" />
            )}
          </div>

          {/* 风格与暖心语定制 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">卡片主题风格</div>
              <div className="flex gap-1.5">
                {(Object.keys(CARD_STYLES) as CardStyle[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setStyleKey(k)}
                    className={`flex-1 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      styleKey === k
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {CARD_STYLES[k].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">
                卡片底部寄语（提升情绪价值）
              </div>
              <input
                type="text"
                value={warmNote}
                onChange={(e) => setWarmNote(e.target.value)}
                placeholder="如：辛苦大家花 30 秒核对填写，感谢配合 ✨"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-xs focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>

          {/* 快捷操作按钮 */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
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
              <Download className="w-3.5 h-3.5" /> 保存图片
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

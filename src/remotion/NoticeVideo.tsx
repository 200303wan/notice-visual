import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { NoticeData, PosterTheme } from '../types/notice';

export const VIDEO_FPS = 30;
export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
export const VIDEO_DURATION_FRAMES = 540; // 18 秒 @ 30fps

const FONT_FAMILY =
  '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", -apple-system, BlinkMacSystemFont, sans-serif';

const PALETTES: Record<
  PosterTheme,
  { bg1: string; bg2: string; accent: string; accentSoft: string; highlight: string }
> = {
  crimson: {
    bg1: '#7f1d1d',
    bg2: '#0f172a',
    accent: '#ef4444',
    accentSoft: 'rgba(239,68,68,0.18)',
    highlight: '#fde047',
  },
  cobalt: {
    bg1: '#1e3a8a',
    bg2: '#0f172a',
    accent: '#3b82f6',
    accentSoft: 'rgba(59,130,246,0.2)',
    highlight: '#38bdf8',
  },
  emerald: {
    bg1: '#064e3b',
    bg2: '#0f172a',
    accent: '#10b981',
    accentSoft: 'rgba(16,185,129,0.2)',
    highlight: '#6ee7b7',
  },
  dark: {
    bg1: '#1e293b',
    bg2: '#020617',
    accent: '#f59e0b',
    accentSoft: 'rgba(245,158,11,0.18)',
    highlight: '#fbbf24',
  },
};

const SceneProgressBar: React.FC<{ totalFrame: number; accent: string }> = ({
  totalFrame,
  accent,
}) => {
  const pct = Math.min(100, (totalFrame / VIDEO_DURATION_FRAMES) * 100);
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 12,
        backgroundColor: 'rgba(255,255,255,0.12)',
        zIndex: 50,
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          backgroundColor: accent,
        }}
      />
    </div>
  );
};

// 场景 1 (0~105f, 3.5s)：操作教程开场 + 目标与截止时间
const Scene1Opener: React.FC<{ notice: NoticeData }> = ({ notice }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = PALETTES[notice.theme] || PALETTES.crimson;

  const badgeScale = spring({ frame, fps, config: { damping: 12, stiffness: 180 } });
  const titleY = interpolate(
    spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 14 } }),
    [0, 1],
    [70, 0]
  );
  const titleOpacity = interpolate(frame, [4, 18], [0, 1], { extrapolateRight: 'clamp' });
  const cardScale = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: { damping: 12, stiffness: 140 },
  });
  const pulse = 1 + Math.sin(frame * 0.22) * 0.02;

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(155deg, ${palette.bg1} 0%, ${palette.bg2} 75%)`,
        fontFamily: FONT_FAMILY,
        color: '#ffffff',
        padding: '120px 68px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            backgroundColor: palette.accent,
            padding: '18px 36px',
            borderRadius: 999,
            fontSize: 34,
            fontWeight: 800,
            transform: `scale(${badgeScale})`,
            boxShadow: '0 16px 40px rgba(0,0,0,0.35)',
          }}
        >
          <span>🎬 18秒手把手操作教程</span>
        </div>

        <div
          style={{
            marginTop: 56,
            fontSize: 80,
            fontWeight: 900,
            lineHeight: 1.22,
            letterSpacing: -1,
            transform: `translateY(${titleY}px)`,
            opacity: titleOpacity,
          }}
        >
          {notice.title}
        </div>

        <div
          style={{
            marginTop: 28,
            fontSize: 36,
            color: 'rgba(255,255,255,0.85)',
            lineHeight: 1.45,
            opacity: titleOpacity,
          }}
        >
          跟着下面 3 步操作，一次填对不被打回 👇
        </div>
      </div>

      {/* 行动概览卡 */}
      <div
        style={{
          backgroundColor: 'rgba(255,255,255,0.1)',
          border: `3px solid ${palette.highlight}`,
          borderRadius: 36,
          padding: '42px 46px',
          transform: `scale(${cardScale * pulse})`,
          boxShadow: '0 24px 60px rgba(0,0,0,0.4)',
        }}
      >
        <div style={{ fontSize: 30, color: 'rgba(255,255,255,0.82)', fontWeight: 700 }}>
          ⏰ 截止时间
        </div>
        <div
          style={{
            marginTop: 14,
            fontSize: 56,
            fontWeight: 900,
            color: palette.highlight,
            lineHeight: 1.25,
          }}
        >
          {notice.deadline}
        </div>

        {notice.attachment && (
          <div
            style={{
              marginTop: 24,
              backgroundColor: 'rgba(16,185,129,0.22)',
              border: '1px solid rgba(110,231,183,0.45)',
              borderRadius: 18,
              padding: '16px 24px',
              fontSize: 28,
              fontWeight: 700,
              color: '#a7f3d0',
            }}
          >
            📎 涉及表格/附件：{notice.attachment}
          </div>
        )}

        <div
          style={{
            marginTop: 24,
            paddingTop: 20,
            borderTop: '1px solid rgba(255,255,255,0.2)',
            fontSize: 30,
            color: '#e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>接收人：{notice.sender}</span>
          <span style={{ color: palette.highlight, fontWeight: 800 }}>第 1 步开始 →</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// 场景 2 (105~270f, 5.5s)：第 1 步 · 手把手示范逐项填写
const Scene2StepByStepFill: React.FC<{ notice: NoticeData }> = ({ notice }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = PALETTES[notice.theme] || PALETTES.crimson;

  // 构建示范填写字段列表（优先用 tableDemo，否则用 steps）
  const demoFields: { label: string; value: string; highlight?: boolean }[] =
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

  const activeIdx = Math.min(
    demoFields.length - 1,
    Math.floor(frame / Math.max(20, Math.floor(135 / Math.max(1, demoFields.length))))
  );

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(180deg, #0f172a 0%, #1e293b 100%)',
        fontFamily: FONT_FAMILY,
        color: '#ffffff',
        padding: '96px 60px',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div>
        <div
          style={{
            display: 'inline-block',
            backgroundColor: palette.accent,
            padding: '10px 26px',
            borderRadius: 999,
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          操作第 1 步 · 照着这样填
        </div>
        <div style={{ fontSize: 64, fontWeight: 900, marginTop: 18 }}>
          逐项填写示范
        </div>
        <div style={{ fontSize: 30, color: '#94a3b8', marginTop: 8 }}>
          打开表格或在线填报页，按顺序填入对应内容
        </div>
      </div>

      {/* 模拟手机/电脑填表卡片 */}
      <div
        style={{
          marginTop: 42,
          backgroundColor: '#ffffff',
          color: '#0f172a',
          borderRadius: 32,
          padding: '34px 36px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '2px solid #e2e8f0',
            paddingBottom: 18,
          }}
        >
          <span style={{ fontSize: 30, fontWeight: 900, color: '#0f172a' }}>
            📝 {notice.attachment || '信息填报表'}
          </span>
          <span
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: '#059669',
              backgroundColor: '#ecfdf5',
              padding: '6px 18px',
              borderRadius: 999,
            }}
          >
            正在演示第 {activeIdx + 1}/{demoFields.length} 项
          </span>
        </div>

        {demoFields.slice(0, 5).map((field, idx) => {
          const itemStart = idx * 24;
          const entered = spring({
            frame: Math.max(0, frame - itemStart),
            fps,
            config: { damping: 14, stiffness: 170 },
          });
          const isCurrent = idx === activeIdx;
          const isDone = frame > itemStart + 18;

          return (
            <div
              key={idx}
              style={{
                borderRadius: 20,
                padding: '22px 26px',
                border: isCurrent
                  ? `4px solid ${palette.accent}`
                  : field.highlight
                  ? '3px solid #f59e0b'
                  : '2px solid #e2e8f0',
                backgroundColor: isCurrent
                  ? '#fff7ed'
                  : field.highlight
                  ? '#fefce8'
                  : '#f8fafc',
                transform: `scale(${0.96 + entered * 0.04})`,
                opacity: Math.max(0.25, entered),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#64748b' }}>
                  {idx + 1}. {field.label}
                </div>
                <div
                  style={{
                    fontSize: 36,
                    fontWeight: 900,
                    color: field.highlight ? '#b91c1c' : '#0f172a',
                    marginTop: 6,
                  }}
                >
                  {isDone ? field.value : '正在输入...'}
                </div>
              </div>
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 999,
                  backgroundColor: isDone ? '#10b981' : '#e2e8f0',
                  color: '#ffffff',
                  fontSize: 28,
                  fontWeight: 900,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {isDone ? '✓' : idx + 1}
              </div>
            </div>
          );
        })}
      </div>

      {/* 底部提示条 */}
      {notice.allowedCategories.length > 0 && (
        <div
          style={{
            marginTop: 'auto',
            backgroundColor: 'rgba(255,255,255,0.08)',
            borderRadius: 22,
            padding: '22px 28px',
            fontSize: 26,
            color: '#cbd5e1',
            lineHeight: 1.5,
          }}
        >
          <span style={{ color: palette.highlight, fontWeight: 800 }}>📌 类别限定：</span>
          {notice.allowedCategories.slice(0, 5).join(' / ')}
          {notice.allowedCategories.length > 5 ? ' 等' : ''}
        </div>
      )}
    </AbsoluteFill>
  );
};

// 场景 3 (270~420f, 5s)：第 2 步 · 提交前格式防错核对
const Scene3FormatCheck: React.FC<{ notice: NoticeData }> = ({ notice }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(180deg, #111827 0%, #0f172a 100%)',
        fontFamily: FONT_FAMILY,
        color: '#ffffff',
        padding: '100px 60px',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div>
        <div
          style={{
            display: 'inline-block',
            backgroundColor: '#f59e0b',
            color: '#0f172a',
            padding: '10px 26px',
            borderRadius: 999,
            fontSize: 28,
            fontWeight: 900,
          }}
        >
          操作第 2 步 · 提交前核对
        </div>
        <div style={{ fontSize: 64, fontWeight: 900, marginTop: 18 }}>
          这几个细节别填错
        </div>
        <div style={{ fontSize: 30, color: '#94a3b8', marginTop: 8 }}>
          核对以下易错格式，避免被打回重填
        </div>
      </div>

      <div style={{ marginTop: 44, display: 'flex', flexDirection: 'column', gap: 28 }}>
        {notice.pitfalls.slice(0, 3).map((p, idx) => {
          const delay = 8 + idx * 22;
          const s = spring({
            frame: Math.max(0, frame - delay),
            fps,
            config: { damping: 14, stiffness: 150 },
          });

          return (
            <div
              key={p.id}
              style={{
                backgroundColor: 'rgba(255,255,255,0.06)',
                borderRadius: 28,
                padding: '30px 34px',
                border: '2px solid rgba(255,255,255,0.12)',
                transform: `translateY(${interpolate(s, [0, 1], [40, 0])}px)`,
                opacity: s,
              }}
            >
              <div style={{ fontSize: 34, fontWeight: 800, color: '#fde047', marginBottom: 16 }}>
                🔍 核对项 {idx + 1}：{p.label}
              </div>
              <div
                style={{
                  backgroundColor: 'rgba(16,185,129,0.2)',
                  border: '2px solid #10b981',
                  borderRadius: 16,
                  padding: '16px 22px',
                  fontSize: 30,
                  fontWeight: 800,
                  color: '#6ee7b7',
                  marginBottom: 12,
                }}
              >
                ✅ 正确示范：{p.correct}
              </div>
              <div
                style={{
                  backgroundColor: 'rgba(239,68,68,0.18)',
                  border: '2px solid #ef4444',
                  borderRadius: 16,
                  padding: '14px 22px',
                  fontSize: 28,
                  color: '#fca5a5',
                }}
              >
                ❌ 常见错误：{p.wrong}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// 场景 4 (420~540f, 4s)：第 3 步 · 完整提交动作与截止提醒
const Scene4SubmitFlow: React.FC<{ notice: NoticeData }> = ({ notice }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = PALETTES[notice.theme] || PALETTES.crimson;
  const ctaScale = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: { damping: 12, stiffness: 150 },
  });

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(155deg, ${palette.bg1} 0%, ${palette.bg2} 80%)`,
        fontFamily: FONT_FAMILY,
        color: '#ffffff',
        padding: '100px 64px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div>
        <div
          style={{
            display: 'inline-block',
            backgroundColor: '#10b981',
            color: '#ffffff',
            padding: '10px 26px',
            borderRadius: 999,
            fontSize: 28,
            fontWeight: 900,
          }}
        >
          操作第 3 步 · 保存并提交
        </div>
        <div style={{ fontSize: 66, fontWeight: 900, marginTop: 18 }}>
          全流程 4 步收尾
        </div>

        <div style={{ marginTop: 40, display: 'flex', flexDirection: 'column', gap: 22 }}>
          {notice.steps.slice(0, 4).map((step, i) => {
            const p = spring({
              frame: Math.max(0, frame - i * 10),
              fps,
              config: { damping: 14 },
            });
            return (
              <div
                key={step.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 24,
                  opacity: p,
                  transform: `translateX(${interpolate(p, [0, 1], [-40, 0])}px)`,
                }}
              >
                <div
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 18,
                    backgroundColor: palette.highlight,
                    color: '#0f172a',
                    fontSize: 32,
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {i + 1}
                </div>
                <div>
                  <div style={{ fontSize: 36, fontWeight: 800 }}>{step.title}</div>
                  <div style={{ fontSize: 27, color: 'rgba(255,255,255,0.82)', marginTop: 6 }}>
                    {step.detail}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 最终提交动作大卡 */}
      <div
        style={{
          backgroundColor: '#ffffff',
          color: '#0f172a',
          borderRadius: 36,
          padding: '38px 42px',
          transform: `scale(${ctaScale})`,
          boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
        }}
      >
        <div style={{ fontSize: 26, fontWeight: 800, color: '#64748b', marginBottom: 10 }}>
          📮 最终提交方式
        </div>
        <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1.35 }}>
          {notice.submitMethod}
        </div>
        <div
          style={{
            marginTop: 22,
            backgroundColor: palette.accent,
            color: '#ffffff',
            borderRadius: 20,
            padding: '20px 28px',
            fontSize: 34,
            fontWeight: 900,
            textAlign: 'center',
          }}
        >
          ⏰ 截止：{notice.deadline}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const NoticeVideo: React.FC<{ notice: NoticeData }> = ({ notice }) => {
  const frame = useCurrentFrame();
  const palette = PALETTES[notice.theme] || PALETTES.crimson;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0f172a' }}>
      <SceneProgressBar totalFrame={frame} accent={palette.highlight} />
      <Sequence from={0} durationInFrames={105}>
        <Scene1Opener notice={notice} />
      </Sequence>
      <Sequence from={105} durationInFrames={165}>
        <Scene2StepByStepFill notice={notice} />
      </Sequence>
      <Sequence from={270} durationInFrames={150}>
        <Scene3FormatCheck notice={notice} />
      </Sequence>
      <Sequence from={420} durationInFrames={120}>
        <Scene4SubmitFlow notice={notice} />
      </Sequence>
    </AbsoluteFill>
  );
};

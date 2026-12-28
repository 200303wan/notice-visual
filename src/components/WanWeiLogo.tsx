import React from 'react';

interface WanWeiLogoProps {
  size?: number;
  className?: string;
}

/**
 * 简明见微 · WW Studio 专属极简徽标：
 * - Apple 风格圆角矩形（Squircle）深曜石渐变底
 * - 极简单笔几何「W」折线，利落无重影
 * - 顶部暖金光点，寓意明朗清晰、一眼点亮重点
 */
export const WanWeiLogo: React.FC<WanWeiLogoProps> = ({ size = 34, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-label="简明见微 · WW Studio Logo"
    >
      <defs>
        <linearGradient id="ww_bg" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#27272A" />
          <stop offset="100%" stopColor="#09090B" />
        </linearGradient>
        <linearGradient id="ww_spark" x1="28" y1="12" x2="36" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="64" height="64" rx="16" fill="url(#ww_bg)" />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="15.25"
        stroke="white"
        strokeOpacity="0.14"
        strokeWidth="1.5"
      />
      <path
        d="M14 23.5L21.8 45.5L32 28.5L42.2 45.5L50 23.5"
        stroke="#FFFFFF"
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="16.5" r="3.8" fill="url(#ww_spark)" />
    </svg>
  );
};

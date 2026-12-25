import React, { useState } from 'react';
import { Player } from '@remotion/player';
import { Film, Download, Loader2, CheckCircle2, AlertCircle, Globe } from 'lucide-react';
import { NoticeData } from '../types/notice';
import {
  NoticeVideo,
  VIDEO_DURATION_FRAMES,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from '../remotion/NoticeVideo';
import { exportVideoInBrowser } from '../utils/browserVideoExporter';

interface VideoStudioViewProps {
  notice: NoticeData;
}

export const VideoStudioView: React.FC<VideoStudioViewProps> = ({ notice }) => {
  const [renderingMode, setRenderingMode] = useState<'none' | 'remotion' | 'browser'>('none');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleBrowserExport = async () => {
    setRenderingMode('browser');
    setErrorMsg('');
    setStatusMsg('正在浏览器内直接录制 9:16 通知短视频（联网打开即可用，无需本地后端）...');
    try {
      const { blob, ext } = await exportVideoInBrowser(notice, (pct) => {
        setStatusMsg(`正在浏览器内生成短视频：${pct}%...`);
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${notice.title.replace(/[\\/:*?"<>|]/g, '')}_秒懂短视频.${ext}`;
      link.click();
      URL.revokeObjectURL(url);
      setStatusMsg(`✅ 浏览器直出视频已保存（.${ext}），可直接发微信群！`);
    } catch (err) {
      setErrorMsg('浏览器录制失败：' + (err instanceof Error ? err.message : String(err)));
      setStatusMsg('');
    } finally {
      setRenderingMode('none');
    }
  };

  const handleRenderMp4 = async () => {
    setRenderingMode('remotion');
    setErrorMsg('');
    setStatusMsg('正在调用本地 Remotion 引擎渲染 1080×1920 高清 MP4（首次打包约 15~30 秒）...');
    try {
      const res = await fetch('/api/render-mp4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notice }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `渲染服务返回状态码 ${res.status}`);
      }

      setStatusMsg('渲染完成，正在下载高清 MP4 文件...');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${notice.title.replace(/[\\/:*?"<>|]/g, '')}_高清Remotion短视频.mp4`;
      link.click();
      URL.revokeObjectURL(url);
      setStatusMsg('✅ 高清 1080×1920 MP4 已生成并开始下载，可直接拖进微信群！');
    } catch (err) {
      setErrorMsg(
        '本地 Remotion 服务未连接（如果你是在纯静态线上网页打开，请直接点左侧「浏览器直出视频」即可免安装导出）。详情：' +
          (err instanceof Error ? err.message : String(err))
      );
      setStatusMsg('');
    } finally {
      setRenderingMode('none');
    }
  };

  const isBusy = renderingMode !== 'none';

  return (
    <div className="flex flex-col h-full">
      {/* 顶部控制条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Film className="w-4 h-4 text-rose-600" />
          <span>9:16 微信群竖屏解说视频（双导出模式：纯浏览器直出 + Remotion 高清）</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleBrowserExport}
            disabled={isBusy}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition disabled:opacity-60 cursor-pointer"
          >
            {renderingMode === 'browser' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Globe className="w-3.5 h-3.5" />
            )}
            {renderingMode === 'browser' ? '浏览器录制中...' : '浏览器直出视频（免安装）'}
          </button>

          <button
            onClick={handleRenderMp4}
            disabled={isBusy}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-60 cursor-pointer"
          >
            {renderingMode === 'remotion' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {renderingMode === 'remotion' ? 'Remotion 渲染中...' : '高清 MP4 (Remotion)'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          {isBusy ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Remotion 实时预览器 */}
      <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center py-3 px-2 bg-slate-900/95 rounded-2xl border border-slate-800">
        <div className="w-full max-w-[340px] rounded-2xl overflow-hidden shadow-2xl ring-2 ring-white/10">
          <Player
            component={NoticeVideo}
            inputProps={{ notice }}
            durationInFrames={VIDEO_DURATION_FRAMES}
            fps={VIDEO_FPS}
            compositionWidth={VIDEO_WIDTH}
            compositionHeight={VIDEO_HEIGHT}
            style={{
              width: '100%',
              aspectRatio: '9 / 16',
            }}
            controls
            loop
          />
        </div>
        <p className="text-[11px] text-slate-400 mt-3 text-center">
          左侧修改任何通知内容，上方视频画面实时同步更新 · 支持纯静态网页直出或本地 Remotion 渲染
        </p>
      </div>
    </div>
  );
};

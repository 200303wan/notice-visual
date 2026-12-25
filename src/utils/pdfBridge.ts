import * as pdfjsLib from 'pdfjs-dist';
import { recognizeNoticeImage } from './ocrHelper';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

/**
 * 纯浏览器端 PDF 通知解析：
 * 1) 优先提取可复制文字层（毫秒级，支持多页红头文件）
 * 2) 若检测到是纯图片扫描版 PDF（提取文字 < 15 字），自动把前 2 页转图片跑本地中文 OCR
 */
export async function parsePdfDocument(
  file: File,
  onProgress?: (status: string, pct: number) => void
): Promise<{ rawText: string; pageCount: number; usedOcr: boolean }> {
  const arrayBuffer = await file.arrayBuffer();
  onProgress?.('正在解析 PDF 文档...', 15);

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const maxTextPages = Math.min(pageCount, 20);

  const pageTexts: string[] = [];
  for (let p = 1; p <= maxTextPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let line = '';
    const lines: string[] = [];

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str || '';
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (line.trim()) lines.push(line.trim());
        line = str;
      } else {
        line += str;
      }
      if (y !== null) lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    if (lines.length > 0) pageTexts.push(lines.join('\n'));
    onProgress?.(`正在读取 PDF 第 ${p}/${maxTextPages} 页...`, 15 + Math.round((p / maxTextPages) * 45));
  }

  const directText = pageTexts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  if (directText.length >= 15) {
    return { rawText: directText, pageCount, usedOcr: false };
  }

  // 扫描件 PDF：将前 2 页渲染到 Canvas 并走本地中文 OCR
  const ocrPages = Math.min(pageCount, 2);
  const ocrChunks: string[] = [];
  for (let p = 1; p <= ocrPages; p++) {
    onProgress?.(`检测到扫描版 PDF，正在本地 OCR 识别第 ${p}/${ocrPages} 页...`, 20 + (p - 1) * 40);
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) continue;
    const imgFile = new File([blob], `${file.name}_p${p}.png`, { type: 'image/png' });
    const text = await recognizeNoticeImage(imgFile, (pct) => {
      onProgress?.(
        `扫描版 PDF 本地 OCR 第 ${p}/${ocrPages} 页 (${pct}%)...`,
        Math.min(98, 20 + (p - 1) * 40 + Math.round(pct * 0.38))
      );
    });
    if (text) ocrChunks.push(text);
  }

  return {
    rawText: ocrChunks.join('\n\n').trim(),
    pageCount,
    usedOcr: true,
  };
}

import { createWorker } from 'tesseract.js';

/**
 * 纯浏览器端中文+英文截图 OCR（借鉴 ColterPan/Screenshot-OCR-Extractor）
 * 照片全程在本地浏览器识别，不上传任何第三方 OCR 接口。
 */
export async function recognizeNoticeImage(
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  const worker = await createWorker('chi_sim+eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number' && onProgress) {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return (data.text || '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } finally {
    await worker.terminate();
  }
}

import mammoth from 'mammoth';
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
} from 'docx';
import JSZip from 'jszip';
import { FormField, FormSubmission } from '../types/form';
import { ImageNamingRule } from '../types/task';
import { buildWorkbookArrayBuffer, buildRenamedImagePath, sanitizeFileName } from './excelBridge';

/**
 * 兼容旧版 Word 97-2003 (.doc / .wps) 二进制、HTML伪装.doc、RTF 或纯文本提取
 */
function extractLegacyDocText(arrayBuffer: ArrayBuffer): string {
  const bytes = new Uint8Array(arrayBuffer);
  // 1) 检查是否为 HTML/XML 伪装的 .doc（国内教务系统极常见）
  const headAscii = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 512)).trim();
  if (/^(<html|<!doctype|<\?xml|mime-version)/i.test(headAscii)) {
    const fullStr = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const parser = new DOMParser();
    const doc = parser.parseFromString(fullStr, 'text/html');
    doc.querySelectorAll('style,script,meta,title').forEach((el) => el.remove());
    return (doc.body?.innerText || doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  }

  // 2) 检查是否为纯 UTF-8/GBK 文本
  const isOle2 =
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (!isOle2) {
    let txt = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if ((txt.match(/\uFFFD/g) || []).length > 20) {
      try {
        txt = new TextDecoder('gbk', { fatal: false }).decode(bytes);
      } catch {
        // ignore
      }
    }
    return txt.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // 3) OLE2 二进制 .doc：从 UTF-16LE 流中提取连续可读中英文段落，过滤二进制噪音
  const utf16 = new TextDecoder('utf-16le', { fatal: false }).decode(bytes);
  const runs = utf16.match(
    /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffefA-Za-z0-9 \t\r\n，。、；：！？“”‘’（）()《》【】\[\]\-—·.,:;!?/@#%+=]{4,}/g
  ) || [];

  const noiseRe =
    /^(Root Entry|WordDocument|1Table|0Table|SummaryInformation|DocumentSummaryInformation|CompObj|Data|ObjectPool|Microsoft|Normal|Default Paragraph Font|Table Normal|No List|Hyperlink|Heading \d|Calibri|Cambria|Times New Roman|Arial|SimSun|SimHei|FangSong|KaiTi|宋体|黑体|仿宋|楷体|微软雅黑|WPS|Kingsoft)$/i;

  const cleaned: string[] = [];
  for (const r of runs) {
    const s = r.replace(/\r/g, '\n').replace(/[ \t]+/g, ' ').trim();
    if (s.length < 4) continue;
    if (noiseRe.test(s)) continue;
    // 必须包含至少 2 个中文字符或 6 个以上正常英文单词/数字
    const cnCount = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    if (cnCount < 2 && s.length < 18) continue;
    // 剔除明显乱码（生僻/扩展区或重复无意义符号占比高）
    if (/^[A-Za-z0-9_.\-]{1,25}$/.test(s)) continue;
    cleaned.push(s);
  }

  return cleaned.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * 解析老师上传的 Word (.docx / .doc / .wps / .txt) 文档：
 * 1) 完整提取原始正文（一字不改）
 * 2) 自动识别 Word 中的表格项，转换为学生在线填表字段
 */
export async function parseWordDocument(file: File): Promise<{
  rawText: string;
  detectedHeaders: string[];
  fields: FormField[];
}> {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const isZipDocx = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;

  let rawText = '';
  const detectedLabels: string[] = [];
  const seen = new Set<string>();

  const pushLabel = (txt: string) => {
    const clean = txt.replace(/\s+/g, '').replace(/[：:*＊]+$/g, '').trim();
    if (clean.length >= 2 && clean.length <= 16 && !seen.has(clean)) {
      seen.add(clean);
      detectedLabels.push(clean);
    }
  };

  if (isZipDocx) {
    const [rawRes, htmlRes] = await Promise.all([
      mammoth.extractRawText({ arrayBuffer }),
      mammoth.convertToHtml({ arrayBuffer }),
    ]);

    rawText = (rawRes.value || '').trim();
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlRes.value || '', 'text/html');
    const tables = Array.from(doc.querySelectorAll('table'));

    for (const table of tables) {
      const rows = Array.from(table.querySelectorAll('tr'));
      if (rows.length === 0) continue;

      const firstCells = Array.from(rows[0].querySelectorAll('td,th')).map((c) =>
        (c.textContent || '').trim()
      );

      if (rows.length >= 2 && firstCells.length >= 3 && rows.length <= 4) {
        firstCells.forEach(pushLabel);
      } else {
        rows.forEach((tr) => {
          const cells = Array.from(tr.querySelectorAll('td,th')).map((c) =>
            (c.textContent || '').trim()
          );
          cells.forEach((cell, idx) => {
            if (
              cell.length >= 2 &&
              cell.length <= 14 &&
              (idx % 2 === 0 || cells.length === 2)
            ) {
              pushLabel(cell);
            }
          });
        });
      }
    }
  } else {
    // 旧版 .doc / .wps / .txt 兼容解析
    rawText = extractLegacyDocText(arrayBuffer);
  }

  // 如果 Word 中没检测到表格，提供通用个人信息 + 填写项
  const finalLabels =
    detectedLabels.length >= 2
      ? detectedLabels.slice(0, 12)
      : ['姓名', '学号', '学院/班级', '联系电话', '申报/填写内容'];

  const fields: FormField[] = finalLabels.map((label, idx) => {
    let type: FormField['type'] = 'text';
    let helperText = '';
    if (/学号|姓名/.test(label)) {
      type = 'semicolon_list';
      helperText = '多人请按顺序填写，自动用英文分号 ; 隔开';
    } else if (/手机|电话|联系/.test(label)) {
      type = 'phone';
    } else if (/日期|时间/.test(label) && !/年度/.test(label)) {
      type = 'date';
    }
    return {
      id: `doc_f_${idx}_${Date.now()}`,
      label,
      type,
      required: idx < 3,
      placeholder: `请输入${label}`,
      helperText,
    };
  });

  if (/照片|图片|截图|证书|证明材料|扫描件/.test(rawText)) {
    fields.push({
      id: `doc_img_${Date.now()}`,
      label: '相关证明图片/照片',
      type: 'image',
      required: false,
      helperText: '支持拍照或相册上传',
    });
  }

  return {
    rawText,
    detectedHeaders: finalLabels,
    fields,
  };
}

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
};

/**
 * 为单个同学生成一份规范排版的 Word (.docx) 文档
 */
async function buildSingleStudentDocx(
  title: string,
  fields: FormField[],
  sub: FormSubmission,
  index: number
): Promise<Blob> {
  const textFields = fields.filter((f) => f.type !== 'image' && f.type !== 'signature');
  const imgFields = fields.filter((f) => f.type === 'image' || f.type === 'signature');

  const rows: TableRow[] = textFields.map(
    (f) =>
      new TableRow({
        children: [
          new TableCell({
            width: { size: 30, type: WidthType.PERCENTAGE },
            borders: CELL_BORDERS,
            children: [
              new Paragraph({
                children: [new TextRun({ text: f.label, bold: true, size: 22 })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 70, type: WidthType.PERCENTAGE },
            borders: CELL_BORDERS,
            children: [
              new Paragraph({
                children: [new TextRun({ text: sub.values[f.id] || '—', size: 22 })],
              }),
            ],
          }),
        ],
      })
  );

  for (const imf of imgFields) {
    const list = sub.images[imf.id] || [];
    rows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 30, type: WidthType.PERCENTAGE },
            borders: CELL_BORDERS,
            children: [
              new Paragraph({
                children: [new TextRun({ text: imf.label, bold: true, size: 22 })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 70, type: WidthType.PERCENTAGE },
            borders: CELL_BORDERS,
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: list.length > 0 ? `已附带 ${list.length} 张图片（见压缩包图片文件夹）` : '无',
                    size: 22,
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: `${title} — 学生填报表 (#${index + 1})`,
            heading: HeadingLevel.HEADING_2,
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
          }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `提交时间：${sub.submittedAt}`,
                color: '64748B',
                size: 18,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          }),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * 生成一份全班总汇总报告 Word (.docx)
 */
async function buildSummaryReportDocx(
  title: string,
  fields: FormField[],
  submissions: FormSubmission[]
): Promise<Blob> {
  const textFields = fields.filter((f) => f.type !== 'image' && f.type !== 'signature').slice(0, 6);

  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      new TableCell({
        borders: CELL_BORDERS,
        children: [new Paragraph({ children: [new TextRun({ text: '序号', bold: true, size: 20 })] })],
      }),
      ...textFields.map(
        (f) =>
          new TableCell({
            borders: CELL_BORDERS,
            children: [new Paragraph({ children: [new TextRun({ text: f.label, bold: true, size: 20 })] })],
          })
      ),
    ],
  });

  const dataRows = submissions.map(
    (sub, idx) =>
      new TableRow({
        children: [
          new TableCell({
            borders: CELL_BORDERS,
            children: [new Paragraph({ children: [new TextRun({ text: String(idx + 1), size: 20 })] })],
          }),
          ...textFields.map(
            (f) =>
              new TableCell({
                borders: CELL_BORDERS,
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: sub.values[f.id] || '-', size: 20 })],
                  }),
                ],
              })
          ),
        ],
      })
  );

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: `${title} — 全班汇总统计报告`,
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            spacing: { after: 160 },
          }),
          new Paragraph({
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `导出时间：${new Date().toLocaleString('zh-CN', { hour12: false })}   |   已汇总人数：${submissions.length} 人`,
                color: '475569',
                size: 20,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...dataRows],
          }),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * 一键导出 Word 汇总大全包 (.zip)：
 * 包含：全班汇总报告.docx + 总汇总表.xlsx + 每位同学独立个人.docx + 全部规范重命名图片
 */
export async function exportWordAndAllZip(
  fields: FormField[],
  submissions: FormSubmission[],
  noticeTitle: string,
  imageNamingRule: ImageNamingRule = 'seq_id_name'
) {
  const zip = new JSZip();
  const baseName = sanitizeFileName(noticeTitle);

  // 1. 汇总 Excel
  const xlsxAb = buildWorkbookArrayBuffer(fields, submissions, '汇总表');
  zip.file(`${baseName}_总汇总表.xlsx`, xlsxAb);

  // 2. 全班汇总报告 Word
  const summaryDocx = await buildSummaryReportDocx(noticeTitle, fields, submissions);
  zip.file(`${baseName}_汇总统计报告.docx`, summaryDocx);

  // 3. 每位同学独立个人 Word 文档
  const docFolder = zip.folder('按人生成Word填报表');
  const imgFolder = zip.folder('学生提交图片材料');

  const nameField = fields.find((f) => /姓名/.test(f.label));
  const idField = fields.find((f) => /学号/.test(f.label));
  const imageFields = fields.filter((f) => f.type === 'image' || f.type === 'signature');

  for (let idx = 0; idx < submissions.length; idx++) {
    const sub = submissions[idx];
    const seq = String(idx + 1).padStart(2, '0');
    const stuName = sanitizeFileName((nameField && sub.values[nameField.id]) || `同学${idx + 1}`);
    const stuId = sanitizeFileName((idField && sub.values[idField.id]) || '');

    if (docFolder) {
      const singleBlob = await buildSingleStudentDocx(noticeTitle, fields, sub, idx);
      const docName = stuId ? `${seq}_${stuId}_${stuName}.docx` : `${seq}_${stuName}.docx`;
      docFolder.file(docName, singleBlob);
    }

    if (imgFolder) {
      imageFields.forEach((imgF) => {
        const imgs = sub.images[imgF.id] || [];
        imgs.forEach((img, imgIdx) => {
          const match = img.dataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
          if (!match) return;
          const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
          const outName = buildRenamedImagePath({
            rule: imageNamingRule,
            seq,
            stuId,
            stuName,
            fieldLabel: imgF.label,
            imgIdx: imgIdx + 1,
            ext,
          });
          imgFolder.file(outName, match[2], { base64: true });
        });
      });
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}_Word与Excel及图片全套汇总.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

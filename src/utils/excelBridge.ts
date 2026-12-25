import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { NoticeData } from '../types/notice';
import { FormField, FormSubmission } from '../types/form';
import { CollectionMode, ImageNamingRule } from '../types/task';

export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || '未命名';
}

/**
 * 从 Excel (.xlsx/.xls) / CSV / TXT 中一键提取全班同学花名册（自动识别“姓名”列）
 */
export async function parseRosterFile(file: File): Promise<string[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // 如果是带表头的 CSV，优先提取“姓名”列
    if (lines.length >= 2 && lines[0].includes(',')) {
      const cols = lines[0].split(',').map((s) => s.trim());
      const nameIdx = cols.findIndex((c) => /姓名|名字|学生/.test(c));
      if (nameIdx !== -1) {
        return Array.from(
          new Set(
            lines
              .slice(1)
              .map((l) => (l.split(',')[nameIdx] || '').trim())
              .filter((v) => v.length >= 2 && v.length <= 16)
          )
        );
      }
    }
    return Array.from(
      new Set(
        text
          .split(/[\r\n,，、\s;；\t]+/)
          .map((s) => s.trim())
          .filter((v) => v.length >= 2 && v.length <= 16 && !/^姓名$|^学号$|^序号$/.test(v))
      )
    );
  }

  // Excel (.xlsx / .xls)
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return [];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

  // 寻找“姓名”列与可选的“学号”列（支持“姓名 学号后4位”防冒名核验！）
  let headerRow = -1;
  let nameCol = -1;
  let idCol = -1;
  for (let r = 0; r < Math.min(rows.length, 5); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] ?? '').trim();
      if (nameCol === -1 && /^姓名$|学生姓名|名字/.test(cell)) {
        headerRow = r;
        nameCol = c;
      } else if (idCol === -1 && /学号/.test(cell)) {
        idCol = c;
      }
    }
    if (nameCol !== -1) break;
  }

  if (nameCol !== -1) {
    return Array.from(
      new Set(
        rows
          .slice(headerRow + 1)
          .map((r) => {
            const name = String((r || [])[nameCol] ?? '').trim();
            if (name.length < 2 || name.length > 16 || /^姓名$|^合计$|^总计$/.test(name)) return '';
            const sid = idCol !== -1 ? String((r || [])[idCol] ?? '').trim() : '';
            return sid ? `${name} ${sid.slice(-4)}` : name;
          })
          .filter(Boolean)
      )
    );
  }

  // 没找到明确“姓名”表头时，自动取第一列包含中文人名样式的列
  const maxCols = Math.max(...rows.slice(0, 10).map((r) => (r || []).length), 0);
  for (let c = 0; c < maxCols; c++) {
    const vals = rows
      .map((r) => String((r || [])[c] ?? '').trim())
      .filter((v) => /^[\u4e00-\u9fa5·]{2,5}$/.test(v) && !/^姓名$|^班级$|^学院$|^性别$|^专业$|^年级$/.test(v));
    if (vals.length >= 2) {
      return Array.from(new Set(vals));
    }
  }
  return [];
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function buildRenamedImagePath(params: {
  rule: ImageNamingRule;
  seq: string;
  stuId: string;
  stuName: string;
  fieldLabel: string;
  imgIdx: number;
  ext: string;
}): string {
  const { rule, seq, stuId, stuName, fieldLabel, imgIdx, ext } = params;
  const cleanField = sanitizeFileName(fieldLabel).slice(0, 14);
  if (rule === 'name_only') {
    return `${stuName}_${cleanField}_${imgIdx}.${ext}`;
  }
  if (rule === 'id_name') {
    return stuId ? `${stuId}_${stuName}_${imgIdx}.${ext}` : `${stuName}_${imgIdx}.${ext}`;
  }
  return stuId
    ? `${seq}_${stuId}_${stuName}_${cleanField}_${imgIdx}.${ext}`
    : `${seq}_${stuName}_${cleanField}_${imgIdx}.${ext}`;
}

function parseCellRef(ref: string): { col: number; row: number } | null {
  const m = ref.replace(/\$/g, '').match(/^([A-Z]+)(\d+)$/i);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1].toUpperCase()) {
    col = col * 26 + (ch.charCodeAt(0) - 64);
  }
  return { col: col - 1, row: Number(m[2]) - 1 };
}

/**
 * 解析公式引用（如 _2026最新常量!$A$1:$A$7 或 "选项1,选项2"）提取下拉选项列表
 */
function resolveListFormula(wb: XLSX.WorkBook, currentSheetName: string, rawFormula: string): string[] {
  const f = rawFormula.trim().replace(/^=/, '');
  // 1) 直接字面量列表："一等奖,二等奖,三等奖"
  if ((f.startsWith('"') && f.endsWith('"')) || (!f.includes(':') && (f.includes(',') || f.includes('，')))) {
    return f
      .replace(/^"|"$/g, '')
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  // 2) 单元格区域引用：SheetName!$A$1:$A$7 或 $A$1:$A$7
  let sheetName = currentSheetName;
  let rangeStr = f;
  if (f.includes('!')) {
    const idx = f.lastIndexOf('!');
    sheetName = f.slice(0, idx).replace(/^'|'$/g, '');
    rangeStr = f.slice(idx + 1);
  }
  const targetSheet = wb.Sheets[sheetName];
  if (!targetSheet) return [];
  const [startStr, endStr] = rangeStr.split(':');
  const start = parseCellRef(startStr || '');
  const end = parseCellRef(endStr || startStr || '');
  if (!start || !end) return [];

  const rows = XLSX.utils.sheet_to_json<unknown[]>(targetSheet, { header: 1, defval: '' });
  const out: string[] = [];
  for (let r = Math.min(start.row, end.row); r <= Math.max(start.row, end.row); r++) {
    for (let c = Math.min(start.col, end.col); c <= Math.max(start.col, end.col); c++) {
      const v = String((rows[r] || [])[c] ?? '').trim();
      if (v && !out.includes(v)) out.push(v);
    }
  }
  return out;
}

/**
 * 读取老师上传的 .xls / .xlsx 原表，自动识别表头 + Excel 下拉菜单选项（支持 .xlsx 数据验证、.xls 批注与隐藏常量表）
 */
export async function parseExcelTemplate(
  file: File,
  fallbackCategories: string[] = [],
  rawNoticeText = ''
): Promise<{
  sheetName: string;
  headers: string[];
  fields: FormField[];
  sampleRow: string[];
  templateXlsxBase64: string;
  templateHeaderRowIndex: number;
  detectedDropdownCount: number;
}> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0] || 'Sheet1';
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const nonEmpty = (rows[i] || []).filter((c) => String(c ?? '').trim() !== '').length;
    if (nonEmpty >= 2) {
      headerRowIdx = i;
      break;
    }
  }

  const rawHeaders = (rows[headerRowIdx] || []).map((h, idx) => {
    const s = String(h ?? '').trim();
    return s || `列${idx + 1}`;
  });
  const headers = rawHeaders.filter((h) => h.length > 0);
  const nextRow = (rows[headerRowIdx + 1] || []).map((c) => String(c ?? '').trim());

  // 收集每列识别到的下拉选项（0-based 列索引 -> 选项数组）
  const colOptions = new Map<number, string[]>();
  const colComments = new Map<number, string>();

  // 第 1 层：如果是 .xlsx，用 ExcelJS 直接读取原生数据验证（Data Validation）下拉列表
  const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
  if (isXlsx) {
    try {
      const ejWb = new ExcelJS.Workbook();
      await ejWb.xlsx.load(buf);
      const ejWs = ejWb.worksheets[0];
      if (ejWs) {
        const dataRowNum = headerRowIdx + 2; // 表头下一行（1-based）
        for (let c = 0; c < headers.length; c++) {
          const cell = ejWs.getRow(dataRowNum).getCell(c + 1);
          const dv = cell.dataValidation;
          if (dv && dv.type === 'list' && dv.formulae?.[0]) {
            const opts = resolveListFormula(wb, sheetName, String(dv.formulae[0]));
            if (opts.length >= 2) colOptions.set(c, opts);
          }
        }
      }
    } catch {
      // ignore and fall through to Layers 2-4
    }
  }

  // 第 2 层（高优先级）：扫描隐藏常量表（如 .xls/.xlsx 里的 `_2026最新常量`），这是 Excel 下拉菜单最权威的数据源
  const sheetMeta = wb.Workbook?.Sheets || [];
  const constSheetNames = wb.SheetNames.filter((name, idx) => {
    const isHidden = Boolean(sheetMeta[idx]?.Hidden);
    const looksLikeConst = /常量|选项|字典|下拉|枚举|list|const/i.test(name);
    return (isHidden || looksLikeConst) && name !== sheetName;
  });

  for (const cName of constSheetNames) {
    const cWs = wb.Sheets[cName];
    if (!cWs) continue;
    const cRows = XLSX.utils.sheet_to_json<unknown[]>(cWs, { header: 1, defval: '' });
    if (cRows.length < 2) continue;

    const isNamedConst = /常量|选项|字典|下拉|枚举|const/i.test(cName);
    const totalConstCols = Math.max(...cRows.slice(0, 10).map((r) => (r || []).length), 0);

    // 提取常量表每一列的去重值
    const constColList: string[][] = [];
    for (let cc = 0; cc < totalConstCols; cc++) {
      const vals = Array.from(
        new Set(
          cRows
            .map((r) => String((r || [])[cc] ?? '').trim())
            .filter((v) => v.length > 0 && v.length <= 30)
        )
      );
      constColList.push(vals);
    }

    // 优先按列号对齐 + 语义特征匹配到主表表头
    headers.forEach((h, c) => {
      if (colOptions.has(c)) return;

      // 2a. 先看同列位置
      const sameCol = constColList[c] || [];
      const sameColValid = sameCol.length >= 2 && sameCol.length <= 40;
      const sameLooksLevel = sameCol.some((v) => /一等奖|二等奖|三等奖|特等奖/.test(v));
      const sameLooksType = sameCol.some((v) => /组织奖|创作奖|表演|作品|案例|工作坊/.test(v));

      if (
        sameColValid &&
        ((sameLooksLevel && /等级/.test(h)) ||
          (sameLooksType && /类型|类别/.test(h)) ||
          (isNamedConst && /类型|类别|等级|级别|状态|性质/.test(h)))
      ) {
        colOptions.set(
          c,
          sameLooksLevel && !sameCol.includes('无') ? [...sameCol, '无'] : sameCol
        );
        return;
      }

      // 2b. 若列号未对齐，在常量表所有列中按语义查找匹配列（如“获奖等级”匹配含一等奖/二等奖的列）
      if (/等级/.test(h)) {
        const levelCol = constColList.find(
          (vals) => vals.length >= 2 && vals.length <= 20 && vals.some((v) => /一等奖|二等奖|三等奖|特等奖/.test(v))
        );
        if (levelCol) {
          colOptions.set(c, levelCol.includes('无') ? levelCol : [...levelCol, '无']);
        }
      } else if (/获奖类型|展演类型/.test(h)) {
        const typeCol = constColList.find(
          (vals) => vals.length >= 2 && vals.length <= 30 && vals.some((v) => /组织奖|创作奖|表演|作品|案例|工作坊/.test(v))
        );
        if (typeCol) colOptions.set(c, typeCol);
      }
    });
  }

  // 第 3 层：读取工作簿中表头单元格的批注（兼容 .xls 与 .xlsx，严格过滤说明性长句）
  for (const sName of wb.SheetNames) {
    const ws = wb.Sheets[sName];
    if (!ws) continue;
    for (let c = 0; c < headers.length; c++) {
      const colLetter = XLSX.utils.encode_col(c);
      const cell = ws[`${colLetter}${headerRowIdx + 1}`];
      const commentList = cell?.c as { t?: string }[] | undefined;
      if (commentList && commentList.length > 0) {
        const commentText = commentList.map((x) => x.t || '').join('\n').trim();
        if (commentText && !colComments.has(c)) colComments.set(c, commentText);

        // 仅当该列尚未识别出下拉项，且批注不是说明性语句（如“如不区分等级，可为空”）时才提取
        if (
          !colOptions.has(c) &&
          !/如不区分|可为空|可填|不要|必须|参照|格式/.test(commentText)
        ) {
          const afterColon = commentText.includes('：')
            ? commentText.split('：').slice(1).join('：')
            : commentText.includes(':')
            ? commentText.split(':').slice(1).join(':')
            : commentText;
          const cleaned = afterColon.replace(/[。.;；\r\n]+$/g, '').trim();
          const parts = cleaned
            .split(/[、,，/]+/)
            .map((s) => s.trim())
            .filter((s) => s.length >= 1 && s.length <= 24);
          if (parts.length >= 2) {
            colOptions.set(c, parts);
          }
        }
      }
    }
  }

  // 第 4 层：通知正文限定类别 + 常见“获奖等级”兜底
  headers.forEach((h, c) => {
    if (!colOptions.has(c) && fallbackCategories.length >= 2 && /获奖类型|竞赛类型|申报类型|类别|类型/.test(h)) {
      colOptions.set(c, fallbackCategories);
    }
    if (!colOptions.has(c) && /获奖等级/.test(h)) {
      colOptions.set(c, ['特等奖', '一等奖', '二等奖', '三等奖', '其他', '无']);
    }
  });

  // 同时从“填报示例”表取示例行用于 placeholder
  let demoRow = nextRow;
  const demoSheetName = wb.SheetNames.find((n) => /示例|样例|范例/.test(n));
  if (demoSheetName && demoRow.every((x) => !x)) {
    const dRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[demoSheetName], {
      header: 1,
      defval: '',
    });
    if (dRows[1]) {
      demoRow = (dRows[1] || []).map((c) => String(c ?? '').trim());
    }
  }

  const needsSemicolon = /英文分号|分号|;|多个研究生|多人/.test(rawNoticeText);

  const fields: FormField[] = headers
    .map((header, idx) => ({ header, idx }))
    // “序号”列通常由汇总表自动生成，默认不让同学手填（仍可在第2步手动加回）
    .filter(({ header }) => !/^序号$|^编号$/.test(header))
    .map(({ header, idx }) => {
      const opts = colOptions.get(idx);
      let type: FormField['type'] = opts && opts.length >= 2 ? 'select' : 'text';
      let helperText = colComments.get(idx) || '';

      if (type !== 'select') {
        if (/学号|姓名/.test(header) && needsSemicolon) {
          type = 'semicolon_list';
          helperText = helperText || '多人请按证书顺序填写，自动用英文分号 ; 隔开';
        } else if (/手机|电话|联系方式/.test(header)) {
          type = 'phone';
          helperText = helperText || '填写 11 位手机号或常用联系方式';
        } else if (/日期|时间/.test(header) && !/年度/.test(header)) {
          type = 'date';
        }
      } else {
        helperText = helperText || `已自动识别 Excel 预设的 ${opts!.length} 个下拉选项`;
      }

      return {
        id: `col_${idx}_${Date.now()}`,
        label: header,
        type,
        required: !/可为空|可选|备注/.test(helperText) && !/备注/.test(header),
        options: opts,
        placeholder: demoRow[idx] ? `示例：${demoRow[idx]}` : `请输入${header}`,
        defaultValue: /年度/.test(header) ? '2026' : '',
        helperText,
      };
    });

  // 仅当通知正文明确提到需要上传照片/图片/证书时才自动附加图片项，避免无关字段干扰
  if (/照片|图片|截图|证书|证明材料|扫描件/.test(rawNoticeText)) {
    fields.push({
      id: `img_proof_${Date.now()}`,
      label: '证明材料/照片上传',
      type: 'image',
      required: false,
      helperText: '支持拍照或相册选图，导出时自动按姓名重命名',
    });
  }

  const templateXlsxBase64 = isXlsx ? arrayBufferToBase64(buf) : '';

  return {
    sheetName,
    headers,
    fields,
    sampleRow: demoRow,
    templateXlsxBase64,
    templateHeaderRowIndex: headerRowIdx + 1,
    detectedDropdownCount: colOptions.size,
  };
}

export function buildFieldsForMode(mode: CollectionMode, notice: NoticeData): FormField[] {
  if (mode === 'images') {
    return [
      {
        id: 'img_stu_name',
        label: '姓名',
        type: 'text',
        required: true,
        placeholder: '用于自动给你的图片重命名',
      },
      {
        id: 'img_stu_id',
        label: '学号',
        type: 'text',
        required: true,
        placeholder: '请输入学号',
      },
      {
        id: 'img_stu_class',
        label: '学院/班级',
        type: 'text',
        required: false,
        placeholder: '例如：研2025级1班',
      },
      {
        id: 'img_main_upload',
        label: '请上传要求的图片/照片',
        type: 'image',
        required: true,
        helperText: '支持手机直接拍照或相册多选，提交后系统会自动按「学号_姓名」规范命名整理',
      },
      {
        id: 'img_note',
        label: '图片说明/备注（可选）',
        type: 'text',
        required: false,
        placeholder: '如有需要补充的说明可写在这里',
      },
    ];
  }

  if (mode === 'ack_only') {
    return [
      {
        id: 'ack_name',
        label: '姓名',
        type: 'text',
        required: true,
        placeholder: '请输入你的真实姓名',
      },
      {
        id: 'ack_id',
        label: '学号',
        type: 'text',
        required: true,
        placeholder: '请输入你的学号',
      },
      {
        id: 'ack_sign',
        label: '手写签名确认',
        type: 'signature',
        required: true,
        helperText: '手写签名确认已阅读并知晓本通知全部内容',
      },
    ];
  }

  return buildDefaultFieldsForNotice(notice);
}

export function buildDefaultFieldsForNotice(notice: NoticeData): FormField[] {
  if (notice.id === 'art-exhibition-2026' || /艺术展演/.test(notice.title)) {
    return [
      {
        id: 'f_competition',
        label: '竞赛/展演类型',
        type: 'text',
        required: true,
        defaultValue: '教育部主办的全国大学生艺术展演活动',
        placeholder: '教育部主办的全国大学生艺术展演活动',
      },
      {
        id: 'f_category',
        label: '获奖类型',
        type: 'select',
        required: true,
        options:
          notice.allowedCategories.length > 0
            ? notice.allowedCategories
            : [
                '高校优秀组织奖',
                '艺术表演类集体节目',
                '艺术表演类个人专项奖',
                '优秀创作奖',
                '学生艺术实践工作坊',
                '艺术作品类',
                '高校美育改革创新优秀案例',
              ],
        helperText: '仅限通知规定的七大类',
      },
      {
        id: 'f_level',
        label: '获奖等级',
        type: 'select',
        required: true,
        options: ['一等奖', '二等奖', '三等奖', '无'],
        helperText: '不区分等级请直接选“无”',
      },
      {
        id: 'f_work',
        label: '节目/案例名称',
        type: 'text',
        required: true,
        placeholder: '例如：我的自白书',
      },
      {
        id: 'f_student_id',
        label: '学号',
        type: 'semicolon_list',
        required: true,
        placeholder: '多个学号随便用空格或顿号隔开，自动转英文分号 ;',
        helperText: '按证书顺序填写，自动格式化为 XXX;XXX',
      },
      {
        id: 'f_student_name',
        label: '姓名',
        type: 'semicolon_list',
        required: true,
        placeholder: '例如：张三、李四（自动转为 张三;李四）',
        helperText: '按证书顺序填写，自动格式化为 张三;李四',
      },
      {
        id: 'f_advisor',
        label: '指导教师',
        type: 'text',
        required: false,
        placeholder: '填写指导教师姓名',
      },
      {
        id: 'f_year',
        label: '公布年度',
        type: 'text',
        required: true,
        defaultValue: '2026',
        placeholder: '2026',
      },
      {
        id: 'f_phone',
        label: '联系电话（个人信息）',
        type: 'phone',
        required: false,
        placeholder: '方便老师核对时联系你',
      },
      {
        id: 'f_cert_img',
        label: '获奖证书照片（收集图片）',
        type: 'image',
        required: false,
        helperText: '上传证书扫描件或清晰拍照，汇总时自动按学号姓名重命名打包',
      },
    ];
  }

  const fields: FormField[] = [
    {
      id: 'g_name',
      label: '姓名',
      type: 'semicolon_list',
      required: true,
      placeholder: '请输入姓名（多人自动转英文分号 ;）',
    },
    {
      id: 'g_sid',
      label: '学号',
      type: 'semicolon_list',
      required: true,
      placeholder: '请输入学号',
    },
    {
      id: 'g_college',
      label: '学院/班级',
      type: 'text',
      required: true,
      placeholder: '例如：研2025级1班',
    },
    {
      id: 'g_phone',
      label: '手机号',
      type: 'phone',
      required: false,
      placeholder: '11位手机号',
    },
  ];

  if (notice.allowedCategories.length > 0) {
    fields.push({
      id: 'g_cat',
      label: '申报类别',
      type: 'select',
      required: true,
      options: notice.allowedCategories,
    });
  }

  fields.push(
    {
      id: 'g_detail',
      label: '填报内容/备注',
      type: 'text',
      required: false,
      placeholder: '填写项目名称或补充说明',
    },
    {
      id: 'g_img',
      label: '相关证明图片/照片',
      type: 'image',
      required: false,
      helperText: '支持上传多张图片，导出时自动按命名规则归档',
    }
  );

  return fields;
}

function isMediaField(f: FormField): boolean {
  return f.type === 'image' || f.type === 'signature' || f.type === 'file';
}

export function buildWorkbookArrayBuffer(
  fields: FormField[],
  submissions: FormSubmission[],
  sheetName = '汇总表'
): ArrayBuffer {
  const textFields = fields.filter((f) => !isMediaField(f));
  const mediaFields = fields.filter(isMediaField);

  const headers = [
    '序号',
    ...textFields.map((f) => f.label),
    ...mediaFields.map((f) => (f.type === 'signature' ? `${f.label}(电子签名)` : `${f.label}(已传图片)`)),
    '提交时间',
  ];

  const dataRows = submissions.map((sub, idx) => {
    const row: (string | number)[] = [idx + 1];
    for (const f of textFields) {
      row.push(sub.values[f.id] ?? '');
    }
    for (const mf of mediaFields) {
      const list = sub.images[mf.id] || [];
      if (mf.type === 'signature') {
        row.push(list.length > 0 ? '已手写签名' : '未签');
      } else {
        row.push(list.length > 0 ? list.map((x) => x.name).join('; ') : '无');
      }
    }
    row.push(sub.submittedAt);
    return row;
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(12, Math.min(34, h.length * 2 + 4)) }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

/**
 * 借鉴 exceljs/exceljs：若老师上传了 .xlsx 原表，直接把数据无损写入原表（保留大标题、合并单元格与样式）
 */
export async function buildSmartWorkbookArrayBuffer(
  fields: FormField[],
  submissions: FormSubmission[],
  sheetName = '汇总表',
  templateXlsxBase64?: string,
  templateHeaderRowIndex = 1
): Promise<ArrayBuffer> {
  if (templateXlsxBase64) {
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(base64ToArrayBuffer(templateXlsxBase64));
      const ws = wb.worksheets[0];
      if (ws) {
        const headerRow = ws.getRow(templateHeaderRowIndex);
        const colByLabel = new Map<string, number>();
        headerRow.eachCell((cell, colNumber) => {
          const text = String(cell.value ?? '').trim();
          if (text) colByLabel.set(text, colNumber);
        });

        // 从表头下一行开始清空原有空白/示例行并写入真实提交数据，保留样式
        const startRow = templateHeaderRowIndex + 1;
        const styleSourceRow = ws.getRow(startRow);

        submissions.forEach((sub, idx) => {
          const targetRow = ws.getRow(startRow + idx);
          fields.forEach((f) => {
            const colIdx = colByLabel.get(f.label);
            if (!colIdx) return;
            const cell = targetRow.getCell(colIdx);
            if (isMediaField(f)) {
              const count = (sub.images[f.id] || []).length;
              cell.value = count > 0 ? (f.type === 'signature' ? '已手写签名' : `已传${count}张图`) : '无';
            } else {
              cell.value = sub.values[f.id] ?? '';
            }
            const tplCell = styleSourceRow.getCell(colIdx);
            if (tplCell?.style) {
              cell.style = { ...tplCell.style };
            }
          });
          targetRow.commit();
        });

        return await wb.xlsx.writeBuffer();
      }
    } catch (err) {
      console.warn('ExcelJS 模板保留写入回退到标准导出:', err);
    }
  }

  return buildWorkbookArrayBuffer(fields, submissions, sheetName);
}

export async function exportSummaryExcel(
  fields: FormField[],
  submissions: FormSubmission[],
  fileBaseName: string,
  sheetName = '汇总表',
  templateXlsxBase64?: string,
  templateHeaderRowIndex?: number
) {
  const ab = await buildSmartWorkbookArrayBuffer(
    fields,
    submissions,
    sheetName,
    templateXlsxBase64,
    templateHeaderRowIndex
  );
  const blob = new Blob([ab], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFileName(fileBaseName)}_汇总表.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportSummaryZipWithImages(
  fields: FormField[],
  submissions: FormSubmission[],
  fileBaseName: string,
  sheetName = '汇总表',
  imageNamingRule: ImageNamingRule = 'seq_id_name',
  templateXlsxBase64?: string,
  templateHeaderRowIndex?: number
) {
  const zip = new JSZip();
  const ab = await buildSmartWorkbookArrayBuffer(
    fields,
    submissions,
    sheetName,
    templateXlsxBase64,
    templateHeaderRowIndex
  );
  zip.file(`${sanitizeFileName(fileBaseName)}_汇总表.xlsx`, ab);

  const imgFolder = zip.folder('学生提交图片与签名材料');
  const nameField = fields.find((f) => /姓名/.test(f.label));
  const idField = fields.find((f) => /学号/.test(f.label));
  const mediaFields = fields.filter(isMediaField);

  submissions.forEach((sub, idx) => {
    const stuName = sanitizeFileName(
      (nameField && sub.values[nameField.id]) || `同学${idx + 1}`
    );
    const stuId = sanitizeFileName((idField && sub.values[idField.id]) || '');
    const seq = String(idx + 1).padStart(2, '0');

    mediaFields.forEach((mf) => {
      const imgs = sub.images[mf.id] || [];
      imgs.forEach((img, imgIdx) => {
        const match = img.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (!match || !imgFolder) return;
        const mime = match[1];
        const nameExt = img.name.includes('.') ? img.name.split('.').pop()?.toLowerCase() : '';
        const ext =
          nameExt && /^[a-z0-9]{2,5}$/.test(nameExt)
            ? nameExt
            : mime.includes('jpeg')
            ? 'jpg'
            : mime.includes('png')
            ? 'png'
            : mime.includes('pdf')
            ? 'pdf'
            : 'bin';
        const outName = buildRenamedImagePath({
          rule: imageNamingRule,
          seq,
          stuId,
          stuName,
          fieldLabel: mf.label,
          imgIdx: imgIdx + 1,
          ext,
        });
        imgFolder.file(outName, match[2], { base64: true });
      });
    });
  });

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFileName(fileBaseName)}_汇总表与图片打包.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

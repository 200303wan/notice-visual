import { NoticeData, EligibilityCondition, ActionStep, FormatPitfall, UrgencyLevel } from '../types/notice';
import { FormField } from '../types/form';

/**
 * 智能从通知正文中自动提取“本次主要需要采集哪些内容/字段”（免 API Key）
 */
export function extractFieldsFromNoticeText(
  rawText: string,
  allowedCategories: string[] = []
): FormField[] {
  const text = rawText.trim();
  if (!text) return [];

  const fields: FormField[] = [];
  const seen = new Set<string>();
  const addField = (f: Omit<FormField, 'id'>) => {
    const key = f.label.replace(/\s+/g, '');
    if (seen.has(key)) return;
    seen.add(key);
    fields.push({ ...f, id: `auto_${fields.length}_${Date.now()}` });
  };

  const findEvidence = (re: RegExp): string | undefined => {
    const m = text.match(re);
    if (!m || m.index === undefined) return undefined;
    const start = Math.max(0, text.lastIndexOf('\n', m.index) + 1);
    const endIdx = text.indexOf('\n', m.index + m[0].length);
    const line = text.slice(start, endIdx === -1 ? text.length : endIdx).trim();
    return line.length > 48 ? line.slice(0, 48) + '…' : line;
  };

  const needsSemicolon = /英文分号|分号|;|多个研究生|多人/.test(text);

  // 1) 优先提取“请填写/需收集/采集以下内容/统计内容：A、B、C”显式列举的字段
  const listPatterns = [
    /(?:请填写|需要填写|需填写|填写以下|收集以下|采集以下|统计以下|上报以下|需提交|收集内容|采集内容|填报内容)[^：:\n]{0,8}[：:]\s*([^\n。！!]+)/g,
  ];
  for (const reg of listPatterns) {
    let m: RegExpExecArray | null;
    while ((m = reg.exec(text)) !== null) {
      const evidence = m[0].length > 48 ? m[0].slice(0, 48) + '…' : m[0];
      const items = m[1]
        .split(/[、,，/；;和与及]+/)
        .map((s) => s.replace(/^[（(]?\d+[）).、]?/, '').replace(/等.*$/, '').trim())
        .filter((s) => s.length >= 2 && s.length <= 14 && !/以下|要求|时间|注意|不要|务必/.test(s));
      for (const item of items) {
        if (/照片|图片|截图|扫描件|证明材料|知情书|证书/.test(item)) {
          addField({
            label: item,
            type: 'image',
            required: true,
            source: 'explicit',
            sourceEvidence: evidence,
            helperText: '支持手机拍照或相册上传，自动按姓名重命名打包',
          });
        } else if (/签名|签字/.test(item)) {
          addField({
            label: item,
            type: 'signature',
            required: true,
            source: 'explicit',
            sourceEvidence: evidence,
            helperText: '请用手指或鼠标手写签名',
          });
        } else if (/电话|手机|联系/.test(item)) {
          addField({ label: item, type: 'phone', required: true, source: 'explicit', sourceEvidence: evidence, placeholder: '请输入11位手机号' });
        } else if (/日期|时间/.test(item) && !/年度/.test(item)) {
          addField({ label: item, type: 'date', required: true, source: 'explicit', sourceEvidence: evidence });
        } else if (/学号|姓名/.test(item) && needsSemicolon) {
          addField({
            label: item,
            type: 'semicolon_list',
            required: true,
            source: 'explicit',
            sourceEvidence: evidence,
            placeholder: '多人按顺序用英文分号 ; 隔开',
          });
        } else {
          addField({ label: item, type: 'text', required: true, source: 'explicit', sourceEvidence: evidence, placeholder: `请输入${item}` });
        }
      }
    }
  }

  // 2) 语义词典精准识别常见校园通知采集要素（个人信息、寒暑假去向、获奖统计、图片与签名）
  const rules: { re: RegExp; field: Omit<FormField, 'id'> }[] = [
    {
      re: /姓名|名字|填报人/,
      field: {
        label: '姓名',
        type: needsSemicolon ? 'semicolon_list' : 'text',
        required: true,
        placeholder: needsSemicolon ? '多人按顺序用英文分号 ; 隔开' : '请输入真实姓名',
      },
    },
    {
      re: /学号/,
      field: {
        label: '学号',
        type: needsSemicolon ? 'semicolon_list' : 'text',
        required: true,
        placeholder: needsSemicolon ? '多人按顺序用英文分号 ; 隔开' : '请输入学号',
      },
    },
    { re: /学院|院系/, field: { label: '学院', type: 'text', required: true, placeholder: '请输入所属学院' } },
    { re: /专业/, field: { label: '专业', type: 'text', required: true, placeholder: '请输入专业名称' } },
    { re: /年级/, field: { label: '年级', type: 'text', required: true, placeholder: '例如：2026级' } },
    { re: /班级/, field: { label: '班级', type: 'text', required: true, placeholder: '例如：26级四班' } },
    { re: /学历|本硕博/, field: { label: '学历', type: 'select', required: true, options: ['本科生', '硕士研究生', '博士研究生'] } },
    { re: /宿舍|寝室/, field: { label: '宿舍号', type: 'text', required: true, placeholder: '例如：3号楼502' } },
    { re: /手机|电话|联系方式/, field: { label: '联系电话', type: 'phone', required: true, placeholder: '请输入11位手机号' } },
    { re: /微信号|微信/, field: { label: '微信号', type: 'text', required: false, placeholder: '请输入微信号' } },
    { re: /邮箱|Email/i, field: { label: '电子邮箱', type: 'text', required: true, placeholder: '请输入常用邮箱' } },
    { re: /身份证/, field: { label: '身份证号', type: 'text', required: true, placeholder: '请输入18位身份证号' } },
    { re: /银行卡/, field: { label: '银行卡号', type: 'text', required: true, placeholder: '请输入本人银行卡号' } },
    // 寒暑假/去向类
    { re: /去向|目的地|回家|留校|行程/, field: { label: '假期去向/目的地', type: 'text', required: true, placeholder: '如：回家（XX省XX市）或留校' } },
    { re: /离校时间|离校日期|出发时间/, field: { label: '离校日期', type: 'date', required: true } },
    { re: /返校时间|返校日期|回来时间/, field: { label: '预计返校日期', type: 'date', required: true } },
    { re: /交通方式|车次|航班/, field: { label: '交通方式/车次', type: 'text', required: false, placeholder: '如：高铁 G1234' } },
    { re: /紧急联系人|家长电话|家长联系/, field: { label: '紧急联系人及电话', type: 'phone', required: true, placeholder: '姓名 + 手机号' } },
    // 竞赛/获奖/科研类
    {
      re: /获奖类型|奖项类型/,
      field: {
        label: '获奖类型',
        type: allowedCategories.length >= 2 ? 'select' : 'text',
        required: true,
        options: allowedCategories.length >= 2 ? allowedCategories : undefined,
        placeholder: '请选择或填写获奖类型',
      },
    },
    {
      re: /获奖等级|奖项等级/,
      field: {
        label: '获奖等级',
        type: /一等奖.*二等奖/.test(text) ? 'select' : 'text',
        required: true,
        options: /一等奖.*二等奖/.test(text)
          ? ['特等奖', '一等奖', '二等奖', '三等奖', '无']
          : undefined,
        placeholder: /可填[“"「]?无/.test(text) ? '如不区分等级，请填“无”' : '请输入获奖等级',
        helperText: /可填[“"「]?无/.test(text) ? '原文要求：如不区分等级可填“无”' : undefined,
      },
    },
    { re: /节目|案例名称|作品名称|项目名称/, field: { label: '节目/作品/项目名称', type: 'text', required: true, placeholder: '请输入完整名称' } },
    { re: /指导教师|指导老师|导师/, field: { label: '指导教师', type: 'text', required: false, placeholder: '请输入指导教师姓名' } },
    { re: /公布年度|获奖年度/, field: { label: '公布年度', type: 'text', required: true, defaultValue: '2026', placeholder: '2026' } },
    // 图片与签名类（仅在原文明确要求上传/提交照片、截图、证明材料时触发，避免因「证书顺序」等词语误判）
    {
      re: /(?:上传|提交|附|发|收集|交)[^\n。]{0,10}(?:照片|图片|截图|证件照|证书照片|证书扫描件|证明材料|扫描件|知情同意书)|(?:照片|截图|证件照|扫描件|知情同意书)[^\n。]{0,8}(?:上传|提交|发送|打包)/,
      field: {
        label: /证书/.test(text) ? '获奖证书照片' : /截图/.test(text) ? '相关截图上传' : /证件照/.test(text) ? '个人证件照' : '证明图片/照片上传',
        type: 'image',
        required: /必须|务必|附|上传|提交/.test(text),
        helperText: '支持手机直接拍照或相册多选，汇总时自动按姓名重命名',
      },
    },
    {
      re: /(?:手写|本人|请)[^\n。]{0,6}(?:签字|签名)|(?:承诺书|知情同意书)[^\n。]{0,8}(?:签字|签名)/,
      field: {
        label: '本人手写签名',
        type: 'signature',
        required: /必须签|手写签|签字确认/.test(text),
        helperText: '手机触屏或鼠标手写签名确认',
      },
    },
  ];

  for (const r of rules) {
    if (r.re.test(text)) {
      addField({
        ...r.field,
        source: 'explicit',
        sourceEvidence: findEvidence(r.re),
      });
    }
  }

  // 如果正文很短未命中任何字段，给出基础建议项（清晰标注为「推测项」）
  if (fields.length === 0) {
    addField({ label: '姓名', type: 'text', required: true, source: 'inferred', sourceEvidence: '系统建议补全，便于识别提交人', placeholder: '请输入姓名' });
    addField({ label: '学号', type: 'text', required: true, source: 'inferred', sourceEvidence: '系统建议补全，便于汇总对齐', placeholder: '请输入学号' });
    addField({ label: '填报内容', type: 'textarea', required: true, source: 'inferred', sourceEvidence: '系统建议补全', placeholder: '请按通知要求填写' });
  } else {
    // 确保包含姓名或学号，方便老师汇总识别是谁提交的
    if (!fields.some((f) => /姓名|名字/.test(f.label))) {
      fields.unshift({
        id: `auto_name_${Date.now()}`,
        label: '姓名',
        type: 'text',
        required: true,
        source: 'inferred',
        sourceEvidence: '原文未提及，系统建议保留以便汇总识别',
        placeholder: '请输入真实姓名',
      });
    }
  }

  return fields;
}

/**
 * 将中文自然语言截止时间规范化为完整「YYYY年MM月DD日 HH:mm」与 datetime-local 格式，并判断是否已过期
 */
export function parseDeadlineToIso(
  deadlineText: string
): { normalizedText: string; deadlineAt: string; isExpired: boolean } {
  const s = (deadlineText || '').trim();
  if (!s) return { normalizedText: '', deadlineAt: '', isExpired: false };

  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth() + 1;
  let day = now.getDate();
  let hour = 23;
  let minute = 59;
  let matchedDate = false;

  const fullDate = s.match(/(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})/);
  const mdDate = s.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (fullDate) {
    year = Number(fullDate[1]);
    month = Number(fullDate[2]);
    day = Number(fullDate[3]);
    matchedDate = true;
  } else if (mdDate) {
    month = Number(mdDate[1]);
    day = Number(mdDate[2]);
    matchedDate = true;
  } else if (/明天/.test(s)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    year = d.getFullYear();
    month = d.getMonth() + 1;
    day = d.getDate();
    matchedDate = true;
  } else if (/后天/.test(s)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 2);
    year = d.getFullYear();
    month = d.getMonth() + 1;
    day = d.getDate();
    matchedDate = true;
  } else if (/今天|今晚/.test(s)) {
    matchedDate = true;
  }

  if (!matchedDate) {
    return { normalizedText: s, deadlineAt: '', isExpired: false };
  }

  const timeMatch = s.match(/(上午|下午|中午|晚上|晚)?\s*(\d{1,2})\s*(?:[:：点时]\s*(\d{1,2})?)/);
  if (timeMatch) {
    const period = timeMatch[1] || '';
    let h = Number(timeMatch[2]);
    const mi = timeMatch[3] ? Number(timeMatch[3]) : 0;
    if ((period === '下午' || period === '晚上' || period === '晚') && h >= 1 && h <= 11) {
      h += 12;
    }
    if (h >= 0 && h <= 23) {
      hour = h;
      minute = mi >= 0 && mi <= 59 ? mi : 0;
    }
  }

  const target = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (isNaN(target.getTime())) {
    return { normalizedText: s, deadlineAt: '', isExpired: false };
  }

  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  const hh = String(target.getHours()).padStart(2, '0');
  const mi = String(target.getMinutes()).padStart(2, '0');

  return {
    normalizedText: `${yyyy}年${mm}月${dd}日 ${hh}:${mi} 前`,
    deadlineAt: `${yyyy}-${mm}-${dd}T${hh}:${mi}`,
    isExpired: target.getTime() < Date.now(),
  };
}

/**
 * 零 API Key 本地规则解析引擎：
 * 自动从中文校园/工作通知文本中提取标题、截止时间、附件、发件人、资格条件、填表避坑点与操作步骤。
 */
export function parseNoticeLocally(rawText: string): NoticeData {
  const text = rawText.trim();
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. 提取标题
  let title = '重要通知速览';
  const firstMeaningful = lines.find(
    (l) => !/^通知[:：]?$/.test(l) && !/^@所有人/.test(l) && l.length > 4
  );
  if (firstMeaningful) {
    const clean = firstMeaningful
      .replace(/^(各位同学|同学们|大家|大家好)[，,：:\s]*/g, '')
      .replace(/^(现统计|关于开展|关于|现将|兹通知)/g, '')
      .replace(/[：:。！!]+$/g, '')
      .trim();
    title = clean.length > 22 ? clean.slice(0, 22) + '…' : clean || title;
  }

  // 2. 提取截止时间
  let deadline = '请查看通知正文截止时间';
  const deadlinePatterns = [
    /(?:截止时间|截止日期|截止|于)[^。\n！!]{0,6}?(\d{1,2}月\d{1,2}日(?:（[^）]+）|\([^)]+\))?\s*(?:上午|下午|中午|晚上|晚)?\s*\d{1,2}(?:[:：点时]\d{0,2})?(?:前)?)/,
    /(\d{4}年\d{1,2}月\d{1,2}日\s*(?:\d{1,2}[:：点]\d{0,2})?前?)/,
    /(\d{1,2}月\d{1,2}日(?:（[^）]+）)?\s*(?:上午|下午|晚上)?\s*\d{1,2}[:：点]\d{0,2}前?)/,
    /(明天|今天|本周[一二三四五六日天]|下周[一二三四五六日天])\s*(?:上午|下午|晚上)?\s*\d{1,2}[:：点]\d{0,2}前?/,
  ];
  for (const reg of deadlinePatterns) {
    const m = text.match(reg);
    if (m && m[1]) {
      const parsedDl = parseDeadlineToIso(m[1].trim());
      deadline = parsedDl.normalizedText || m[1].trim();
      break;
    }
  }

  // 3. 紧急程度判断
  let urgency: UrgencyLevel = 'normal';
  if (/明天|今天|紧急|务必|最后一天|⏰|过期不候|逾期视为/.test(text)) {
    urgency = 'urgent';
  } else if (/重要|请务必|截止|按时|必须/.test(text)) {
    urgency = 'important';
  }

  // 4. 提取附件名
  let attachment = '';
  const attachMatch = text.match(
    /([^\s《》"“”：:]+\.(?:xlsx?|docx?|pdf|zip|rar|pptx?|csv))/i
  );
  if (attachMatch) {
    attachment = attachMatch[1];
  } else {
    const bookMatch = text.match(/《([^》]{3,30}(?:表|模板|清单|附件|手册))》/);
    if (bookMatch) attachment = bookMatch[1];
  }

  // 5. 提取发件人 & 提交方式
  let sender = '通知发布老师';
  const senderMatch = text.match(/(?:发件人|联系人|负责人)[：:]\s*([^\n，,。]+)/);
  if (senderMatch) {
    sender = senderMatch[1].trim();
  } else {
    const teacherMatch = text.match(/([\u4e00-\u9fa5]{1,3}老师)/);
    if (teacherMatch) sender = teacherMatch[1];
  }

  let submitMethod = '按通知要求填写并提交相关材料';
  const emailMatch = text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  if (/私信发我|私信发给|私聊/.test(text)) {
    submitMethod = `填好后私信发给 ${sender}`;
  } else if (emailMatch) {
    submitMethod = `按格式发送至邮箱：${emailMatch[1]}`;
  } else if (/问卷|链接|小程序|系统/.test(text)) {
    submitMethod = '按要求在线填写系统/问卷并提交';
  } else if (/交至|送到|纸质版/.test(text)) {
    const placeMatch = text.match(/(?:交至|送到)([^。\n，,！!]+)/);
    submitMethod = placeMatch ? `交至 ${placeMatch[1].trim()}` : '按要求提交纸质材料';
  }

  // 6. 提取时间范围 & 限制类别
  const conditions: EligibilityCondition[] = [];
  const timeRangeMatch = text.match(
    /(\d{4}年\d{1,2}月\d{1,2}日\s*[—\-至到~]+\s*\d{4}年\d{1,2}月\d{1,2}日)/
  );
  if (timeRangeMatch) {
    conditions.push({
      id: 'local-c-time',
      question: `你的情况/成果是否在「${timeRangeMatch[1]}」范围内？`,
      detail: '不在规定时间范围内的请勿上报',
      required: true,
    });
  }

  let allowedCategories: string[] = [];
  const catMatch = text.match(/(?:限以下[^：:—\-]*[：:—\-]+|包括以下[^：:]*[：:])([^\n。]+)/);
  if (catMatch) {
    allowedCategories = catMatch[1]
      .split(/[、,，/；;]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 24);
    if (allowedCategories.length >= 2) {
      conditions.push({
        id: 'local-c-cat',
        question: `你的类型是否属于规定的 ${allowedCategories.length} 类范围之一？`,
        detail: allowedCategories.slice(0, 4).join('、') + (allowedCategories.length > 4 ? ' 等' : ''),
        required: true,
      });
    }
  }

  // 从编号条目中提取条件和避坑点
  const pitfalls: FormatPitfall[] = [];
  const numberedLines = lines.filter((l) => /^(\d+[.、)）]|[一二三四五六七八九十]+[、.）)])/.test(l));

  for (const line of numberedLines) {
    const content = line.replace(/^(\d+[.、)）]|[一二三四五六七八九十]+[、.）)])\s*/, '');

    // 检测英文分号/分隔符避坑
    if (/英文分号|;|隔开|格式参照/.test(content)) {
      const refMatch = content.match(/(?:格式参照|例如|如)[：:]\s*([^）)\n]+)/);
      pitfalls.push({
        id: `local-p-${pitfalls.length + 1}`,
        label: content.split(/[：:]/)[0]?.slice(0, 12) || '多人格式分隔符',
        correct: refMatch ? refMatch[1].trim() : '张三;李四',
        wrong: '使用中文分号“；”或顿号“、”隔开',
        tip: content.length > 50 ? content.slice(0, 50) + '…' : content,
      });
      continue;
    }

    // 检测命名格式避坑
    if (/命名格式|命名[：:]/.test(content)) {
      const nameFmt = content.match(/命名(?:格式)?[：:]\s*([^，,。\n]+)/);
      pitfalls.push({
        id: `local-p-${pitfalls.length + 1}`,
        label: '文件命名规范',
        correct: nameFmt ? nameFmt[1].trim() : '学号-姓名-材料名',
        wrong: '默认文件名或缺少学号/姓名',
        tip: '请严格按照指定连接符与顺序命名',
      });
      continue;
    }

    // 检测“填无”/“填2026”等固定值要求
    const fillMatch = content.match(/(?:可填|统一填|填写|填)[“"「]?([^”"」。，,\s]{1,12})[”"」]?/);
    if (fillMatch && /等级|年度|年份|空|无/.test(content)) {
      const label = content.split(/[：:]/)[0]?.slice(0, 10) || '固定填写项';
      pitfalls.push({
        id: `local-p-${pitfalls.length + 1}`,
        label,
        correct: fillMatch[1],
        wrong: '留空或随意填写其他表述',
        tip: content,
      });
      continue;
    }

    // 其余条件类条目
    if (/主办|在读|无挂科|限|必须|仅限|符合/.test(content) && conditions.length < 4) {
      const cleanQ = content.replace(/[：:]/g, '：');
      conditions.push({
        id: `local-c-${conditions.length + 1}`,
        question: `是否符合要求：${cleanQ.length > 26 ? cleanQ.slice(0, 26) + '…' : cleanQ}？`,
        detail: cleanQ,
        required: true,
      });
    }
  }

  if (conditions.length === 0) {
    conditions.push({
      id: 'local-c-default',
      question: '你是否属于本通知面向的统计/申报对象？',
      detail: '请对照正文条件确认，不符合要求请勿重复提交',
      required: true,
    });
  }

  if (pitfalls.length === 0) {
    pitfalls.push({
      id: 'local-p-default',
      label: '提交截止与格式自查',
      correct: '按模板要求核对无误后提前提交',
      wrong: '超过截止时间或漏填必填字段',
      tip: '建议提前 1 小时核对姓名、学号及附件命名',
    });
  }

  // 7. 生成清晰 3~4 步操作路径
  const steps: ActionStep[] = [
    {
      id: 'local-s1',
      title: '3 秒核对是否符合条件',
      detail: '确认完全满足上方门槛；不符合条件直接跳过，无需上报',
    },
    ...(attachment
      ? [
          {
            id: 'local-s2',
            title: '下载并打开指定表格/附件',
            detail: `找到群内文件：${attachment}`,
          },
        ]
      : []),
    {
      id: 'local-s3',
      title: '对照避坑清单规范填写',
      detail: pitfalls[0]?.tip || '仔细核对各项必填内容与格式要求',
    },
    {
      id: 'local-s4',
      title: `在「${deadline}」前提交`,
      detail: submitMethod,
    },
  ];

  // 8. 提取摘要
  const scopeSummary =
    (timeRangeMatch ? `统计区间：${timeRangeMatch[1]}。` : '') +
    (text.includes('不要上报') ? '不符合要求或不在规定范围内的请勿上报。' : '请符合条件的同学务必按时完成操作。');

  return {
    id: `notice-${Date.now()}`,
    rawText: text,
    title,
    subtitle: `${sender}发布 · 重点与操作指南`,
    urgency,
    deadline,
    sender,
    submitMethod,
    attachment,
    scopeSummary,
    conditions,
    allowedCategories,
    steps,
    pitfalls,
    tableDemo: {
      enabled: /学号|姓名|表|excel|xls/i.test(text),
      headers: ['核心字段', '示例内容', '注意事项'],
      sampleRow: ['学号 / 姓名', 'XXX;XXX / 张三;李四', '按要求核对格式'],
      highlightColIndex: 1,
    },
    footerNote: '重要通知请勿错过截止时间，符合条件请尽快按步骤提交！',
    theme: urgency === 'urgent' ? 'crimson' : 'cobalt',
  };
}

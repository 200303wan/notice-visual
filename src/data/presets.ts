import { NoticeData } from '../types/notice';

function buildFutureDeadline(daysAhead: number, hour: number, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, minute, 0, 0);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  const mi = String(minute).padStart(2, '0');
  return {
    display: `${yyyy}年${mm}月${dd}日 ${hh}:${mi} 前`,
    isoLocal: `${yyyy}-${mm}-${dd}T${hh}:${mi}`,
  };
}

const ART_DL = buildFutureDeadline(2, 14, 0);
const SCH_DL = buildFutureDeadline(7, 17, 0);

export function getPresetDeadlineAt(presetId: string): string {
  if (presetId === 'art-exhibition-2026') return ART_DL.isoLocal;
  if (presetId === 'scholarship-2026') return SCH_DL.isoLocal;
  return '';
}

export const PRESET_NOTICES: NoticeData[] = [
  {
    id: 'art-exhibition-2026',
    rawText: `通知：
各位同学，现统计教育部主办的全国大学生艺术展演活动获奖情况：
一、采集时间范围：
2026年1月1日—2026年12月31日期间（本年度）公布的获奖情况。
二、填表要求（请务必看清，不符合的不要上报）：
1.竞赛类型/展演类型：教育部主办的全国大学生艺术展演活动。
2.获奖类型：限以下七类——高校优秀组织奖、艺术表演类集体节目、艺术表演类个人专项奖、优秀创作奖、学生艺术实践工作坊、艺术作品类、高校美育改革创新优秀案例。
3.获奖等级：获奖类型如不区分等级，可填“无”。
4.学号/姓名：如多个研究生参加，必须按照证书顺序依次填写全部获奖研究生，用英文分号“;”隔开（格式参照：XXX;XXX / 张三;李四）。
5.公布年度：填2026。

⏰ 截止时间：请符合条件的同学于${ART_DL.display}按要求填表后私信发我。不符合要求或不在规定范围、时间范围内的不要上报！@所有人
附件：表12-7研究生艺术展演获奖（自然年）.xls
发件人：孙瑞老师`,
    title: '全国大学生艺术展演获奖统计',
    subtitle: '教育部主办 · 2026年度研究生获奖数据采集',
    urgency: 'urgent',
    deadline: ART_DL.display,
    sender: '孙瑞老师',
    submitMethod: '填写附件 Excel 表后，私信发给孙瑞老师',
    attachment: '表12-7研究生艺术展演获奖（自然年）.xls',
    scopeSummary: '仅统计 2026 年度公布、教育部主办的全国大学生艺术展演活动获奖，不符合条件请勿上报。',
    conditions: [
      {
        id: 'c1',
        question: '是「教育部主办」的全国大学生艺术展演活动吗？',
        detail: '其他主办方或非该展演活动的获奖不要上报',
        required: true,
      },
      {
        id: 'c2',
        question: '获奖结果是在 2026年1月1日 — 12月31日 公布的吗？',
        detail: '仅限本自然年度内正式公布的获奖情况',
        required: true,
      },
      {
        id: 'c3',
        question: '获奖类型属于规定的「七大类」之一吗？',
        detail: '高校优秀组织奖、艺术表演类集体/个人、优秀创作奖、学生艺术实践工作坊、艺术作品类、美育改革创新优秀案例',
        required: true,
      },
    ],
    allowedCategories: [
      '高校优秀组织奖',
      '艺术表演类集体节目',
      '艺术表演类个人专项奖',
      '优秀创作奖',
      '学生艺术实践工作坊',
      '艺术作品类',
      '高校美育改革创新优秀案例',
    ],
    steps: [
      {
        id: 's1',
        title: '确认自己完全符合 3 项条件',
        detail: '只要有 1 项不符合，直接忽略本通知，不要上报',
      },
      {
        id: 's2',
        title: '下载群内附件表格',
        detail: '打开《表12-7研究生艺术展演获奖（自然年）.xls》',
      },
      {
        id: 's3',
        title: '按规范格式填写并自查',
        detail: '多人按证书顺序用英文分号 ; 隔开，公布年度填 2026，无等级填“无”',
      },
      {
        id: 's4',
        title: '截止前在线提交',
        detail: `${ART_DL.display}完成在线提交，系统自动汇总给孙瑞老师`,
      },
    ],
    pitfalls: [
      {
        id: 'p1',
        label: '多人学号/姓名分隔符',
        correct: '张三;李四 / 2024001;2024002',
        wrong: '张三、李四 或 张三；李四（中文分号）',
        tip: '必须严格按证书顺序填写，使用【英文半角分号 ;】隔开',
      },
      {
        id: 'p2',
        label: '获奖等级不区分时',
        correct: '无',
        wrong: '留空 / 填“/” / 填“不区分”',
        tip: '若该奖项类型不区分一二三等奖，统一填汉字“无”',
      },
      {
        id: 'p3',
        label: '公布年度写法',
        correct: '2026',
        wrong: '2026年 / 2026.12',
        tip: '直接填写 4 位数字 2026 即可',
      },
    ],
    tableDemo: {
      enabled: true,
      headers: ['获奖等级', '节目/案例名称', '学号', '姓名', '公布年度'],
      sampleRow: ['二等奖', '我的自白书', 'XXX;XXX', '张三;李四', '2026'],
      highlightColIndex: 3,
    },
    footerNote: '今日发布的数据采集较为重要，符合条件的同学请务必按时私信上报！',
    theme: 'crimson',
  },
  {
    id: 'scholarship-2026',
    rawText: `关于开展2026年研究生学业奖学金评审的通知：
请各位研究生于10月15日17:00前完成材料提交。
一、参评条件：
1.全日制在读研究生，且已按时完成本学年注册；
2.上一学年无挂科记录、无违纪处分；
3.科研成果须为2025年9月1日至2026年8月31日期间正式见刊或录用。
二、提交要求：
1.电子版《奖学金申请表》命名格式：学号-姓名-学业奖学金，发送至邮箱 yjs@university.edu.cn；
2.纸质版材料及证明复印件交至学院楼302室李老师处。
逾期视为自动放弃参评资格！`,
    title: '2026年研究生学业奖学金评审',
    subtitle: '电子版 + 纸质版双轨提交 · 逾期视作放弃',
    urgency: 'important',
    deadline: '10月15日 17:00 前',
    sender: '学院楼302室 李老师',
    submitMethod: '电子版发邮箱 yjs@university.edu.cn，纸质版交学院楼302室',
    attachment: '研究生学业奖学金申请表.docx',
    scopeSummary: '面向已注册的全日制在读研究生，科研成果统计区间为 2025.09.01 — 2026.08.31。',
    conditions: [
      {
        id: 'sc1',
        question: '你是全日制在读研究生且已完成本学年注册吗？',
        detail: '未注册或休学状态暂不参评',
        required: true,
      },
      {
        id: 'sc2',
        question: '上一学年无挂科且无违纪处分吗？',
        detail: '有一项不满足即取消参评资格',
        required: true,
      },
      {
        id: 'sc3',
        question: '申报的科研成果在 2025.09 — 2026.08 期间见刊/录用吗？',
        detail: '需附正式录用通知或论文首页复印件',
        required: true,
      },
    ],
    allowedCategories: ['SCI/SSCI论文', '核心期刊论文', '授权发明专利', '省级及以上学科竞赛'],
    steps: [
      {
        id: 'ss1',
        title: '核对资格与成果时间窗',
        detail: '确认无挂科、无违纪，成果落入 2025.9—2026.8 区间',
      },
      {
        id: 'ss2',
        title: '规范命名并发送电子版',
        detail: '按「学号-姓名-学业奖学金」命名，发至 yjs@university.edu.cn',
      },
      {
        id: 'ss3',
        title: '提交纸质版与证明复印件',
        detail: '10月15日 17:00 前交至学院楼302室李老师处',
      },
    ],
    pitfalls: [
      {
        id: 'sp1',
        label: '电子版文件命名',
        correct: '2024001-张三-学业奖学金.docx',
        wrong: '奖学金申请表(1).docx / 张三申请表',
        tip: '必须使用英文短横线 - 连接学号、姓名与项目名',
      },
      {
        id: 'sp2',
        label: '只交电子版漏交纸质版',
        correct: '电子版发邮箱 + 纸质版交302室',
        wrong: '仅发邮箱不交纸质签字表',
        tip: '两项均需在截止时间前完成，缺一不可',
      },
    ],
    tableDemo: {
      enabled: false,
      headers: [],
      sampleRow: [],
    },
    footerNote: '逾期将视为自动放弃本年度参评资格，请提前半天核对材料。',
    theme: 'cobalt',
  },
];

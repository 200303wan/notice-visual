import type { NoticeData } from '../types/notice';
import { parseNoticeLocally } from '../utils/localParser';

// Synthetic examples; do not embed actual student or teacher records.
const year = new Date().getFullYear() + 1;
const raw = `【示例】校园艺术展演获奖统计
各位同学，请填写以下：学号、姓名、获奖类型、获奖等级、公布年度。
获奖类型限以下类别：艺术表演类、艺术作品类、优秀创作奖。
获奖等级如不区分，填“无”。
多人按证书顺序填写，使用英文分号 ; 分隔。
截止时间：${year}年1月15日下午2点前。
发布人：示例班长`;

const first = parseNoticeLocally(raw);
export const PRESET_NOTICES: NoticeData[] = [
  { ...first, id: 'art-exhibition-demo', title: '校园艺术展演获奖统计（示例）',
    deadline: `${year}年1月15日下午2点前`, sender: '示例班长',
    allowedCategories: ['艺术表演类','艺术作品类','优秀创作奖'],
    scopeSummary: '仅用于体验：填写姓名、学号、获奖类型、等级及公布年度。',
    conditions: [{id:'demo-1',question:'你获得了校园艺术展演奖项吗？',detail:'示例资格条件',required:true}],
    pitfalls: [{id:'demo-fmt',label:'多人填写',correct:'示例甲;示例乙',wrong:'示例甲、示例乙',tip:'使用英文分号分隔'}],
  },
  { ...parseNoticeLocally(`活动报名（示例）\n请填写：姓名、学号、报名备注。\n截止：${year}年1月20日18:00前。\n发布人：示例班长`), id:'event-demo',title:'校园活动报名（示例）' },
];

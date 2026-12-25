// DOM integration test: exercise actual React admin and student components. Only
// file parsing, video and OCR modules are stubbed (no real files or network).
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { JSDOM } = process.env.NV_JSDOM_PATH ? require(process.env.NV_JSDOM_PATH) : require('jsdom');
const dom = new JSDOM('<!doctype html><div id="root"></div>', {url:'http://localhost:4173',runScripts:'outside-only',pretendToBeVisual:true});
const w = dom.window;
const writes=[],errors=[];
w.fetch=async (url,opts={}) => { if(opts.method && opts.method!=='GET') writes.push([url,opts.method]); return {ok:true,json:async()=>({ok:true,tasks:[],ips:[]})}; };
w.alert=(s)=>errors.push(String(s));
w.confirm=()=>true; w.prompt=()=> '测试模板';
w.scrollTo=()=>{};
const bundle = await build({
  stdin:{contents:`import React from 'react'; import {createRoot} from 'react-dom/client'; import {AdminStudioPage} from './src/pages/AdminStudioPage'; window.mountAdmin=()=>{const root=createRoot(document.getElementById('root')); root.render(React.createElement(AdminStudioPage));return root;};`,resolveDir:process.cwd(),sourcefile:'dom-entry.tsx',loader:'tsx'},
  bundle:true,write:false,platform:'browser',format:'iife',target:'es2020', logLevel:'warning',define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'mock-heavy-file-tools',setup(b){b.onResolve({filter:/(?:pdfBridge|ocrHelper|VideoStudioView|wordBridge)$/},args=>({path:args.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const parsePdfDocument=()=>{}; export const recognizeNoticeImage=()=>{}; export const VideoStudioView=()=>null; export const exportWordAndAllZip=()=>{}; export const parseWordDocument=()=>{};',loader:'js'}));}}]
});
w.eval(bundle.outputFiles[0].text);
let root=w.mountAdmin();
const delay=()=>new Promise(r=>setTimeout(r,100));
await delay();
const norm=x=>x.textContent.replace(/\s+/g,' ').trim();
const byButton = text => Array.from(w.document.querySelectorAll('button')).find(x=>norm(x)===text);
async function click(text){
  const el=byButton(text); assert.ok(el,`missing button ${text}`); el.click(); await delay();
}
const values=()=>Array.from(w.document.querySelectorAll('input')).map(x=>x.value);
await click('填入示例');
const original=w.document.querySelector('textarea').value;
await click('下一步：核对内容');
assert.ok(values().includes('获奖等级'));
assert.ok(!values().some(x=>/证书照片|联系电话/.test(x)));
assert.match(w.document.body.textContent,/原文明确列出/);
await click('返回上一步');await click('收图片/照片');await click('下一步：核对内容');
assert.ok(values().includes('请上传要求的图片/照片'));
await click('返回上一步');await click('Word 表格填报');await click('下一步：核对内容');
assert.ok(!values().includes('请上传要求的图片/照片'));
await click('返回上一步');await click('发通知/填表');
assert.equal(w.document.querySelector('textarea').value,original);
await click('下一步：核对内容');
assert.ok(values().includes('获奖等级'));
await click('另存为模板');
assert.ok(w.localStorage.getItem('nv_task_templates_v2'));
await click('返回上一步');
assert.ok(w.document.querySelector('[aria-label="应用常用模板"]'));
await click('发起投票');await click('下一步：核对内容');
assert.match(w.document.body.textContent,/投票选项与规则设置/);
await click('返回上一步');await click('群接龙');await click('下一步：核对内容');
assert.match(w.document.body.textContent,/群接龙设置/);
await click('返回上一步');await click('群约时间');await click('下一步：核对内容');
assert.match(w.document.body.textContent,/候选时间段设置/);
await click('返回上一步');await click('通知签收');await click('下一步：核对内容');
assert.ok(values().includes('手写签名确认'));
await click('返回上一步');await click('发通知/填表');await click('下一步：核对内容');
assert.ok(values().includes('获奖等级'));
await click('同学端预览');
assert.ok(w.document.querySelector('[aria-label="同学端手机预览"]'));
assert.match(w.document.body.textContent,/正在预览同学端/);
assert.deepEqual(writes,[]);
w.document.querySelector('button[aria-label="关闭预览"]').click(); await delay();
assert.ok(w.sessionStorage.getItem('nv_draft_v2'));
root.unmount(); root=w.mountAdmin(); await delay();
assert.ok(values().includes('获奖等级'));
assert.deepEqual(errors,[]);
assert.deepEqual(writes,[]);
root.unmount(); dom.window.close();
console.log('PASS: seven-mode editor mode isolation, parser source labels, preview, session draft recovery, no network writes.');

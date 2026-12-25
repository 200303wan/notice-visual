import test from 'node:test';
import assert from 'node:assert/strict';
import { deadlineMs, suggestDeadline, rosterProgress, validateFieldSetup, fieldError, isVisible } from '../src/utils/workflow.ts';
import { extractFieldsFromNoticeText, parseNoticeLocally } from '../src/utils/localParser.ts';
import { cleanSubmission, validateTask, safeWebhook, validDeadline } from '../server/task-guards.mjs';

test('raw input unchanged and suggestions are not mandatory', () => {
  const raw = '  统计获奖情况\n请填写：姓名、学号、获奖等级。\n请按证书顺序填写，获奖类型不区分时填无。\n  ';
  const fields=extractFieldsFromNoticeText(raw);
  assert.equal(parseNoticeLocally(raw).rawText,raw);
  assert.deepEqual(fields.filter(x=>x.source==='explicit').map(x=>x.label),['姓名','学号','获奖等级']);
  assert.ok(!fields.some(x=>x.type==='image'));
  assert.equal(fields.find(x=>x.label==='获奖等级').type,'text');
  assert.ok(fields.filter(x=>x.source==='suggested').every(x=>!x.required));
});
test('exact Beijing date and explicit suggestions',()=>{
  assert.equal(suggestDeadline('2026年获奖。12月24日（明天）下午2点前','12月24日（明天）下午 2:00 前'),'2026-12-24T14:00');
  assert.equal(deadlineMs('2026-12-24T14:00'),Date.parse('2026-12-24T06:00:00Z'));
  assert.ok(Number.isNaN(deadlineMs('2026-02-30T12:00')));
  assert.equal(suggestDeadline('明天14点之前','明天14点'),'');
  assert.equal(validDeadline('2026-12-24T14:00',Date.parse('2026-12-25T00:00:00Z')),false);
});
test('roster matching never matches a substring or unrelated remark',()=>{
  assert.deepEqual(rosterProgress(['张三','张三丰','李四'],['张三丰;李四']),{submitted:['张三丰','李四'],missing:['张三']});
});
test('schema rejects duplicate or broken conditional references',()=>{
  const a={id:'a',label:'A',type:'select',required:true,options:['Y','N']};
  const b={id:'b',label:'B',type:'select',required:true,options:['Y','N'],showWhen:{fieldId:'a',equals:'Y'}};
  assert.equal(validateFieldSetup([a,b]),null);
  assert.ok(validateFieldSetup([a,{...b,label:'A'}]));
  assert.ok(validateFieldSetup([{...a,showWhen:{fieldId:'b',equals:'Y'}},b]));
  assert.equal(isVisible(b,[a,b],{a:'N'}),false);
  assert.ok(fieldError({id:'t',label:'电话',type:'phone',required:true},'123',0));
});
test('API guard strips hidden and unknown fields and rejects invalid input',()=>{
  const task={collectionMode:'info',fields:[{id:'a',label:'是否',type:'select',options:['是','否'],required:true},{id:'b',label:'备注',type:'text',required:true,showWhen:{fieldId:'a',equals:'是'}}]};
  assert.equal(cleanSubmission(task,{values:{a:'否',b:'隐藏内容',extra:'非法字段'}}).values.b,undefined);
  assert.ok(cleanSubmission(task,{values:{a:'是'}}).error);
  assert.ok(cleanSubmission(task,{values:{a:'无效'}}).error);
  assert.ok(cleanSubmission({...task,collectionMode:'vote'},{values:{a:'否'}}).error);
});
test('publish guards protect dates, webhooks and voter roster',()=>{
  assert.equal(safeWebhook('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test'),true);
  assert.equal(safeWebhook('http://127.0.0.1/'),false);
  const task={notice:{title:'demo'}, collectionMode:'vote',voteConfig:{options:['A','B'], maxSelect:1, requireRoster:true,trackVoters:true},roster:[]};
  assert.ok(validateTask(task));
  assert.equal(validateTask({...task,roster:['测试选民']}),null);
  assert.ok(validateTask({...task,roster:['测试选民'],voteConfig:{...task.voteConfig,trackVoters:false}}));
  assert.ok(validateTask({...task,roster:['测试选民'],voteConfig:{...task.voteConfig,options:['A','A']}}));
});

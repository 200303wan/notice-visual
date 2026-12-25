// In-memory Netlify Blobs contract test. No real Netlify credentials or records.
import {build} from 'esbuild';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const fake=`
const stores=new Map();let version=0;
export function getStore({name}){
  if(!stores.has(name))stores.set(name,new Map());const m=stores.get(name);
  return {
    async get(key){return m.has(key)?structuredClone(m.get(key).v):null;},
    async getWithMetadata(key){return m.has(key)?{data:structuredClone(m.get(key).v),etag:m.get(key).tag}:null;},
    async setJSON(key,v,o={}){const prev=m.get(key);if((o.onlyIfNew&&prev)||(o.onlyIfMatch&&prev?.tag!==o.onlyIfMatch))return {modified:false};const tag=String(++version);m.set(key,{v:structuredClone(v),tag});return{modified:true,etag:tag};},
    async list({prefix=''}){return {blobs:[...m.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))};},
    async delete(key){m.delete(key);}
  };
}
`;
const dir=await mkdtemp(join(tmpdir(),'nv-api-'));
const result=await build({entryPoints:['netlify/functions/api.mts'],bundle:true,write:false,platform:'node',format:'esm',target:'node20',plugins:[{name:'fakeBlobs',setup(b){b.onResolve({filter:/^@netlify\/blobs$/},()=>({path:'blobs',namespace:'fake'}));b.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:fake,loader:'js'}));}}]});
const file=join(dir,'api.mjs');
await writeFile(file,result.outputFiles[0].text);
const handler=(await import(pathToFileURL(file))).default;
async function request(path,method='GET',body,passcode){
  const res=await handler(new Request('https://example.invalid/api'+path,{method,headers:{'content-type':'application/json',...(passcode?{'x-admin-passcode':passcode}:{})},...(body?{body:JSON.stringify(body)}:{})}),{waitUntil(){}});
  return {status:res.status,body:await res.json()};
}
const key='Test-Only-8';
test('create and cloud form: public secrecy, validation, quota concurrency, receipt and admin review',async()=>{
  let r=await request('/tasks','POST',{notice:{title:'Synthetic form'},fields:[{id:'name',label:'姓名',type:'text',required:true}],collectionMode:'info',adminPasscode:key,maxSubmissions:1,roster:['测试甲','测试乙']});
  assert.equal(r.status,200);const id=r.body.task.id;
  const publicTask=await request('/public/tasks/'+id);
  assert.equal(publicTask.body.task.roster,undefined);assert.equal(publicTask.body.task.adminPasscodeHash,undefined);
  const url='/public/tasks/'+id+'/submit';
  assert.equal((await request(url,'POST',{submission:{values:{}}})).status,400);
  const [a,b]=await Promise.all([request(url,'POST',{submission:{values:{name:'测试甲'}}}),request(url,'POST',{submission:{values:{name:'测试乙'}}})]);
  assert.equal([a,b].filter(x=>x.status===200).length,1);
  const response=a.status===200?a:b, name=a.status===200?'测试甲':'测试乙', other=a.status===200?'测试乙':'测试甲';
  assert.equal((await request(url,'POST',{submission:{values:{name:other}}})).status,410);
  assert.equal((await request(url,'POST',{overwrite:true,submission:{values:{name}}})).status,409);
  const changed=await request(url,'POST',{overwrite:true,receiptCode:response.body.receiptCode,submission:{values:{name}}});
  assert.equal(changed.status,200);
  assert.equal((await request('/admin/tasks/'+id+'/submissions')).status,403);
  const subs=(await request('/admin/tasks/'+id+'/submissions','GET',null,key)).body.items;
  assert.equal(subs.length,1);
  assert.equal((await request('/admin/tasks/'+id+'/submissions/'+subs[0].id,'PUT',{reviewStatus:'returned',reviewNote:'测试补填'},key)).status,200);
  const reviewed=(await request('/admin/tasks/'+id+'/submissions','GET',null,key)).body.items;
  assert.equal(reviewed[0].reviewStatus,'returned');
  const updated=await request('/tasks/'+id,'PUT',{notice:{title:'Version 2'}},key);
  assert.equal(updated.status,200);assert.equal(updated.body.task.versionHistory[0].title,'Synthetic form');
  assert.equal((await request('/public/tasks/'+id)).body.task.versionHistory,undefined);
});
test('anonymous vote uses conditional one-ballot reservation',async()=>{
  const r=await request('/tasks','POST',{notice:{title:'Synthetic vote'},fields:[],collectionMode:'vote',adminPasscode:key,roster:['测试人 1234'],voteConfig:{options:['A','B'],maxSelect:1,anonymous:true,trackVoters:true,requireRoster:true,hideLiveResults:true}});
  assert.equal(r.status,200);
  const id=r.body.task.id, url='/public/tasks/'+id+'/vote';
  assert.equal((await request(url,'POST',{voterName:'测试人',verifyCode:'0000',choices:['A']})).status,403);
  const results=await Promise.all([request(url,'POST',{voterName:'测试人',verifyCode:'1234',choices:['A']}),request(url,'POST',{voterName:'测试人',verifyCode:'1234',choices:['B']})]);
  assert.equal(results.filter(x=>x.status===200).length,1);
  const summary=await request('/admin/tasks/'+id+'/vote-summary','GET',null,key);
  assert.equal(summary.body.totalBallots,1);
  assert.equal(summary.body.namedBallots,undefined);
});
test.after(async()=>rm(dir,{recursive:true,force:true}));

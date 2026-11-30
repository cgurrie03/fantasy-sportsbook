import fs from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import assert from 'node:assert/strict';
const source=await fs.readFile('visual/src/sharedRefresh.ts','utf8');
const compiled=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
let clock=Date.now();const channels=[],tails=new Map();
class Channel {
 constructor(){this.listeners=[];channels.push(this);}
 addEventListener(_,f){this.listeners.push(f);}
 postMessage(data){for(const c of channels)if(c!==this)queueMicrotask(()=>c.listeners.forEach(f=>f({data:structuredClone(data)})));}
}
const locks={async request(name,_,run){const prior=tails.get(name)??Promise.resolve();let release;const tail=new Promise(r=>release=r);tails.set(name,tail);await prior;try{return await run();}finally{release();if(tails.get(name)===tail)tails.delete(name);}}};
const tab=()=>{const context={exports:{},window:{},navigator:{locks},BroadcastChannel:Channel,AbortSignal,Date:{now:()=>clock},structuredClone,setTimeout};vm.runInNewContext(compiled,context);const f=context.exports.sharedRefresh;f.invalidate=context.exports.invalidateSharedRefresh;return f;};
const a=tab(),b=tab();let reads=0;
const read=async()=>{reads++;await new Promise(r=>setTimeout(r,15));return {board:{id:'board'},book:{observed_at:clock},quotes:[{id:'pick'}]};};
const [first,second]=await Promise.all([a('user1:league1:revision1',read),b('user1:league1:revision1',read)]);
assert.equal(reads,1);assert.deepEqual(first,second);first.quotes.length=0;assert.equal(second.quotes.length,1);
await b('user2:league1:revision1',read);assert.equal(reads,2,'Other accounts cannot share results');
await b('user1:league2:revision1',read);assert.equal(reads,3,'Other leagues cannot share results');
await b('user1:league1:revision2',read);assert.equal(reads,4,'Delta bases cannot mix');
clock+=56000;await b('user1:league1:revision1',read);assert.equal(reads,5,'Expired results refresh');
await assert.rejects(()=>a('failed',async()=>{throw Error('offline');}),/offline/);
await b('failed',read);assert.equal(reads,6,'Failed requests are not cached');
a.invalidate();await b('user1:league1:revision1',read);assert.equal(reads,7,'Mutations invalidate peer quote caches');
console.log('PASS: simultaneous tabs coalesce; accounts/leagues/revisions remain isolated; copies are independent; expiry and error recovery work.');

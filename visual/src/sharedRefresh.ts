// Share only short-lived, account-and-version-scoped GET results. Never persist
// tokens or financial responses. Mutations always bypass this coordinator.
const entries=new Map<string,{at:number;value:any}>();
let channel:BroadcastChannel|null=null;
let invalidatedAt=0;
export function invalidateSharedRefresh(){invalidatedAt=Date.now();entries.clear();channel?.postMessage({type:"invalidate",at:invalidatedAt});}
try { if(typeof window!=='undefined'&&typeof BroadcastChannel!=='undefined') channel=new BroadcastChannel('boff-refresh-v1'); } catch {}
channel?.addEventListener('message',event=>{
 const m=event.data;if(m?.type==='invalidate'&&Number.isFinite(m.at)){invalidatedAt=Math.max(invalidatedAt,m.at);entries.clear();return;}
 if(!m||typeof m.key!=='string'||m.key.length>1500)return;
 if(m.type==='result'&&Number.isFinite(m.at)&&m.at>invalidatedAt&&Math.abs(Date.now()-m.at)<55000&&m.value?.board&&m.value?.book){
  entries.set(m.key,{at:m.at,value:m.value});
 } else if(m.type==='request'){
  const hit=entries.get(m.key);if(hit&&Date.now()-hit.at<55000)channel?.postMessage({type:'result',key:m.key,...hit});
 }
});
export async function sharedRefresh(key:string,read:()=>Promise<any>){
 if(!channel||typeof navigator==='undefined'||!navigator.locks)return read();
 const get=()=>{const hit=entries.get(key);return hit&&Date.now()-hit.at<55000?hit:null;};
 channel.postMessage({type:'request',key});
 await new Promise(resolve=>setTimeout(resolve,80));
 const hit=get();if(hit)return structuredClone(hit.value);
 return navigator.locks.request('boff-refresh:'+key,{signal:AbortSignal.timeout(40000)},async()=>{
  const existing=get();if(existing)return structuredClone(existing.value);
  const requestedAt=Date.now();const value=await read(),at=requestedAt;
  for(const [k,v] of entries)if(at-v.at>=55000)entries.delete(k);
  if(at<=invalidatedAt)return value;
  entries.set(key,{at,value});channel?.postMessage({type:'result',key,at,value});
  return structuredClone(value);
 });
}

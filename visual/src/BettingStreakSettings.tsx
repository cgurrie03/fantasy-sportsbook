import {useEffect,useState} from 'react';
import {auth,live} from './live';
import {InfoPopover,Modal,Toggle} from './ui';
type Rules={enabled:boolean;expirationDays:number;milestones:{weeks:number;percent:number}[]};
type Policy={revision:number;rules:Rules;history:{revision:number;changed_at:string;rules:Rules}[]};
export function BettingStreakSettings(){
 const [saved,setSaved]=useState<Policy|null>(null),[draft,setDraft]=useState<Rules|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[review,setReview]=useState(false);
 useEffect(()=>{let active=true;void auth.rpc('dev_betting_streak_policy').then(({data,error})=>{if(!active)return;if(error)setError(error.message);else{setSaved(data);setDraft(data.rules);}});return()=>{active=false;};},[]);
 async function save(){if(!draft||!saved||busy)return;setBusy(true);setError('');
  try{const {data,error}=await auth.rpc('dev_betting_streak_policy',{p_rules:draft,p_revision:saved.revision});if(error)throw error;setSaved(data);setDraft(data.rules);if(live())live().streakPolicy=data.rules;setReview(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <section className="panel form-panel streak-settings"><h2>Betting Streaks</h2>
 <p>Sign in and place an accepted bet each active week. A missed week resets the streak; the offseason pauses it. Co-managers qualify independently.</p>
 {error&&<p role="alert">{error}</p>}
 {!draft?<p role="status">{error?'Settings unavailable.':'Loading streak rules…'}</p>:<form onSubmit={e=>{e.preventDefault();setReview(true);}}>
 <fieldset disabled={busy}><div className="streak-toggle"><Toggle label="Award Betting Streak Boosts" checked={draft.enabled} onChange={()=>setDraft({...draft,enabled:!draft.enabled})}/>
 <InfoPopover title="Future Awards Only">Disabling awards does not erase streak activity. Changes apply to future qualifying bets. Previously earned boosts retain their accepted percentage and expiration. No missed milestones are awarded retroactively.</InfoPopover></div>
 <div className="streak-milestones">{draft.milestones.map((m,i)=><div className="streak-milestone" key={i}>
 <label>Consecutive Weeks<input aria-label={`Milestone ${i+1} weeks`} type="number" min={2} max={52} required value={m.weeks} onChange={e=>setDraft({...draft,milestones:draft.milestones.map((row,j)=>j===i?{...row,weeks:e.target.valueAsNumber}:row)})}/></label>
 <label>Profit Boost %<input aria-label={`Milestone ${i+1} boost`} type="number" min={1} max={100} required value={m.percent} onChange={e=>setDraft({...draft,milestones:draft.milestones.map((row,j)=>j===i?{...row,percent:e.target.valueAsNumber}:row)})}/></label>
 <button type="button" className="button quiet" disabled={draft.milestones.length<=1} aria-label={`Remove milestone ${i+1}`} onClick={()=>setDraft({...draft,milestones:draft.milestones.filter((_,j)=>j!==i)})}>Remove</button>
 </div>)}</div>
 <button type="button" className="button secondary" disabled={draft.milestones.length>=8} onClick={()=>setDraft({...draft,milestones:[...draft.milestones,{weeks:Math.min(52,Math.max(...draft.milestones.map(m=>m.weeks))+1),percent:25}]})}>Add Milestone</button>
 <label className="streak-expiry">Unused Boost Expiration<select value={draft.expirationDays} onChange={e=>setDraft({...draft,expirationDays:Number(e.target.value)})}><option value={0}>Season End</option><option value={7}>7 Days After Earning</option><option value={14}>14 Days After Earning</option><option value={28}>28 Days After Earning</option></select></label>
 <p className="field-note">Boosts are single use and cannot stack with another boost or offer. Users see earned awards in the popup, notification bell and Earned Boosts. Device push follows their Fantasy Reward Earned preference.</p>
 <div className="streak-save"><button className="button primary" disabled={JSON.stringify(draft)===JSON.stringify(saved?.rules)}>Review Changes</button></div></fieldset></form>}
 {!!saved?.history?.length&&<section aria-label="Streak rule history"><h3>Recent Changes</h3>{saved!.history.map(h=><p className="field-note" key={h.revision}>Revision {h.revision} · {new Date(h.changed_at).toLocaleString()} · {h.rules.enabled?'Awards On':'Awards Off'} · {h.rules.milestones.map(m=>`${m.weeks} Weeks: ${m.percent}%`).join(' · ')}</p>)}</section>}
 {review&&draft&&<Modal title="Confirm Streak Rule Changes" onClose={()=>setReview(false)}><p>These rules apply to future awards across all leagues. Existing boosts will keep their percentage and expiration.</p><p>{draft.enabled?'Awards On':'Awards Off'} · {draft.milestones.map(m=>`${m.weeks} Weeks → ${m.percent}%`).join(' · ')}</p><p>Expiration: {draft.expirationDays?`${draft.expirationDays} days after earning`:'Season end'}</p>{error&&<p role="alert">{error}</p>}<button className="button primary" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Confirm Changes'}</button></Modal>}
 </section>;
}

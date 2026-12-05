import {gameWindows,windowProjection,windowState,type WindowPlayer} from '../src/gameWindows.ts';
export function matchupWindowQuotes(away:{id:string;name:string;roster_id:number;clockVerified?:boolean},home:{id:string;name:string;roster_id:number;clockVerified?:boolean},matchup:string,players:WindowPlayer[],closesAt:string,remaining:(p:WindowPlayer)=>number){
 return gameWindows(players,away.roster_id,home.roster_id).flatMap(window=>{
  const state=windowState(window),live=state!=='pregame';
  const all=[...window.away,...window.home],a=windowProjection(window.away),b=windowProjection(window.home);
  const sd=Math.hypot(...all.map(p=>Math.max(3,Number(p.projection??0)*.51)*Math.sqrt(p.gameState==='post'?0:Math.max(1/3600,Math.min(1,remaining(p))))));
  const normal=(z:number)=>{const t=1/(1+.2316419*Math.abs(z)),tail=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return z<0?tail:1-tail;};
  const chance=sd>0?normal((b-a)/sd):b>a?1:b<a?0:.5;
  const reason=!away.clockVerified||!home.clockVerified||state==='unavailable'?'Game State Unavailable':state==='final'?'Window Finished':state==='decided'?'Window Outcome Decided':live&&(chance<=.01||chance>=.99)?'Outside Supported Odds Range':null;
  const aIds=window.away.map(p=>p.id),bIds=window.home.map(p=>p.id);
  const deadline=new Date(Math.min(Date.parse(closesAt),...all.filter(p=>p.gameState==='pre').map(p=>Date.parse(p.kickoff!)))).toISOString();
  const group=`${matchup}:matchup_window:${window.key}:${aIds.join(',')}:${bIds.join(',')}`;
  return (['away','home'] as const).map(side=>{
   const team=side==='away'?away:home;
   const p=Math.min(.99,Math.max(.01,(side==='home'?chance:1-chance)*1.0476));
   const n=p<=.5?(1/p-1)*100:-100*p/(1-p);
   return {ui_id:group+':'+side,ui_group:group,matchup_key:matchup,kind:'matchup_window',side,line:null,
    odds:Math.sign(n)*Math.max(100,Math.round(Math.abs(n)/10)*10),label:`${team.name} · ${window.label}`,subject:window.label,
    team_id:team.id,home_team_id:home.id,away_team_id:away.id,home_projection:b,away_projection:a,boost_pct:0,featured:'',
    metadata:{window_key:window.key,window_scope:window.scope,window_label:window.label,window_start:window.start,window_kickoffs:window.kickoffs,
     home_player_ids:bIds,away_player_ids:aIds,home_team_name:home.name,away_team_name:away.name,live,
     cutoff:reason?'2000-01-01T00:00:00Z':deadline,cutoff_at:reason?'2000-01-01T00:00:00Z':deadline,
     ...(reason?{close_reason:reason}:{})}};
  });
 });
}

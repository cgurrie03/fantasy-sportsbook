import type {Pick} from './model';
export type MonitorRow={name:string;avatar?:string;current?:number;projected?:number;final:boolean;info?:string;annotation?:string;outcome?:string;gameTime?:string};
export type BetMonitor={rows:MonitorRow[];metrics:{label:string;value:number}[];note?:string};
const numeric=(value:unknown):number|undefined=>typeof value==='number'&&Number.isFinite(value)?value:undefined;
const shortEvidence=(text:string)=>text.replace(/Â/g,'').replace(/\s*A tie pushes the leg\.?/gi,'').split(';')[0].replace(/\. (Milestone|Accepted|Tied projections).*$/,'');
export function betMonitor(p:Pick,data:any):BetMonitor{
 const output:BetMonitor={rows:[],metrics:[]},c=p.settlementContext??{},meta=c.metadata??{},kind=p.family,settled=!!p.result&&p.result.status!=='Open';
 const currentWeek=data&&p.sourceWeek===Number(data.board?.market_week)&&(!p.sourceSeason||p.sourceSeason===Number(data.book?.payload?.season));
 const payload=currentWeek?data.book?.payload:null,teams:any[]=payload?.teams??[],players:any[]=payload?.players??[];
 const addTeam=(t:any)=>{if(t)output.rows.push({name:t.name,avatar:t.avatar,current:numeric(t.observed),projected:t.finished?undefined:numeric(t.currentProjection??t.projection),final:t.finished===true});};
 const addPlayer=(id:string)=>{const player=players.find(t=>t.id===id);if(player){
  const kickoff=Date.parse(player.kickoff??'');
  const gameTime=Number.isFinite(kickoff)?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(kickoff):null;
  output.rows.push({name:player.name,avatar:player.headshot,current:numeric(player.current),projected:player.gameState==='post'?undefined:numeric(player.liveProjection??player.projection),final:player.gameState==='post',info:[player.position,player.nflTeam,player.opponent&&`${player.homeAway==='away'?'@':'vs.'} ${player.opponent}`].filter(Boolean).join(' · '),gameTime:[gameTime,player.gameState==='in'?'In Progress':null].filter(Boolean).join(' · ')});
 }};
 const team=(id:string)=>teams.find(t=>t.id===id);
 const actual=numeric(p.actualValue);
 if(kind.startsWith('player_')){
  if(kind==='player_h2h'){addPlayer(meta.player_id);addPlayer(meta.opponent_player_id);}
  else addPlayer(meta.player_id??p.playerIds?.[0]);
  if(!output.rows.length&&settled&&actual!==undefined&&kind!=='player_h2h')output.rows.push({name:meta.player_name??p.label.replace(/\s*[·•]\s*.*$/,'').replace(/\s+(Over|Under)\s+.*$/,''),current:actual,final:true});
  if(!output.rows.length&&settled&&kind==='player_h2h'){
   const scores=p.result?.summary.match(/Selected player:\s*(-?[\d.]+).*Opponent:\s*(-?[\d.]+)/i);
   if(scores){const home=p.side==='home';output.rows.push({name:home?meta.player_name??p.label:meta.opponent_player_name??p.label,current:Number(scores[1]),final:true},{name:home?meta.opponent_player_name??'Opponent':meta.player_name??'Opponent',current:Number(scores[2]),final:true});}
  }
 }else if(['position_group','matchup_window'].includes(kind)){
  for(const side of ['away','home']){const ids:string[]=meta[side+'_player_ids']??[],members=ids.map(id=>players.find(t=>t.id===id));if(ids.length&&members.every(Boolean)){
   const t=team(c[side+'_team_id']);output.rows.push({name:t?.name??meta[side+'_team_name']??side,avatar:t?.avatar,current:members.reduce((s,t)=>s+t.current,0),projected:members.every(t=>t.gameState==='post')?undefined:members.reduce((s,t)=>s+(t.liveProjection??t.projection),0),final:members.every(t=>t.gameState==='post')});
  }}
 }else if(kind.startsWith('weekly_')&&teams.length){
  const rows=teams.filter(t=>numeric(t.observed)!==undefined&&numeric(t.currentProjection??t.projection)!==undefined);
  const projected=(t:any)=>t.finished?t.observed:t.currentProjection??t.projection;
  if(rows.length!==teams.length||meta.expected_team_count&&rows.length!==meta.expected_team_count){output.note='Awaiting Complete League Scores';return output;}
  const final=rows.every(t=>t.finished),sum=(key:'current'|'projected')=>rows.reduce((s,t)=>s+(key==='current'?t.observed:projected(t)),0);
  if(kind==='weekly_average')output.rows.push({name:'League Average',current:sum('current')/rows.length,projected:final?undefined:sum('projected')/rows.length,final});
  else if(['weekly_high','weekly_low','weekly_highest_score'].includes(kind)){
   const low=kind==='weekly_low';rows.sort((a,b)=>(low?1:-1)*(projected(a)-projected(b)));for(const t of rows.slice(0,3))addTeam(t);
   const selected=team(p.teamId??c.team_id);if(selected&&!output.rows.some(r=>r.name===selected.name))addTeam(selected);
  }else{
   const qualifies=(t:any,value:number)=>kind==='weekly_any_below_100'?value<100:kind==='weekly_count_projection'?value>Number(meta.projection_targets?.[t.id]??payload.openingTargets?.[t.id]??Infinity):value>=(kind==='weekly_any_200'?200:150);
   if(settled&&['weekly_any_below_100','weekly_any_200'].includes(kind)){
    const proof=rows.filter(t=>t.finished&&qualifies(t,t.observed));
    if(proof.length)for(const t of proof)addTeam(t);
    else if(final){const ordered=[...rows].sort((a,b)=>(kind==='weekly_any_below_100'?1:-1)*(a.observed-b.observed));addTeam(ordered[0]);output.note=kind==='weekly_any_below_100'?'No Team Finished Below 100':'No Team Reached 200';}
    else output.note=shortEvidence(p.result?.summary??'');
    return output;
   }
   output.metrics.push({label:final?'Qualifying Teams':'Current Teams',value:rows.filter(t=>qualifies(t,t.observed)).length});
   if(!final)output.metrics.push({label:'Projected Teams',value:rows.filter(t=>qualifies(t,projected(t))).length});
   const candidates=rows.filter(t=>qualifies(t,projected(t))||t.finished&&qualifies(t,t.observed));
   candidates.sort((a,b)=>(kind==='weekly_any_below_100'?1:-1)*(projected(a)-projected(b)));
   for(const t of candidates){addTeam(t);if(kind==='weekly_count_projection')output.rows.at(-1)!.info='Opening Projection '+Number(meta.projection_targets?.[t.id]??payload.openingTargets?.[t.id]).toFixed(2);}
   if(!candidates.length){
    output.note=final?'No Qualifying Teams':'No Teams Projected To Qualify';
    if(!final){const closest=[...rows].sort((a,b)=>(kind==='weekly_any_below_100'?1:-1)*(projected(a)-projected(b)));for(const t of closest.slice(0,3))addTeam(t);}
   }
  }
 }else if(!kind.startsWith('future_')){
  if(['team_total','team_milestone'].includes(kind))addTeam(team(p.teamId??c.team_id));
  else{addTeam(team(c.away_team_id));addTeam(team(c.home_team_id));}
  if(output.rows.length){
   const allFinal=output.rows.every(r=>r.final),sum=(key:'current'|'projected')=>output.rows.reduce((s,r)=>s+(key==='current'?r.current??0:r.projected??r.current??0),0);
   if(kind==='match_total'){
    output.metrics.push({label:allFinal?'Final Total':'Current Total',value:sum('current')});
    if(!allFinal)output.metrics.push({label:'Projected Total',value:sum('projected')});
   }
   if(settled&&['spread','winning_margin'].includes(kind)&&actual!==undefined)output.metrics.push({label:'Winning Margin',value:actual});
  }
 }
 // Historical results use accepted evidence, never the current week's scores.
 if(!output.rows.length&&settled){
  if(['team_total','match_total','team_milestone'].includes(kind)&&actual!==undefined)output.metrics.push({label:kind==='match_total'?'Final Total':'Final Score',value:actual});
  else{
   const evidence=shortEvidence(p.result?.summary??'');
   const scores=evidence.match(/^(.+?)\s+(-?\d+(?:\.\d+)?)\s+vs\.\s+(.+?)\s+(-?\d+(?:\.\d+)?)/);
   if(scores)output.rows.push({name:scores[1],current:Number(scores[2]),final:true},{name:scores[3],current:Number(scores[4]),final:true});
   else if(actual!==undefined&&kind.startsWith('weekly_'))output.metrics.push({label:kind==='weekly_average'?'Final League Average':kind==='weekly_highest_score'?'Highest Score':'Result',value:actual});
   else if(['position_group','matchup_window'].includes(kind)){
    const group=evidence.match(/Home group:\s*(-?[\d.]+).*Away group:\s*(-?[\d.]+)/i);
    if(group)output.rows.push({name:meta.home_team_name??'Home Group',current:Number(group[1]),final:true},{name:meta.away_team_name??'Away Group',current:Number(group[2]),final:true});
    else output.note=evidence;
   }
   else output.note=evidence;
   if(['spread','winning_margin'].includes(kind)&&actual!==undefined)output.metrics.push({label:'Winning Margin',value:actual});
  }
 }
 if(kind==='spread'&&output.rows.length===2&&output.rows.every(r=>numeric(r.current)!==undefined)&&p.line!=null){
  const a=output.rows[0].current!,b=output.rows[1].current!,leader=a>b?0:b>a?1:null;
  if(leader!==null){
   const selectedId=p.teamId??c.team_id,selectedIndex=currentWeek?selectedId===c.away_team_id?0:1:0;
   const handicap=leader===selectedIndex?p.line:-p.line,margin=Math.abs(a-b);
   output.rows[leader].annotation=`${handicap>0?'+':''}${handicap}`;
   output.rows[leader].outcome=`${output.rows.every(r=>r.final)?'Won By':'Leads By'} ${margin.toFixed(2)}`;
   output.metrics=output.metrics.filter(m=>m.label!=='Winning Margin');
  }
 }
 if(!output.rows.length&&!output.metrics.length&&!output.note)output.note=settled?shortEvidence(p.result?.summary??''):'Awaiting Score Update';
 if(settled&&/did not play/i.test(p.result?.summary??''))output.note='Did Not Play';
 return output;
}

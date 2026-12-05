export type WindowPlayer={id:string;name:string;roster:number;lineupIndex:number;kickoff?:string|null;gameState?:string;clockVerified?:boolean;current?:number;projection?:number;liveProjection?:number;taxi?:boolean;headshot?:string;position?:string;nflTeam?:string;opponent?:string;homeAway?:string;seasonAverage?:number|null;gamesPlayed?:number};
export type GameWindow={key:string;scope:'day'|'kickoff';label:string;start:string;kickoffs:string[];away:WindowPlayer[];home:WindowPlayer[]};
const zone='America/New_York';
const dateParts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'});
const dateLabel=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'long',month:'short',day:'numeric'});
const timeLabel=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export function gameWindows(players:WindowPlayer[],awayRoster:number,homeRoster:number):GameWindow[]{
 const groups=new Map<string,GameWindow>();
 for(const player of players){
  const time=Date.parse(player.kickoff??'');
  if(!(player.lineupIndex>=0)||player.taxi||!Number.isFinite(time)||![awayRoster,homeRoster].includes(player.roster)||player.gameState==='bye')continue;
  const date=new Date(time),parts=Object.fromEntries(dateParts.formatToParts(date).map(part=>[part.type,part.value]));
  const afternoon=parts.hour==='16'&&['05','25'].includes(parts.minute);
  const kickoffKey=afternoon?new Date(time-Number(parts.minute)*60000).toISOString():date.toISOString();
  for(const scope of ['day','kickoff'] as const){
   const key=scope==='day'?`day:${parts.year}-${parts.month}-${parts.day}`:`kickoff:${kickoffKey}`;
   const group=groups.get(key)??{key,scope,label:dateLabel.format(date)+(scope==='kickoff'?' · '+(afternoon?'4:05 & 4:25 PM '+parts.timeZoneName:timeLabel.format(date)):''),start:date.toISOString(),kickoffs:[],away:[],home:[]};
   if(date.toISOString()<group.start)group.start=date.toISOString();
   if(!group.kickoffs.includes(date.toISOString()))group.kickoffs.push(date.toISOString());
   const side=player.roster===awayRoster?'away':'home';
   if(!group[side].some(p=>p.id===player.id))group[side].push(player);
   groups.set(key,group);
  }
 }
 return [...groups.values()].filter(group=>group.away.length&&group.home.length)
  .map(group=>({...group,kickoffs:group.kickoffs.sort(),away:group.away.sort((a,b)=>a.id.localeCompare(b.id)),home:group.home.sort((a,b)=>a.id.localeCompare(b.id))}))
  .sort((a,b)=>a.start.localeCompare(b.start)||a.scope.localeCompare(b.scope));
}
export const windowScore=(players:WindowPlayer[])=>players.reduce((sum,p)=>sum+Number(p.current??0),0);
export const windowProjection=(players:WindowPlayer[])=>players.reduce((sum,p)=>sum+Number(p.liveProjection??p.projection??0),0);
export function windowState(window:GameWindow,now=Date.now()):'pregame'|'live'|'final'|'decided'|'unavailable'{
 const all=[...window.away,...window.home];
 if(!all.every(p=>p.clockVerified&&['pre','in','post'].includes(p.gameState??'')&&(p.gameState!=='pre'||Date.parse(p.kickoff??'')>now)))return 'unavailable';
 const awayDone=window.away.every(p=>p.gameState==='post'),homeDone=window.home.every(p=>p.gameState==='post');
 if(awayDone&&homeDone)return 'final';
 if(awayDone&&windowScore(window.home)>windowScore(window.away)||homeDone&&windowScore(window.away)>windowScore(window.home))return 'decided';
 return all.some(p=>p.gameState!=='pre')?'live':'pregame';
}

import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MatchupDetail} from '/src/Markets';
import {matchups} from '/src/model';
import {matchupWindowQuotes} from '/server/window-pricing';
import {InteractionContext,selectionConflict} from '/src/InteractionPreview';
import '/src/styles.css';import '/src/refinements.css';import '/src/brand.css';import '/src/design-cleanup.css';
const m=matchups[0],kickoffs=['2026-12-04T20:00:00Z','2026-12-05T18:00:00Z','2026-12-06T18:00:00Z','2026-12-06T21:05:00Z','2026-12-06T21:25:00Z','2026-12-07T01:20:00Z'];
const players=kickoffs.flatMap((kickoff,index)=>[m.away,m.home].map((team,side)=>({id:`${side}-${index}`,name:`Starting Player ${side}-${index} With A Long Name`,roster:team.roster_id,lineupIndex:index,position:'QB',nflTeam:'SF',opponent:'DAL',homeAway:'away',seasonAverage:18.4,gamesPlayed:10,headshot:'https://sleepercdn.com/content/nfl/players/thumb/4984.jpg',kickoff,gameState:index===0?'post':'pre',clockVerified:true,current:index===0?10:0,projection:12,liveProjection:index===0?10:12})));
players.push({...players[0],id:'bench',name:'Bench Player Must Not Appear',lineupIndex:-1});
document.documentElement.dataset.theme=new URLSearchParams(location.search).get('theme')??'light';
history.replaceState({},'', '/1312126153980391424/matchup/'+m.id);
function Fixture(){
 const [selected,setSelected]=useState<any[]>([]),[version,setVersion]=useState(0),[message,setMessage]=useState('');
 const quotes=matchupWindowQuotes({...m.away,clockVerified:true},{...m.home,clockVerified:true},m.id,players,'2026-12-09T06:00:00Z',p=>p.gameState==='pre'?1:p.gameState==='post'?0:.5)
  .map(q=>({...q,id:q.ui_id,active:true,metadata:{...q.metadata,quote_key:q.ui_id,ui_group:q.ui_group,ui_id:q.ui_id}}));
 (window as any).__boffLive={leagueId:'fixture',board:{market_week:13},book:{valid_until:'2099-01-01',payload:{players,teams:[m.away,m.home],positions:[],week:13}},user:{id:'fixture',teamId:m.away.id},quotes};
 (window as any).__windowPhase=(phase:string)=>{for(const p of players.filter(p=>p.kickoff==='2026-12-06T18:00:00Z')){p.gameState=phase;p.current=phase==='pre'?0:15;p.liveProjection=phase==='post'?15:20;}setVersion(v=>v+1);};
 (window as any).__windowTrailing=()=>{const members=players.filter(p=>p.kickoff==='2026-12-06T18:00:00Z');members[0].gameState='post';members[0].current=10;members[0].liveProjection=10;members[1].gameState='in';members[1].current=11;members[1].liveProjection=15;setVersion(v=>v+1);};
 return <InteractionContext.Provider value={{enabled:true,conflicts:true,selected,explain:setMessage}}><main style={{maxWidth:1180,padding:20,margin:'auto'}} data-version={version}>
  <div aria-label="Selected Window Bets">{selected.length} Selected</div><p role="status">{message}</p>
  <MatchupDetail id={m.id} selected={selected} onPick={pick=>{const conflict=selectionConflict(pick,selected);if(conflict)setMessage(conflict);else setSelected(current=>current.some(p=>p.id===pick.id)?current.filter(p=>p.id!==pick.id):[...current,pick]);}} onInfo={()=>{}} onMatch={()=>{}} onOffer={()=>{}} used={[]}/>
 </main></InteractionContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);

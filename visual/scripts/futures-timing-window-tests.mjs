import assert from 'node:assert/strict';
import {buildFutures} from '../server/dev-futures-pricing.ts';
const input={season:2026,week:2,playoffWeek:5,playoffTeams:2,leagueType:0,divisions:0,medianGame:false,
 rules:{qualification:'head_to_head',firstPick:'disabled'},winners:[],losers:[],
 teams:[1,2,3,4].map(id=>({id:`team-${id}`,roster_id:id,name:`Team ${id}`,manager:`Manager ${id}`,projection:100})),
 weeks:[1,2,3,4].map(week=>({week,final:week===1,matchups:[1,2,3,4].map(id=>({roster_id:id,matchup_id:id<3?1:2,points:week===1?(id%2?110:90):0}))})),
 schedule:[1,2,3,4,5].map(week=>({week,status:'scheduled',date:`2026-12-${String(week+1).padStart(2,'0')}`}))};
const {quotes,evidence}=buildFutures(input);
assert.equal(evidence.clinch,null);assert.equal(evidence.elimination,null);
const timing=quotes.filter(q=>q.kind==='future_first_clinch'||q.kind==='future_first_elimination');
assert.equal(timing.length,4);
assert(timing.every(q=>q.metadata.cutoff==='2026-12-06T04:00:00.000Z'),'Timing markets must remain available past the next pre-game cutoff');
assert(timing.every(q=>!q.metadata.result&&!q.metadata.close_reason),'Simulated extremes alone must not confirm or close a first-event market');
const resolved=buildFutures({...input,week:5,weeks:input.weeks.map(w=>({...w,final:true,matchups:w.matchups.map(row=>({...row,points:row.roster_id%2?110:90}))}))}).quotes.filter(q=>q.kind==='future_first_clinch'||q.kind==='future_first_elimination');
assert.equal(resolved.length,4);assert(resolved.every(q=>/^Week 3 · Team /.test(q.metadata.result)),'Confirmed outcomes must retain the actual week and teams');
console.log('PASS: unresolved first-event futures use the official-bracket horizon, not the next pre-game cutoff; simulation extremes do not masquerade as confirmed outcomes.');

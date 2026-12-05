import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {gameWindows,windowState,windowScore} from '../visual/src/gameWindows.ts';
import {matchupWindowQuotes} from '../visual/server/window-pricing.ts';
import {settleLeg} from '../visual/server/settlement.ts';
import {settleDevWeeks} from '../visual/server/dev-results.ts';
const realNow=Date.now;Date.now=()=>Date.parse('2026-12-01T12:00:00Z');
const kickoffs=['2026-12-02T18:00:00Z','2026-12-04T01:15:00Z','2026-12-04T20:00:00Z','2026-12-05T18:00:00Z','2026-12-06T18:00:00Z','2026-12-06T21:05:00Z','2026-12-06T21:25:00Z','2026-12-07T01:20:00Z','2026-12-08T01:15:00Z'];
const players=kickoffs.flatMap((kickoff,i)=>[1,2].map(roster=>({id:`${roster}-${i}`,name:`Player ${roster}-${i}`,roster,lineupIndex:i,kickoff,gameState:'pre',clockVerified:true,current:0,projection:10+roster,liveProjection:10+roster})));
players.push({...players[0],id:'bench',lineupIndex:-1,projection:999}, {...players[0],id:'taxi',taxi:true});
let quotes,windows;
try{
 windows=gameWindows(players,1,2);
 assert.equal(windows.filter(w=>w.scope==='day').length,6);
 assert.equal(windows.filter(w=>w.scope==='kickoff').length,9);
 assert(windows.find(w=>w.key==='day:2026-12-03').label.startsWith('Thursday'));
 const sunday=windows.find(w=>w.key==='day:2026-12-06');assert.equal(sunday.away.length,4);
 assert(sunday.away.some(p=>p.kickoff==='2026-12-07T01:20:00Z'),'Sunday night belongs to Sunday in Eastern time');
 assert(!windows.some(w=>[...w.away,...w.home].some(p=>['bench','taxi'].includes(p.id))));
 const away={id:'away',name:'Away Team',roster_id:1,clockVerified:true},home={id:'home',name:'Home Team',roster_id:2,clockVerified:true};
 quotes=matchupWindowQuotes(away,home,'1',players,'2026-12-09T06:00:00Z',()=>1);
 assert.equal(quotes.length,windows.length*2);
 assert(quotes.every(q=>q.line===null&&Number.isFinite(q.odds)&&q.metadata.away_player_ids.length&&q.metadata.home_player_ids.length));
 const day=quotes.find(q=>q.metadata.window_key===sunday.key&&q.side==='home');assert(day.odds<0);
 assert.equal(day.metadata.cutoff,'2026-12-06T18:00:00.000Z');
 assert.equal(day.home_projection,48);assert.equal(day.away_projection,44);
 const after=structuredClone(players);for(const p of after.filter(p=>p.kickoff===kickoffs[4])){p.gameState='post';p.current=10;p.liveProjection=10;}
 const live=matchupWindowQuotes(away,home,'1',after,'2026-12-09T06:00:00Z',p=>p.gameState==='post'?0:1).find(q=>q.metadata.window_key===sunday.key);
 assert(live.metadata.live);assert.equal(live.metadata.cutoff,'2026-12-06T21:05:00.000Z');
 const overtime=structuredClone(players.filter(p=>p.kickoff===kickoffs[0]));for(const p of overtime){p.gameState='in';p.current=5;p.liveProjection=6;}
 assert(matchupWindowQuotes(away,home,'1',overtime,'2026-12-09T06:00:00Z',()=>.01).every(q=>q.metadata.cutoff==='2026-12-09T06:00:00.000Z'),'No arbitrary game-duration cutoff');
 const finished=structuredClone(overtime);for(const p of finished){p.gameState='post';p.liveProjection=p.current;}
 assert(matchupWindowQuotes(away,home,'1',finished,'2026-12-09T06:00:00Z',()=>0).every(q=>q.metadata.close_reason==='Window Finished'));
 const stale=structuredClone(overtime);stale[0].clockVerified=false;assert.equal(windowState(gameWindows(stale,1,2)[0]),'unavailable');
 assert.equal(windowState(windows[0],Date.parse('2027-01-01')),'unavailable','Pregame state cannot survive past kickoff without confirmation');
 const swapped=players.filter(p=>p.id!=='1-4');swapped.push({...players.find(p=>p.id==='1-4'),id:'replacement'});
 assert.notEqual(matchupWindowQuotes(away,home,'1',swapped,'2026-12-09T06:00:00Z',()=>1).find(q=>q.metadata.window_key===sunday.key).ui_group,day.ui_group,'Roster changes create a new contract');
 const dst=gameWindows([1,2].flatMap(roster=>['2030-11-03T05:00:00Z','2030-11-03T06:00:00Z'].map((kickoff,i)=>({...players[0],id:`dst-${roster}-${i}`,roster,kickoff}))),1,2);
 assert.equal(dst.filter(w=>w.scope==='kickoff').length,2);assert.notEqual(dst[1].label,dst[2].label);
 const accepted={id:'leg',accepted_line:null,settlement_context:{kind:'matchup_window',side:'away',home_team_id:'home',away_team_id:'away',team_id:'away',metadata:{home_player_ids:['h'],away_player_ids:['a','dnp'],window_label:'Sunday · 1 PM',home_team_name:'Home Team',away_team_name:'Away Team'}}};
 const result={final:false,teams:{},players:{a:{played:true,points:20,final:true},dnp:{played:false,points:0,final:true},h:{played:true,points:15,final:false}}};
 assert.equal(settleLeg(accepted,result).status,'OPEN');result.players.h.final=true;
 assert.equal(settleLeg(accepted,result).status,'WON','Window settles without unrelated Monday games');
 assert(settleLeg(accepted,result).evidence.includes('Away Team 20.00'));
 result.players.h.points=20;assert.equal(settleLeg(accepted,result).status,'PUSH');
 delete result.players.dnp;assert.equal(settleLeg(accepted,result).status,'OPEN','Missing players cannot be guessed as zero');
 assert.equal(await fs.readFile('api/_lib/settlement.ts','utf8'),await fs.readFile('visual/server/settlement.ts','utf8'));
}finally{Date.now=realNow;}

const canceledOutcomes=[];
const canceledTicket={id:'canceled',market_week:13,ticket_legs:[{id:'canceled-leg',status:'OPEN',accepted_line:null,settlement_context:{kind:'matchup_window',side:'home',team_id:'h',home_team_id:'h',away_team_id:'a',metadata:{home_player_ids:['p'],away_player_ids:['q'],window_label:'Canceled Window'}}}]};
const cancelDb=async(path,method,body)=>{
 if(path==='rpc/dev_weekly_settlement_candidates')return [canceledTicket];
 if(path.startsWith('league_result_weeks'))return [];
 if(path.startsWith('teams?'))return [{id:'h',roster_id:1,team_name:'Home'},{id:'a',roster_id:2,team_name:'Away'}];
 if(path.startsWith('sportsbook_boards?'))return [{market_week:13,closes_at:'2099-01-01'}];
 if(path==='rpc/settle_dev_ticket'){canceledOutcomes.push(body);return {status:'PUSH'};}
 throw Error('Unexpected fixture request '+path);
};
const cancelRead=async(url)=>{
 if(url.includes('/matchups/'))return [{roster_id:1,points:0,players:['p'],starters:['p'],players_points:{p:0}},{roster_id:2,points:0,players:['q'],starters:['q'],players_points:{q:0}}];
 if(url.includes('/projections/'))return [{player_id:'p',team:'A'},{player_id:'q',team:'B'}];
 if(url.includes('/stats/'))return [];
 if(url.includes('/scores/'))return [{week:13,season:2026,status:'canceled',metadata:{home_team:'A',away_team:'B'}}];
 return {scoring_settings:{}};
};
assert.equal(await settleDevWeeks(cancelDb,{week:13,season:2026},[{week:13,status:'canceled'}],cancelRead),1);
assert.equal(canceledOutcomes[0].p_results[0].status,'PUSH','Officially canceled games finish at zero instead of staying open');

const db=new PGlite(),q=async(sql,args=[])=>(await db.query(sql,args)).rows;
const league=randomUUID(),ticket=randomUUID(),home=randomUUID(),away=randomUUID();
try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema sportsbook_private;create schema boff_dev_internal;
 create function public.application_environment_identity() returns jsonb language sql as $$select '{"project_ref":"whlcnlacueweaqpsupqs"}'::jsonb$$;
 create table public.sportsbook_markets(id uuid,kind text,matchup_key text,team_id uuid,home_team_id uuid,away_team_id uuid,side text,line numeric,metadata jsonb,constraint sportsbook_markets_kind_check check(kind in('moneyline','position_group','player_points','player_h2h','player_milestone')));
 create table public.tickets(id uuid,league_id uuid,nfl_season int,market_week int,status text,ticket_type text);
 create table public.ticket_legs(id uuid,ticket_id uuid,status text,settlement_context jsonb,market_type text,market_quote_id uuid);
 create table public.teams(id uuid,league_id uuid);
 create table public.leagues(id uuid,nfl_season int);
 create table public.sportsbook_boards(id uuid,nfl_season int,market_week int);
 create table public.dev_current_book(league_id uuid,board_id uuid,payload jsonb,valid_until timestamptz,last_error text);
 create table public.ticket_score_observations(league_id uuid,nfl_season int,market_week int,fetched_at timestamptz,cadence_minutes int,payload jsonb);
 create function sportsbook_private.is_member(uuid) returns boolean language sql as $$select coalesce(current_setting('test.member',true),'yes')<>'no'$$;
 create function sportsbook_private.more_special_conflict(public.sportsbook_markets,public.sportsbook_markets) returns boolean language sql as $$select false$$;
 create function boff_dev_internal.email_matchup_context(p_league uuid,p_season int,p_week int,p_context jsonb,p_live boolean) returns jsonb language plpgsql as $$BEGIN RETURN jsonb_build_object('teams','whole-matchup-scores');END$$;
 create function boff_dev_internal.email_leg_result(p_league uuid,p_season int,p_week int,p_context jsonb,p_actual numeric) returns jsonb language plpgsql as $$BEGIN RETURN jsonb_build_object('value',p_actual);END$$;
 create function public.publish_dev_book(uuid,jsonb) returns jsonb language plpgsql as $$declare x text;begin x:='position_group';return $2;end$$;
 create function boff_dev_internal.weekly_quote_close_reason(payload jsonb,q jsonb) returns text language plpgsql immutable as $$BEGIN RETURN NULL;END$$;`);
 await db.exec(await fs.readFile('scripts/fixtures/window-contract-before.sql','utf8'));
 const migration=await fs.readFile('visual/server/matchup-game-windows.sql','utf8');await db.exec(migration);await db.exec(migration);
 assert.equal((await q("select boff_dev_internal.email_matchup_context($1,2030,1,'{\"kind\":\"matchup_window\"}',false) r",[league]))[0].r,null,'Emails cannot substitute the full matchup score');
 assert.equal((await q("select boff_dev_internal.email_leg_result($1,2030,1,'{\"kind\":\"matchup_window\"}',5) r",[league]))[0].r,null,'Final window scores use their saved evidence');
 const context=(kind,ids)=>({kind,team_id:home,home_team_id:home,away_team_id:away,side:'home',metadata:{window_key:'day:2030-01-06',window_scope:'day',home_player_ids:[ids[0]],away_player_ids:[ids[1]],cutoff_at:'2030-01-07T01:00:00Z'}});
 const a=context('matchup_window',['p','q']),b=context('matchup_window',['r','s']);
 const conflict=async(a,b)=>(await q('select sportsbook_private.matchup_window_conflict($1,$2) r',[a,b]))[0].r;
 assert.equal(await conflict(a,b),false);assert.equal(await conflict(a,a),true);
 assert.equal(await conflict(a,{...a,kind:'player_points',metadata:{player_id:'q'}}),true);
 assert.equal(await conflict(a,{...a,kind:'player_points',metadata:{player_id:'unrelated'}}),false);
 assert.equal(await conflict(a,{...a,kind:'moneyline'}),true);
 assert.equal(await conflict(a,{...a,kind:'weekly_high',home_team_id:null,away_team_id:null}),true);
 await q("insert into sportsbook_markets(id,kind) values($1,'matchup_window')",[randomUUID()]);
 await db.exec('create trigger validate_extra_leg before insert on ticket_legs for each row execute function sportsbook_private.validate_extra_leg()');
 await q("insert into tickets values($1,$2,2030,1,'OPEN','parlay')",[ticket,league]);
 await q("insert into ticket_legs(id,ticket_id,status,settlement_context) values($1,$2,'OPEN',$3)",[randomUUID(),ticket,a]);
 await q("insert into ticket_legs(id,ticket_id,status,settlement_context) values($1,$2,'OPEN',$3)",[randomUUID(),ticket,b]);
 await assert.rejects(q("insert into ticket_legs(id,ticket_id,status,settlement_context) values($1,$2,'OPEN',$3)",[randomUUID(),ticket,a]),/share scoring players/);
 assert.equal((await q('select market_type from ticket_legs limit 1'))[0].market_type,'Game Window');
 await assert.rejects(q("insert into ticket_legs(id,ticket_id,status,settlement_context) values($1,$2,'OPEN',$3)",[randomUUID(),randomUUID(),{...a,metadata:{...a.metadata,cutoff_at:'2000-01-01'}}]),/closed/);
 const payload={teams:[{id:home,roster_id:1,clockVerified:true},{id:away,roster_id:2,clockVerified:true}],players:[{id:'p',roster:1,lineupIndex:0,kickoff:'2030-01-06T18:00:00Z',clockVerified:true,gameState:'pre',current:0},{id:'q',roster:2,lineupIndex:0,kickoff:'2030-01-06T18:00:00Z',clockVerified:true,gameState:'pre',current:0}]};
 const close=async(payload)=>(await q('select boff_dev_internal.weekly_quote_close_reason($1,$2) r',[payload,a]))[0].r;
 assert.equal(await close(payload),null);
 const done=structuredClone(payload);done.players.forEach(p=>{p.gameState='post';p.current=10;});assert.equal(await close(done),'Window Finished');
 const changed=structuredClone(payload);changed.players[0].lineupIndex=-1;assert.equal(await close(changed),'Window Players Or Game State Changed');
 const bad=structuredClone(payload);bad.players[0].clockVerified=false;assert.equal(await close(bad),'Window Players Or Game State Changed');
 await db.exec('create trigger compact_progress before insert on ticket_score_observations for each row execute function sportsbook_private.compact_shared_progress()');
 await q('insert into teams values($1,$2),($3,$2)',[home,league,away]);
 await q("insert into ticket_score_observations values($1,2030,1,now(),1,$2)",[league,{teams:{[home]:10,[away]:9},players:{p:10,q:9,r:0,s:0,unrelated:999}}]);
 const stored=(await q('select payload from ticket_score_observations'))[0].payload;assert.deepEqual(stored.players,{p:10,q:9,r:0,s:0});
 const progress=(await q('select account_score_progress($1,$2::uuid[]) r',[league,[ticket]]))[0].r;assert.deepEqual(progress[0].payload.players,stored.players);
 await db.exec("set test.member='no'");await assert.rejects(q('select account_score_progress($1,$2::uuid[])',[league,[ticket]]),/League access/);
 console.log('PASS: schedule-driven day/kickoff windows, Eastern dates and DST, starters only, live repricing and cutoff fencing, immutable player sets, ties/DNP/early settlement, SQL acceptance/overlap guards, private bounded progress and repeat-safe migration. No hosted bets.');
}catch(error){console.error({message:error.message,query:error.query,where:error.where});process.exitCode=1;}finally{await db.close();}

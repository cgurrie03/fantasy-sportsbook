import assert from 'node:assert/strict';
import {buildDevBook} from '../server/dev-pricing.ts';
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs/promises';
const now=Date.now(),past=new Date(now-86400000).toISOString(),future=new Date(now+3600000).toISOString();
const ids=[1,2,3,4].map(n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`);
const projections=[1,2,3,4].flatMap(n=>['QB','RB'].map((pos,i)=>({player_id:`${n}-${i}`,team:n===2&&i===0?'B':'A',date:past,stats:{gp:1,pts:i===0?20:10},player:{first_name:`Player${n}`,last_name:pos,position:pos}})));
const rosters=[1,2,3,4].map(n=>({roster_id:n,owner_id:String(n),players:[`${n}-0`,`${n}-1`],settings:{}}));
const matchups=[1,2,3,4].map((n,i)=>({roster_id:n,matchup_id:n<=2?1:2,starters:[`${n}-0`,`${n}-1`],points:[129.62,146,154.38,164.56][i],players_points:{[`${n}-0`]:60,[`${n}-1`]:69.62}}));
const games=[{week:12,season:2026,start_time:Date.parse(past),status:'complete',metadata:{home_team:'A',away_team:'X'}},{week:12,season:2026,start_time:Date.parse(future),status:'pre_game',metadata:{home_team:'B',away_team:'Y'}}];
const fixture={league:{name:'Test League',scoring_settings:{pts:1},roster_positions:['QB','RB','BN'],settings:{playoff_week_start:15}},rosters,matchups,projections,games};
async function build(change=()=>{}){const f=structuredClone(fixture);change(f);return buildDevBook(ids.map((id,i)=>({id,roster_id:i+1})),12,1,undefined,async url=>{
 if(url.endsWith('/state/nfl'))return {season:'2026',week:12};
 if(url.includes('/projections/'))return f.projections;if(url.includes('/stats/'))return [];
 if(url.includes('/scores/'))return f.games;if(url.endsWith('/rosters'))return f.rosters;
 if(url.endsWith('/users'))return rosters.map(r=>({user_id:r.owner_id,display_name:`Team ${r.owner_id}`}));
 if(url.includes('/matchups/'))return f.matchups;return f.league;
 });}
const book=await build();
assert.equal(book.payload.teams[0].remainingDeviation,0);assert.equal(book.payload.teams[0].finished,true);
assert.ok(book.payload.teams[1].remainingDeviation>0);assert.equal(book.payload.teams[1].remainingPlayers,1);
assert.ok(book.quotes.filter(q=>q.matchup_key==='2').every(q=>q.metadata.close_reason==='Matchup Finished'));
assert.ok(book.quotes.filter(q=>q.matchup_key==='1'&&q.kind==='moneyline').every(q=>q.metadata.close_reason==='Finished Team Already Trailing'));
assert.ok(book.quotes.filter(q=>q.kind==='team_total'&&q.team_id===ids[0]).every(q=>q.metadata.close_reason==='Team Finished'));
assert.ok(book.quotes.filter(q=>q.matchup_key==='1'&&q.kind==='spread'&&!q.metadata.alternate).every(q=>!q.metadata.close_reason));
const closeGame=await build(f=>f.matchups[1].points=110);
assert.ok(closeGame.quotes.filter(q=>q.matchup_key==='1'&&q.kind==='moneyline').every(q=>!q.metadata.close_reason));
const final=await build(f=>f.games[1].status='complete');assert.ok(final.quotes.every(q=>q.metadata.close_reason==='Matchup Finished'));
await assert.rejects(()=>build(f=>f.games[1].status='unknown'),/pricing_lineup_incomplete/);
assert.ok(book.quotes.every(q=>Number.isFinite(q.odds)));
// A fresh pregame comparison has more uncertainty than just the last player.
const pre=await build(f=>{for(const g of f.games){g.status='pre_game';g.start_time=Date.parse(future);}for(const m of f.matchups)m.points=0;});
assert.ok(pre.payload.teams[0].remainingDeviation>book.payload.teams[1].remainingDeviation);
const db=new PGlite();
try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA boff_dev_internal;
 CREATE FUNCTION public.publish_dev_book(p_league uuid,p_book jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$DECLARE h text;BEGIN h:=md5((p_book->'quotes')::text);RETURN p_book;END$$;
 CREATE TABLE public.sportsbook_markets(id uuid,board_id uuid,kind text,team_id uuid,away_team_id uuid,home_team_id uuid);
 CREATE TABLE public.dev_current_book(board_id uuid,payload jsonb);
 CREATE TABLE public.ticket_legs(market_quote_id uuid,settlement_context jsonb);`);
 await db.exec(await fs.readFile('visual/server/live-team-market-closure.sql','utf8'));
 const guarded=(await db.query('SELECT public.publish_dev_book($1,$2) b',[ids[0],book])).rows[0].b;
 assert.ok(guarded.quotes.filter(q=>q.matchup_key==='2').every(q=>q.metadata.close_reason==='Matchup Finished'));
 const ml=book.quotes.find(q=>q.matchup_key==='1'&&q.kind==='moneyline');
 assert.equal((await db.query('SELECT boff_dev_internal.weekly_quote_close_reason($1,$2) reason',[book.payload,ml])).rows[0].reason,'Finished Team Already Trailing');
 assert.equal((await db.query('SELECT boff_dev_internal.weekly_quote_close_reason($1,$2) reason',[closeGame.payload,ml])).rows[0].reason,null);
 const incomplete=structuredClone(book.payload);incomplete.players=incomplete.players.filter(p=>p.id!=='1-0');
 assert.equal((await db.query('SELECT boff_dev_internal.weekly_quote_close_reason($1,$2) reason',[incomplete,ml])).rows[0].reason,'Game State Unavailable');
 await db.query('INSERT INTO dev_current_book VALUES($1,$2)',[ids[0],book.payload]);
 await db.query('INSERT INTO sportsbook_markets VALUES($1,$1,$2,$3,$3,$4)',[ids[0],'moneyline',ids[0],ids[1]]);
 await db.exec('CREATE TRIGGER enforce_game_state BEFORE INSERT ON ticket_legs FOR EACH ROW EXECUTE FUNCTION boff_dev_internal.check_player_quote_cutoff()');
 await assert.rejects(()=>db.query("INSERT INTO ticket_legs VALUES($1,'{}')",[ids[0]]),/Market closed/);
 await db.query('UPDATE dev_current_book SET payload=$1',[closeGame.payload]);await db.query("INSERT INTO ticket_legs VALUES($1,'{}')",[ids[0]]);
 await assert.rejects(()=>db.query(`INSERT INTO ticket_legs VALUES($1,'{"metadata":{"cutoff":"2000-01-01T00:00:00Z"}}')`,[ids[0]]),/cutoff/);
 console.log('PASS: completed matchups and finished-team totals close; already-trailing finished-team ML closes; only remaining players contribute uncertainty; competitive live lines remain; missing states and stale/direct acceptance are blocked.');
}finally{await db.close();}

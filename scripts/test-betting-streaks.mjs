import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite(),q=async(s,a=[])=>(await db.query(s,a)).rows;
const league='11111111-1111-4111-8111-111111111111',user='22222222-2222-4222-8222-222222222222',co='33333333-3333-4333-8333-333333333333';
try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA boff_dev_internal;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz);
 CREATE TABLE public.leagues(id uuid PRIMARY KEY,sleeper_league_id text);
 CREATE TABLE public.teams(id uuid PRIMARY KEY);
 CREATE TABLE public.user_wallets(id uuid PRIMARY KEY,league_id uuid,user_id uuid,team_id uuid,status text);
 CREATE TABLE public.tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),league_id uuid,user_wallet_id uuid);
 CREATE TABLE public.sportsbook_boards(id uuid PRIMARY KEY,league_id uuid,nfl_season integer,market_week integer,status text,board_type text);
 CREATE TABLE public.dev_current_book(league_id uuid,board_id uuid);
 CREATE TABLE public.dev_live_cache(key text,payload jsonb);
 CREATE TABLE boff_dev_internal.participant_links(league_id uuid,user_id uuid);`);
 await q('insert into leagues values($1::uuid,$1::text)',[league]);await q('insert into teams values($1)',[league]);
 for(const u of [user,co]){await q('insert into auth.users values($1,now())',[u]);await q("insert into user_wallets values($1,$2,$1,$2,'approved')",[u,league]);await q('insert into boff_dev_internal.participant_links values($1,$2)',[league,u]);}
 await q("insert into sportsbook_boards values($1,$1,2026,1,'published','weekly')",[league]);await q('insert into dev_current_book values($1,$1)',[league]);
 const sql=await fs.readFile('visual/server/betting-streaks.sql','utf8');await db.exec(sql.slice(0,sql.indexOf('-- Keep the proven'))+'COMMIT;');
 const week=async(n,season=2026)=>q('update sportsbook_boards set market_week=$1,nfl_season=$2',[n,season]);
 const bet=async(u=user)=>q('insert into tickets(league_id,user_wallet_id) values($1,$2)',[league,u]);
 const streak=async(u=user,n=12,season=2026)=>(await q('select boff_dev_internal.betting_streak_value($1,$2,$3,$4) n',[league,u,season,n]))[0].n;
 for(let n=1;n<=10;n++){await week(n);await bet();await bet();assert.equal(await streak(user,n),n);}
 const awards=await q('select milestone,percent from boff_dev_internal.betting_streak_awards order by milestone');assert.deepEqual(awards.map(a=>[a.milestone,Number(a.percent)]),[[3,10],[5,15],[7,20],[10,25]]);
 assert.equal((await q('select count(*)::int n from boff_dev_internal.betting_streak_weeks'))[0].n,10);
 await bet(co);assert.equal(await streak(co,10),1,'Co-manager has a separate streak');
 await week(12);assert.equal(await streak(user,12),0,'Missing a week resets visibility');await bet();assert.equal(await streak(user,12),1);
 await db.exec('BEGIN');
 const finalBoard='44444444-4444-4444-8444-444444444444';
 await q("insert into sportsbook_boards values($1,$2,2026,13,'published','weekly')",[finalBoard,league]);
 await q('update dev_current_book set board_id=$1',[finalBoard]);
 await week(1,2027);await bet();assert.equal(await streak(user,1,2027),1,'Missing the final active week cannot carry across offseason');
 await db.exec('ROLLBACK');
 await week(1,2027);await bet();assert.equal(await streak(user,1,2027),2,'Offseason carries final active-week activity');
 await week(3,2027);await bet();assert.equal(await streak(user,3,2027),1,'Missing the first next-season week resets');
 await db.exec('BEGIN');await week(4,2027);await bet();assert.equal(await streak(user,4,2027),2);await db.exec('ROLLBACK');assert.equal(await streak(user,3,2027),1,'Failed transaction does not advance activity');
 await q("insert into dev_live_cache values($1,$2)",['league:'+league,{metadata:{settings:{playoffWeekStart:15,playoffTeams:7,roundType:0}}}]);
 await week(18,2027);await bet();assert.equal(await streak(user,18,2027),0,'No qualification after league playoffs');
 console.log('PASS: once per week, 3/5/7/10 awards, co-manager isolation, missed-week reset, offseason pause, transaction rollback and source-configured season end. Pure SQL fixture; no hosted writes.');
}finally{await db.close();}

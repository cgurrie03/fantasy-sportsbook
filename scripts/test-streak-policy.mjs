import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite(),q=async(s,a=[])=>(await db.query(s,a)).rows;
const league='11111111-1111-4111-8111-111111111111',user='22222222-2222-4222-8222-222222222222';
try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA boff_dev_internal;CREATE SCHEMA sportsbook_private;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.user',true),'')::uuid$$;
 CREATE FUNCTION sportsbook_private.is_platform_owner() RETURNS boolean LANGUAGE sql AS $$SELECT coalesce(current_setting('test.owner',true),'false')='true'$$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz);
 CREATE TABLE leagues(id uuid PRIMARY KEY,sleeper_league_id text);CREATE TABLE teams(id uuid PRIMARY KEY);
 CREATE TABLE user_wallets(id uuid PRIMARY KEY,league_id uuid,user_id uuid,team_id uuid,status text);
 CREATE TABLE tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),league_id uuid,user_wallet_id uuid);
 CREATE TABLE sportsbook_boards(id uuid PRIMARY KEY,league_id uuid,nfl_season integer,market_week integer,status text,board_type text);
 CREATE TABLE dev_current_book(league_id uuid,board_id uuid);CREATE TABLE dev_live_cache(key text,payload jsonb);
 CREATE TABLE boff_dev_internal.participant_links(league_id uuid,user_id uuid);
 CREATE FUNCTION public.list_dev_fantasy_rewards(uuid,uuid[]) RETURNS jsonb LANGUAGE sql AS $$SELECT '[]'::jsonb$$;
 CREATE FUNCTION public.dev_notification_candidates(p_league uuid) RETURNS jsonb LANGUAGE sql AS $$
 WITH r AS(SELECT p_league league_id,auth.uid() user_id,2026 nfl_season)
 SELECT coalesce(jsonb_agg(e),'[]') FROM r CROSS JOIN LATERAL (
 SELECT 'reward','reward:'||a.id,jsonb_build_object('Week',1) details FROM (SELECT null::uuid id) a WHERE false
 ) e(kind,key,details)$$;`);
 await q('insert into leagues values($1::uuid,$1::text)',[league]);await q('insert into teams values($1)',[league]);
 await q('insert into auth.users values($1,now())',[user]);await q("insert into user_wallets values($1,$2,$1,$2,'approved')",[user,league]);await q('insert into boff_dev_internal.participant_links values($1,$2)',[league,user]);
 await q("insert into sportsbook_boards values($1,$1,2026,1,'published','weekly')",[league]);await q('insert into dev_current_book values($1,$1)',[league]);
 const base=await fs.readFile('visual/server/betting-streaks.sql','utf8');await db.exec(base.slice(0,base.indexOf('-- Keep the proven'))+'COMMIT;');
 await db.exec(await fs.readFile('visual/server/betting-streak-policy.sql','utf8'));
 await assert.rejects(()=>q('select dev_betting_streak_policy()'),/sign-in/);
 await q("select set_config('test.user',$1,false)",[user]);
 const initial=(await q('select dev_betting_streak_policy() p'))[0].p;assert.equal(initial.rules.milestones.length,4);
 const rules={enabled:true,expirationDays:7,milestones:[{weeks:2,percent:35}]};
 await assert.rejects(()=>q('select dev_betting_streak_policy($1,1)',[rules]),/owner/);
 await db.exec("select set_config('test.owner','true',false)");
 await q('select dev_betting_streak_policy($1,1)',[rules]);
 await assert.rejects(()=>q('select dev_betting_streak_policy($1,1)',[rules]),/changed/);
 await assert.rejects(()=>q('select dev_betting_streak_policy($1,2)',[{...rules,milestones:[{weeks:2,percent:35},{weeks:2,percent:50}]}]),/unique/);
 await assert.rejects(()=>q('select dev_betting_streak_policy($1,2)',[{...rules,milestones:[{weeks:2,percent:101}]}]),/Invalid/);
 for(let week=1;week<=2;week++){await q('update sportsbook_boards set market_week=$1',[week]);await q('insert into tickets(league_id,user_wallet_id) values($1,$2)',[league,user]);}
 const awards=await q('select milestone,percent,expires_at from boff_dev_internal.betting_streak_awards');assert.equal(awards.length,1);assert.equal(Number(awards[0].percent),35);
 assert.ok(Math.abs(new Date(awards[0].expires_at)-Date.now()-7*86400000)<10000);
 const notices=(await q('select dev_notification_candidates($1) n',[league]))[0].n;assert.equal(notices[0].kind,'reward');assert.match(notices[0].details.Achievement,/2-Week Betting Streak/);
 await q('select dev_betting_streak_policy($1,2)',[{...rules,enabled:false}]);
 assert.equal(Number((await q('select percent from boff_dev_internal.betting_streak_awards'))[0].percent),35,'Existing awards are immutable across policy edits');
 assert.equal((await q('select count(*)::int n from boff_dev_internal.betting_streak_policy_history'))[0].n,3);
 console.log('PASS: verified-owner authorization, revision conflicts, validation, custom milestones, expiration, preserved awards, audit history and reward notification candidates.');
}finally{await db.close();}

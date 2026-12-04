import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite(),q=async(sql,args=[])=>(await db.query(sql,args)).rows;
const league=randomUUID(),board=randomUUID(),user=randomUUID(),ticket=randomUUID();
try{
 await db.exec(`create schema auth;create schema boff_dev_internal;create schema sportsbook_private;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.user',true),'')::uuid$$;
 create function sportsbook_private.is_platform_owner() returns boolean language sql as $$select current_setting('request.owner',true)='yes'$$;
 create function sportsbook_private.is_member(uuid) returns boolean language sql as $$select true$$;
 create table auth.users(id uuid,email text);
 create table public.sportsbook_boards(id uuid,league_id uuid,status text,opens_at timestamptz,closes_at timestamptz,market_week int,nfl_season int,revision int,content_version int);
 create table public.dev_current_book(board_id uuid,league_id uuid,payload jsonb,valid_until timestamptz,last_error text,source_hash text,offer_schedule_hash text);
 create table public.sportsbook_markets(id uuid,board_id uuid,kind text,side text,line numeric,odds numeric,label text,subject text,matchup_key text,metadata jsonb,active boolean default true,market_state text default 'open',suspension_reason text,boost_pct numeric default 0);
 create table boff_dev_internal.weekly_offer_claims(league_id uuid,season int,week int,slot text,user_id uuid,ticket_id uuid,percent numeric,unique(league_id,season,week,slot,user_id));
 create table boff_dev_internal.weekly_offer_cache(input_version text);
 create function boff_dev_internal.cached_weekly_offer_options(uuid,uuid,text) returns jsonb language sql as $$select boff_dev_internal.weekly_offer_options($2)$$;
 ` .replace(/create function boff_dev_internal.cached_weekly_offer_options[\s\S]*$/,''));
 await db.exec(await fs.readFile('visual/server/weekly-offer-variety.sql','utf8'));
 await db.exec(`create function boff_dev_internal.cached_weekly_offer_options(uuid,uuid,text) returns jsonb language sql as $$select boff_dev_internal.weekly_offer_options($2)$$;
 create table boff_dev_internal.participant_links(league_id uuid,user_id uuid,display_name text);
 create table boff_dev_internal.notification_capture(league_id uuid,user_id uuid,event_key text,kind text,subject text,created_at timestamptz,html text);
 create table sportsbook_private.communication_deliveries(league_id uuid,user_id uuid,event_key text,status text,attempts int,last_error text,sent_at timestamptz);
 create table public.outbound_emails(id uuid,league_id uuid,ticket_id uuid,kind text,recipient text,status text,attempts int,last_error text,sent_at timestamptz,terminal_at timestamptz,created_at timestamptz,staff_user_id uuid,routine_context jsonb);
 create table sportsbook_private.development_mail_captures(email_id uuid,payload jsonb,created_at timestamptz);`);
 await db.exec(await fs.readFile('visual/server/email-delivery-review.sql','utf8'));
 await q(`insert into sportsbook_boards values($1,$2,'published',now()-interval '1 hour',now()+interval '7 days',13,2026,1,1)`,[board,league]);
 const payload={firstGame:new Date(Date.now()+86400000).toISOString(),teams:[],players:[]};
 await q(`insert into dev_current_book values($1,$2,$3,now()+interval '1 hour',null,'source','schedule')`,[board,league,payload]);
 const add=async(kind,side,line,odds,matchup,extra={})=>{const id=randomUUID();await q(`insert into sportsbook_markets(id,board_id,kind,side,line,odds,label,subject,matchup_key,metadata) values($1,$2,$3,$4,$5,$6,$3,$1::uuid::text,$7,$8)`,[id,board,kind,side,line,odds,matchup,{cutoff:new Date(Date.now()+86400000).toISOString(),live:false,...extra}]);return id;};
 for(let i=1;i<=6;i++){
  for(const [kind,side,line,odds] of [['moneyline','home',null,-150],['moneyline','away',null,130],['spread','home',-5.5,-110],['spread','away',5.5,-110],['match_total','over',260.5,-110],['match_total','under',260.5,-110],['player_h2h','home',null,140],['player_h2h','away',null,-160],['player_milestone','at_least',10,-120]])await add(kind,side,line,odds,String(i));
 }
 const banned=[await add('player_milestone','over',10,-1500,'7'),await add('player_h2h','home',null,120,'8',{cutoff:new Date(Date.now()-60000).toISOString()}),await add('player_milestone','over',10,150,'9',{live:true})];
 for(const week of [12,13,14]){
  await q('update sportsbook_boards set market_week=$1',[week]);
  const options=(await q('select boff_dev_internal.weekly_offer_options($1) r',[board]))[0].r;
  assert.equal(options.length,4);
  assert.equal(new Set(options.map(o=>o.title)).size,4);
  for(const offer of options){
   assert(new Date(offer.deadline)>new Date());
   if(offer.slot==='duels')continue;
   assert.equal(offer.picks.length,2);
   assert.equal(new Set(offer.picks.map(p=>p.matchup)).size,2);
   assert(offer.picks.every(p=>p.odds>=-1000&&!banned.includes(p.id)));
   const base=offer.picks.reduce((a,p)=>a*(1+(p.odds>0?p.odds/100:100/Math.abs(p.odds))),1);
   assert(Math.abs(base-Number(offer.base))<0.00001);
  }
 }
 await q("update sportsbook_markets set metadata=jsonb_set(metadata,'{cutoff}',to_jsonb((now()-interval '1 hour')::text)) where kind in('moneyline','spread','match_total')");
 const late=(await q('select boff_dev_internal.weekly_offer_options($1) r',[board]))[0].r;
 assert.equal(late.length,4,'Player offers remain available after main-line pregame cutoffs');
 assert(late.find(o=>o.slot==='favorites').picks.some(p=>p.kind==='player_milestone'));
 await q(`select set_config('request.user',$1,false)`,[user]);
 await q(`insert into weekly_offer_claims values($1,2026,14,'milestone',$2,null,25)`.replace('into weekly_offer_claims','into boff_dev_internal.weekly_offer_claims'),[league,user]);
 const offers=(await q('select dev_weekly_offers($1) r',[league]))[0].r;
 assert.equal(offers.find(o=>o.slot==='milestone').percent,25,'Previously claimed boost preserved');
 const changes=(await q('select dev_weekly_offer_changes($1) r',[league]))[0].r;
 assert.equal(changes.offers.find(o=>o.slot==='milestone').percent,25);
 await q('insert into auth.users values($1,$2)',[user,'member@example.test']);
 await q(`insert into boff_dev_internal.participant_links values($1,$2,'Member')`,[league,user]);
 await q(`insert into boff_dev_internal.notification_capture values($1,$2,$3,'confirmation','Bet Confirmation',now(),'<p>Sent</p>')`,[league,user,'confirmation:'+ticket]);
 await q(`insert into sportsbook_private.communication_deliveries values($1,$2,$3,'sent',1,null,now())`,[league,user,'confirmation:'+ticket]);
 await q(`insert into outbound_emails(id,league_id,ticket_id,kind,recipient,status,attempts,last_error,created_at) values($1,$2,$3,'confirmation','member@example.test','skipped',0,'Production email notifications are disabled.',now())`,[randomUUID(),league,ticket]);
 await q(`select set_config('request.owner','yes',false)`);
 const log=(await q('select dev_owner_filtered_email_log($1) r',[league]))[0].r;
 assert.equal(log.logs.length,1);assert.equal(log.logs[0].status,'sent');
 assert.equal((await q("select dev_owner_filtered_email_log($1,null,'skipped') r",[league]))[0].r.logs.length,0);
 await q(`select set_config('request.owner','no',false)`);
 await assert.rejects(q('select dev_owner_filtered_email_log($1)',[league]),/Platform owner/);
 await db.exec('drop table sportsbook_private.communication_deliveries');
 await db.exec(await fs.readFile('visual/server/email-delivery-review.sql','utf8'));
 await q(`select set_config('request.owner','yes',false)`);
 assert.equal((await q('select dev_owner_filtered_email_log($1) r',[league]))[0].r.logs[0].status,'captured','Development capture is not a sent receipt');
 console.log('PASS: three weekly rotations, 2-selection value offers, distinct matchups, cutoff/live/odds fences, correct combined odds, preserved claimed boosts, truthful deduplicated logs and owner-only access. Disposable DB only.');
}finally{await db.close();}


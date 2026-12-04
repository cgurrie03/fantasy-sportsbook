-- Bounded pools, different fantasy matchups and pregame cutoffs prevent
-- contradictory combinations and avoid a full Cartesian scan of player lines.
CREATE OR REPLACE FUNCTION boff_dev_internal.weekly_offer_options(p_board uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH book AS (
  SELECT d.payload,b.closes_at,b.market_week FROM public.dev_current_book d
  JOIN public.sportsbook_boards b ON b.id=d.board_id
  WHERE b.id=p_board AND b.status='published' AND b.opens_at<=now() AND b.closes_at>now()
   AND d.valid_until>now() AND d.last_error IS NULL
 ), matchup_deadlines AS (
  SELECT t.value->>'matchupId' AS matchup,min((p.value->>'kickoff')::timestamptz) AS kickoff
  FROM book CROSS JOIN LATERAL jsonb_array_elements(payload->'teams') t
  JOIN LATERAL jsonb_array_elements(payload->'players') p ON p.value->>'roster'=t.value->>'roster_id'
  WHERE p.value->>'kickoff' IS NOT NULL GROUP BY 1
 ), eligible AS MATERIALIZED (
  SELECT m.*,least(book.closes_at,coalesce((m.metadata->>'cutoff')::timestamptz,d.kickoff,(book.payload->>'firstGame')::timestamptz)) AS deadline,
   CASE WHEN odds>0 THEN 1+odds/100.0 ELSE 1+100.0/abs(odds) END AS decimal_price
  FROM book JOIN public.sportsbook_markets m ON m.board_id=p_board
  LEFT JOIN matchup_deadlines d ON d.matchup=m.matchup_key
  WHERE m.odds>=-1000 AND m.odds<>0 AND m.active AND m.market_state='open' AND m.suspension_reason IS NULL AND m.boost_pct=0
   AND m.matchup_key IS NOT NULL AND m.metadata->>'alternate' IS DISTINCT FROM 'true'
   AND (m.kind<>'player_h2h' OR m.metadata->>'live'='false')
   AND (m.kind NOT IN ('player_h2h','player_milestone') OR
    (m.metadata->>'cutoff' IS NOT NULL AND m.metadata->>'live' IS DISTINCT FROM 'true'))
   AND coalesce((m.metadata->>'cutoff')::timestamptz,d.kickoff,(book.payload->>'firstGame')::timestamptz)>now()
 ), ranked AS (
  SELECT e.*,row_number() OVER(PARTITION BY kind,side,matchup_key ORDER BY abs(odds),id) AS pick_rank
  FROM eligible e WHERE kind IN ('moneyline','spread','match_total','player_h2h','player_milestone')
   AND odds BETWEEN -250 AND 500
   AND (kind<>'player_milestone' OR (side='at_least' AND line IN(10,15,20) AND odds>=-180))
 ), pool AS MATERIALIZED (
  SELECT * FROM ranked WHERE pick_rank=1
 ), themes AS (
  SELECT * FROM (VALUES
   (0,'favorites','Win & Keep It Close','A favorite to win and an underdog to cover in another matchup.',40,'moneyline','favorite','spread','underdog'),
   (1,'favorites','Scoreboard Surge','Two different fantasy matchups to clear their totals.',40,'match_total','over','match_total','over'),
   (2,'favorites','Cover & Cooldown','A favorite covers while another matchup stays under.',40,'spread','favorite','match_total','under'),
   (0,'underdogs','Double Upset','Two underdogs, two matchups, one boosted ticket.',60,'moneyline','underdog','moneyline','underdog'),
   (1,'underdogs','Chaos & Points','An underdog wins and another matchup goes over.',60,'moneyline','underdog','match_total','over'),
   (2,'underdogs','Dogs & Duels','A matchup underdog and a player duel underdog join forces.',60,'moneyline','underdog','player_h2h','underdog')
  ) t(rotation,slot,title,description,percent,first_kind,first_side,second_kind,second_side)
  WHERE rotation=(SELECT market_week%3 FROM book)
 ), pairs AS (
  SELECT t.slot,t.title,t.description,t.percent,a.id AS first_id,b.id AS second_id,
   least(a.deadline,b.deadline) AS deadline,a.decimal_price*b.decimal_price AS base,
   jsonb_build_array(
    jsonb_build_object('id',a.id,'label',a.label,'odds',a.odds,'subject',a.subject,'kind',a.kind,'matchup',a.matchup_key),
    jsonb_build_object('id',b.id,'label',b.label,'odds',b.odds,'subject',b.subject,'kind',b.kind,'matchup',b.matchup_key)) AS picks
  FROM themes t JOIN pool a ON a.kind=t.first_kind
   AND CASE t.first_side WHEN 'favorite' THEN CASE WHEN a.kind='spread' THEN a.line<0 ELSE a.odds<0 END
    WHEN 'underdog' THEN CASE WHEN a.kind='spread' THEN a.line>0 ELSE a.odds>0 END ELSE a.side=t.first_side END
  JOIN pool b ON b.kind=t.second_kind AND b.matchup_key<>a.matchup_key
   AND CASE t.second_side WHEN 'favorite' THEN CASE WHEN b.kind='spread' THEN b.line<0 ELSE b.odds<0 END
    WHEN 'underdog' THEN CASE WHEN b.kind='spread' THEN b.line>0 ELSE b.odds>0 END ELSE b.side=t.second_side END
  WHERE a.decimal_price*b.decimal_price BETWEEN 2.5 AND 25
   AND (t.first_kind<>t.second_kind OR a.id<b.id)
 ), selected AS (
  SELECT DISTINCT ON(slot) slot,title,description,deadline,picks,base,percent
  FROM pairs ORDER BY slot,abs(base-5),deadline DESC,first_id,second_id
 ), fallback_pairs AS (
  SELECT t.slot,t.title,t.description,t.percent,a.id AS first_id,b.id AS second_id,
   least(a.deadline,b.deadline) AS deadline,a.decimal_price*b.decimal_price AS base,
   jsonb_build_array(
    jsonb_build_object('id',a.id,'label',a.label,'odds',a.odds,'subject',a.subject,'kind',a.kind,'matchup',a.matchup_key),
    jsonb_build_object('id',b.id,'label',b.label,'odds',b.odds,'subject',b.subject,'kind',b.kind,'matchup',b.matchup_key)) AS picks
  FROM (VALUES
   ('favorites','Duel & Deliver','Win a player duel and reach a scoring milestone in another matchup.',40,'player_milestone',false),
   ('underdogs','Underdog Alliance','Two player duel underdogs from different fantasy matchups.',60,'player_h2h',true)
  ) t(slot,title,description,percent,second_kind,dogs)
  JOIN pool a ON a.kind='player_h2h' AND (a.odds>0)=t.dogs
  JOIN pool b ON b.kind=t.second_kind AND b.matchup_key<>a.matchup_key
   AND (NOT t.dogs OR (b.odds>0 AND a.id<b.id))
  WHERE NOT EXISTS(SELECT FROM selected s WHERE s.slot=t.slot)
   AND a.decimal_price*b.decimal_price BETWEEN 2.5 AND 20
 ), fallbacks AS (
  SELECT DISTINCT ON(slot) slot,title,description,deadline,picks,base,percent
  FROM fallback_pairs ORDER BY slot,abs(base-6),deadline DESC,first_id,second_id
 ), player_pairs AS (
  SELECT 'milestone'::text AS slot,
   CASE WHEN b.kind='moneyline' THEN 'Stars & Scoreboards' ELSE 'Double Digits Duo' END AS title,
   'Two selections across different matchups, with a 50% profit boost.'::text AS description,
   least(a.deadline,b.deadline) AS deadline,a.decimal_price*b.decimal_price AS base,50 AS percent,
   jsonb_build_array(
    jsonb_build_object('id',a.id,'label',a.label,'odds',a.odds,'subject',a.subject,'kind',a.kind,'matchup',a.matchup_key),
    jsonb_build_object('id',b.id,'label',b.label,'odds',b.odds,'subject',b.subject,'kind',b.kind,'matchup',b.matchup_key)) AS picks,
   a.id AS first_id,b.id AS second_id,b.kind='moneyline' AS main_line
  FROM pool a JOIN pool b ON b.matchup_key<>a.matchup_key AND
   (b.kind='moneyline' OR (b.kind='player_milestone' AND b.id>a.id))
  WHERE a.kind='player_milestone' AND a.side='at_least' AND a.line IN(10,15,20)
   AND a.odds>=-180 AND b.odds>=-180
   AND (b.kind<>'player_milestone' OR (b.side='at_least' AND b.line IN(10,15,20)))
   AND a.decimal_price*b.decimal_price BETWEEN 3 AND 15
 ), player_offer AS (
  SELECT slot,title,description,deadline,picks,base,percent FROM player_pairs
  ORDER BY main_line DESC,abs(base-5),deadline DESC,first_id,second_id LIMIT 1
 ), options AS (
  SELECT * FROM selected UNION ALL SELECT * FROM fallbacks UNION ALL SELECT * FROM player_offer
  UNION ALL SELECT 'duels','Four Corners','Build your own four-player duel ticket across different fantasy matchups.',
   min(deadline),'[]'::jsonb,NULL::numeric,25 FROM eligible
   WHERE kind='player_h2h' AND metadata->>'live'='false' HAVING count(DISTINCT matchup_key)>=4
 )
 SELECT coalesce(jsonb_agg(to_jsonb(options) ORDER BY slot),'[]') FROM options
$$;

UPDATE boff_dev_internal.weekly_offer_cache SET input_version='' WHERE input_version<>'';

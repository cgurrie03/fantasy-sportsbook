import {settleLeg} from './settlement.ts';
import {score} from './line-model.ts';
const ID='13121261-5398-4391-8240-000000000003',SL='1312126153980391424';
type Db = (path: string, method?: string, body?: unknown) => Promise<any>;

async function sleeper(path: string) {
 const response = await fetch(path, {signal: AbortSignal.timeout(12000)});
 if (!response.ok) throw Error('results_source_unavailable');
 return response.json();
}

export async function settleDevWeeks(db:Db,state:any,schedule:any[],read=sleeper){
 const open=await db('rpc/dev_weekly_settlement_candidates','POST',{p_league:ID,p_season:Number(state.season),p_week:state.week});
 const archive = await db(`league_result_weeks?league_id=eq.${ID}&nfl_season=eq.${state.season}&select=market_week,final,results`);
 const archived = new Map<number, any>(archive.map((row: any) => [row.market_week, row]));
 const eligible = [...new Set<number>(schedule.filter(game => game.week < state.week && game.week <= 18).map(game => game.week))]
   .filter(week => schedule.filter(game => game.week === week).every(game => game.status === 'complete' || game.status === 'canceled'));
 const missing = eligible.filter(week => !archived.get(week)?.final).sort((a, b) => a - b).slice(0, 2);
 const weeks = [...new Set<number>([...missing, ...open.map((ticket: any) => ticket.market_week)])];
 if(!weeks.length)return 0;
 const teams=await db(`teams?league_id=eq.${ID}&select=id,team_name,roster_id`);
 const boards=await db(`sportsbook_boards?league_id=eq.${ID}&board_type=eq.weekly&select=market_week,closes_at`);
 let settled=0;
 for(const week of weeks){
  const board=boards.find((b:any)=>b.market_week===week);
  if(!schedule.some(game=>game.week===week&&['complete','canceled'].includes(game.status)))continue;
  const rows=await read(`https://api.sleeper.app/v1/league/${SL}/matchups/${week}`);
  if(!Array.isArray(rows)||rows.length!==teams.length||new Set(rows.map(row=>row.roster_id)).size!==teams.length||rows.some((x:any)=>!Number.isFinite(x.custom_points??x.points)))continue;
  const [projections,stats,games,league]=await Promise.all([
   read(`https://api.sleeper.com/projections/nfl/${state.season}/${week}?season_type=regular`),
   read(`https://api.sleeper.com/stats/nfl/${state.season}/${week}?season_type=regular`),
   read(`https://api.sleeper.app/scores/nfl/regular/${state.season}/${week}`),
   read(`https://api.sleeper.app/v1/league/${SL}`),
  ]);
  if(!Array.isArray(projections)||!Array.isArray(stats)||!Array.isArray(games))continue;
  const normalized=(team:string)=>({WSH:'WAS',JAC:'JAX',LA:'LAR'} as Record<string,string>)[team]??team;
  const finalNfl=new Set(games.filter((g:any)=>Number(g.week)===week&&Number(g.season)===Number(state.season)&&['complete','canceled'].includes(g.status))
   .flatMap((g:any)=>[g.metadata?.home_team,g.metadata?.away_team]).filter(Boolean).map(normalized));
  const canceledNfl=new Set(games.filter((g:any)=>Number(g.week)===week&&Number(g.season)===Number(state.season)&&g.status==='canceled')
   .flatMap((g:any)=>[g.metadata?.home_team,g.metadata?.away_team]).filter(Boolean).map(normalized));
  const scheduledNfl=new Set(games.filter((g:any)=>Number(g.week)===week&&Number(g.season)===Number(state.season))
   .flatMap((g:any)=>[g.metadata?.home_team,g.metadata?.away_team]).filter(Boolean).map(normalized));
  const projectionById=new Map(projections.map((p:any)=>[String(p.player_id),p]));
  const statsById=new Map(stats.map((p:any)=>[String(p.player_id),p]));
  const points:any={},players:any={};
  const ids=new Set<string>([...rows.flatMap((r:any)=>[...(r.players??[]),...(r.starters??[])]),...open.filter((t:any)=>t.market_week===week).flatMap((t:any)=>t.ticket_legs.flatMap((l:any)=>{
   const m=l.settlement_context?.metadata??{};return [m.player_id,m.opponent_player_id,...m.home_player_ids??[],...m.away_player_ids??[]].filter(Boolean);
  }))].map(String));
  for(const id of ids){
   const stat:any=statsById.get(id),projection:any=projectionById.get(id),nflTeam=stat?.team??projection?.team;
   const bye=!!projection&&!!nflTeam&&!scheduledNfl.has(normalized(nflTeam));
   const final=!!nflTeam&&(finalNfl.has(normalized(nflTeam))||bye);
   const value=rows.map((r:any)=>r.players_points?.[id]).find(Number.isFinite);
   // Zero points do not prove participation. Missing stats stay pending rather than paying a guessed result.
   const participated=Number(stat?.stats?.gp)>0||['off_snp','def_snp','st_snp'].some(key=>Number(stat?.stats?.[key])>0)||!!stat&&String(stat.player_id)===nflTeam;
   const known=participated||stat?.stats?.gp===0||stat?.stats?.gms_active===0||bye||!!nflTeam&&canceledNfl.has(normalized(nflTeam));
   players[id]={played:participated,points:value??(stat?.stats?score(stat.stats,league.scoring_settings):0),final:final&&known};
  }
  for(const t of teams){const x=rows.find((r:any)=>r.roster_id===t.roster_id);if(!x)continue;
   const starters=(x.starters??[]).map(String).filter((id:string)=>id!=='0');
   points[t.id]={name:t.team_name,points:x.custom_points??x.points,final:eligible.includes(week)||starters.length>0&&starters.every((id:string)=>{
    const p:any=statsById.get(id)??projectionById.get(id);return !!p?.team&&(finalNfl.has(normalized(p.team))||!scheduledNfl.has(normalized(p.team)));
   })};
  }
  if(Object.keys(points).length!==teams.length)continue;
  if (eligible.includes(week)&&!archived.get(week)?.final) {
   const old = archived.get(week)?.results ?? {};
   const needProjections = teams.some((team: any) => !Number.isFinite(old[team.id]?.projection));
   const projectionInputs = needProjections ? await Promise.all([
    read(`https://api.sleeper.app/v1/league/${SL}`),
    read(`https://api.sleeper.com/projections/nfl/${state.season}/${week}?season_type=regular`),
   ]) : null;
   const projected = projectionInputs ? new Map<string, number>(
    projectionInputs[1].filter((row: any) => row.stats && row.date).map((row: any) => [
     String(row.player_id), Math.max(0, score(row.stats, projectionInputs[0].scoring_settings)),
    ]),
   ) : null;
   if (projected && projected.size === 0) continue;
   const results = Object.fromEntries(teams.map((team: any) => {
    const row = rows.find((item: any) => item.roster_id === team.roster_id);
    const starters: string[] = (row.starters ?? []).map(String).filter((id: string) => id !== '0');
    const starterProjection = starters.length && starters.some(id => projected?.has(id))
     ? Math.round(starters.reduce((sum, id) => sum + (projected?.get(id) ?? 0), 0) * 100) / 100 : null;
    return [team.id, {
     ...old[team.id], matchup_id: row.matchup_id, points: points[team.id].points,
     projection: old[team.id]?.projection ?? starterProjection,
    }];
   }));
   await db('rpc/archive_dev_result_week', 'POST', {p_league: ID, p_season: Number(state.season), p_week: week, p_results: results});
  }
  if(!board)continue;
  for(const t of open.filter((x:any)=>x.market_week===week)){
   const outcomes=t.ticket_legs.map((leg:any)=>leg.status&&leg.status!=='OPEN'?{id:leg.id,status:leg.status,actual_value:leg.actual_value,evidence:leg.result_evidence}:settleLeg(leg,{final:eligible.includes(week),teams:points,players}));
   if(!outcomes.some((x:any,i:number)=>x.status!==t.ticket_legs[i].status))continue;
   const result=await db('rpc/settle_dev_ticket','POST',{p_ticket:t.id,p_results:outcomes});
   if(result.status!=='OPEN'&&!result.duplicate)settled++;
  }
 }
 return settled;
}

const normalized=(team:string)=>({WSH:'WAS',JAC:'JAX',LA:'LAR'} as Record<string,string>)[team]??team;
export function playerParticipation({id,stat,projection,games,stats,week,currentWeek,season,value}:{id:string;stat:any;projection:any;games:any[];stats:any[];week:number;currentWeek:number;season:number;value:number|undefined}){
 const nflTeam=stat?.team??projection?.team,team=nflTeam&&normalized(nflTeam);
 const game=games.find(g=>Number(g.week)===week&&Number(g.season)===season&&[g.metadata?.home_team,g.metadata?.away_team].some(t=>t&&normalized(t)===team));
 const bye=!!projection&&!!team&&!game;
 const finished=bye||!!game&&['complete','canceled'].includes(game.status);
 const played=Number(stat?.stats?.gp)>0||['off_snp','def_snp','st_snp'].some(key=>Number(stat?.stats?.[key])>0)||!!stat&&String(stat.player_id)===nflTeam;
 const explicitDnp=stat?.stats?.gp===0||stat?.stats?.gms_active===0;
 const canceled=game?.status==='canceled';
 // An absent stat row is not a DNP. For the current week only, corroborate a
 // game-linked Out/IR/PUP/inactive report with a completed game, explicit zero
 // fantasy points, a pre-kickoff report timestamp, and teammate participation.
 const kickoff=Number(game?.start_time),reported=Number(projection?.player?.news_updated);
 const excluded=/^(out|ir|pup|suspended|inactive)$/i.test(projection?.player?.injury_status??'');
 const coverage=stats.some(p=>p.team&&normalized(p.team)===team&&Number(p.stats?.gp)>0);
 const reportedDnp=!stat&&value===0&&week===currentWeek&&finished&&excluded&&coverage
  &&String(projection?.game_id??'')===String(game?.game_id??'')&&!!game?.game_id
  &&Number.isFinite(kickoff)&&kickoff>0&&reported>kickoff-7*86400000&&reported<=kickoff;
 const contradictory=!played&&(explicitDnp||reportedDnp)&&value!=null&&value!==0;
 const known=!contradictory&&(played||explicitDnp||reportedDnp||bye||canceled);
 const name=[projection?.player?.first_name,projection?.player?.last_name].filter(Boolean).join(' ')||id;
 return {played,final:finished&&known,...(known&&!played?{absenceReason:`${name} did not play${reportedDnp?' — ruled '+projection.player.injury_status+' for this game':''}.`}:{})};
}

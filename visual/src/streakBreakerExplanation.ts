type StreakTeam={id:string;name:string;roster_id:number;streak:string};
type Result={week:number;roster:number;points:number;against:number};

// The boosted selection faces the qualifying streak holder. A shorter streak
// on the boosted team must not replace the actual reason for the assignment.
export function streakBreakerExplanation(opponents:StreakTeam[],targets:string[],rows:Result[]):string {
  const holders=opponents.filter(team=>opponents.some(opponent=>opponent.id!==team.id&&targets.includes(opponent.id)));
  const descriptions=holders.map(team=>{
    const games=rows.filter(row=>row.roster===team.roster_id).sort((a,b)=>b.week-a.week);
    let wins=0;
    for(const row of games){if(row.points<=row.against)break;wins++;}
    if(!games.length){const match=/^(?:W(\d+)|(\d+)W)$/.exec(team.streak);wins=Number(match?.[1]??match?.[2]??0);}
    return wins?`${team.name} entered this week with ${wins} consecutive win${wins===1?'':'s'}.`:null;
  }).filter(Boolean);
  return descriptions.join(' ')||'A chance to end the opponent’s winning streak.';
}

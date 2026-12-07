export interface LegInput {
  id: string;
  accepted_line: number | string | null;
  settlement_context: {
    kind: string;
    side: string;
    team_id: string | null;
    home_team_id: string | null;
    away_team_id: string | null;
    metadata?: {
      player_id?: string;
      opponent_player_id?: string;
      away_player_ids?: string[];
      home_player_ids?: string[];
      window_label?: string;
      home_team_name?: string;
      away_team_name?: string;
      margin_lower?: number;
      margin_upper?: number | null;
      expected_team_count?: number;
      projection_targets?: Record<string, number>;
    };
  } | null;
}
export interface FinalResults {
  final: boolean;
  teams: Record<string, { name: string; points: number; final?: boolean }>;
  players: Record<string, { played: boolean; points: number; final?: boolean; absenceReason?:string }>;
}
export interface LegResult {
  id: string;
  status: "WON" | "LOST" | "PUSH" | "OPEN";
  actual_value: number | null;
  evidence: string;
}
export function settleLeg(leg: LegInput, results: FinalResults): LegResult {
  const pending = (evidence: string): LegResult => ({
    id: leg.id,
    status: "OPEN",
    actual_value: null,
    evidence,
  });
  const c = leg.settlement_context;
  if (!c)
    return pending(
      "Accepted market details are missing; admin review required.",
    );
  const team = c.team_id ? results.teams[c.team_id] : null;
  const home = c.home_team_id ? results.teams[c.home_team_id] : null;
  const away = c.away_team_id ? results.teams[c.away_team_id] : null;
  // A completed Sunday player or matchup must not wait for Monday's unrelated games.
  // Explicit entity flags take precedence over the legacy whole-week final flag.
  const playerFinal=(id:string)=>!!results.players[id]&&(results.players[id].final??results.final);
  const teamFinal=(id:string|null)=>!!id&&!!results.teams[id]&&(results.teams[id].final??results.final);
  // A confirmed qualifying team proves an existential outcome even while other
  // teams still have players left. The opposite selection is then lost too.
  if(['weekly_any_below_100','weekly_any_200'].includes(c.kind)){
    const rows=Object.entries(results.teams),expected=c.metadata?.expected_team_count;
    if(!Number.isInteger(expected)||expected!<1||rows.length!==expected||rows.some(([,t])=>!Number.isFinite(t.points)))
      return pending('Complete league scores are required for this special.');
    if(!['yes','no'].includes(c.side))return pending('Accepted Yes/No selection is missing.');
    const qualifying=rows.find(([id,t])=>teamFinal(id)&&(c.kind==='weekly_any_below_100'?t.points<100:t.points>=200));
    if(qualifying){const [,t]=qualifying;return {id:leg.id,status:c.side==='yes'?'WON':'LOST',actual_value:t.points,evidence:`${t.name} finished with ${t.points.toFixed(2)}.`};}
  }
  if(c.kind==='player_h2h'&&['home','away'].includes(c.side)){
    const ids=[c.metadata?.player_id,c.metadata?.opponent_player_id];
    if(ids.every(id=>typeof id==='string'&&id.length>0)){
      const absent=ids.map(id=>results.players[id!]).find(p=>p?.played===false&&(p.final??results.final));
      if(absent)return {id:leg.id,status:'PUSH',actual_value:null,evidence:absent.absenceReason??'A head-to-head player did not play; leg pushed.'};
    }
  }
  const ids=['position_group','matchup_window'].includes(c.kind)?[...(c.metadata?.home_player_ids??[]),...(c.metadata?.away_player_ids??[])]:
    c.kind==='player_h2h'?[c.metadata?.player_id??'',c.metadata?.opponent_player_id??'']:
    c.kind.startsWith('player_')?[c.metadata?.player_id??'']:null;
  const ready=ids?ids.length>0&&ids.every(playerFinal):c.kind.startsWith('weekly_')?
    Object.keys(results.teams).length>0&&Object.keys(results.teams).every(teamFinal):
    ['team_total','team_milestone'].includes(c.kind)?teamFinal(c.team_id):
    ['moneyline','spread','match_total','winning_margin'].includes(c.kind)?teamFinal(c.home_team_id)&&teamFinal(c.away_team_id):results.final;
  if(!ready)return pending("Waiting for the required games and scoring results to be confirmed.");
  const line = leg.accepted_line == null ? null : Number(leg.accepted_line);
  let actual: number;
  let difference: number;
  let evidence: string;
  switch (c.kind) {
    case "matchup_window":
    case "position_group": {
      const homeIds=c.metadata?.home_player_ids, awayIds=c.metadata?.away_player_ids;
      if(!homeIds?.length||!awayIds?.length||!["home","away"].includes(c.side))
        return pending("Accepted group starters are missing.");
      const groupScore=(ids:string[])=>ids.reduce((sum,id)=>sum+(results.players[id]?.points??0),0);
      const homePoints=groupScore(homeIds),awayPoints=groupScore(awayIds);
      actual=c.side==="home"?homePoints-awayPoints:awayPoints-homePoints;
      difference=actual;
      evidence=c.kind==='matchup_window'?`${c.metadata?.window_label??'Game Window'} · ${c.metadata?.away_team_name??'Away'} ${awayPoints.toFixed(2)} · ${c.metadata?.home_team_name??'Home'} ${homePoints.toFixed(2)}.`:
       `Home group: ${homePoints.toFixed(2)} points · Away group: ${awayPoints.toFixed(2)} points. A tie pushes the leg.`;
      break;
    }
    case "player_h2h": {
      const left = results.players[c.metadata?.player_id ?? ""],
        right = results.players[c.metadata?.opponent_player_id ?? ""];
      if (!left || !right || !["home", "away"].includes(c.side))
        return pending("Both player participation results are required.");
      if (!left.played || !right.played)
        return {
          id: leg.id,
          status: "PUSH",
          actual_value: null,
          evidence: "A head-to-head player did not play; leg pushed.",
        };
      actual = (c.side === "home" ? 1 : -1) * (left.points - right.points);
      difference = actual;
      evidence = `Selected player: ${(c.side === "home" ? left : right).points.toFixed(2)} points Â· Opponent: ${(c.side === "home" ? right : left).points.toFixed(2)} points. A tie pushes the leg.`;
      break;
    }
    case "player_milestone": {
      const player = results.players[c.metadata?.player_id ?? ""];
      if (!player || line == null)
        return pending("Player participation or milestone is unconfirmed.");
      if (!player.played)
        return {
          id: leg.id,
          status: "PUSH",
          actual_value: 0,
          evidence: "Player did not play; milestone leg pushed.",
        };
      actual = player.points;
      difference = actual >= line ? 1 : -1;
      evidence = `Actual player points: ${actual.toFixed(2)}. Milestone ${line}+ includes equality.`;
      break;
    }
    case "team_milestone":
      if (!team || line == null)
        return pending("Team score or milestone is missing.");
      actual = team.points;
      difference = actual >= line ? 1 : -1;
      evidence = `Actual team points: ${actual.toFixed(2)}. Milestone ${line}+ includes equality.`;
      break;
    case "winning_margin": {
      if (!team || !home || !away)
        return pending("Both matchup scores are required.");
      const lo = c.metadata?.margin_lower,
        hi = c.metadata?.margin_upper;
      if (
        !Number.isFinite(lo) ||
        lo! < 0 ||
        (hi !== null && (!Number.isFinite(hi) || hi! <= lo!))
      )
        return pending("Accepted margin boundaries are missing.");
      actual =
        Math.round(
          (team.points - (c.team_id === c.home_team_id ? away : home).points) *
            100,
        ) / 100;
      if (actual === 0)
        return {
          id: leg.id,
          status: "PUSH",
          actual_value: 0,
          evidence: "The fantasy matchup tied; winning-margin leg pushed.",
        };
      difference =
        actual > 0 && actual >= lo! && (hi === null || actual < hi!) ? 1 : -1;
      evidence = `${team.name} winning margin: ${actual.toFixed(2)}. Accepted range ${lo} to ${hi ?? "no upper limit"} (upper boundary excluded).`;
      break;
    }
    case "weekly_count_150":
    case "weekly_any_below_100":
    case "weekly_any_200": {
      const scores = Object.values(results.teams).map((t) => t.points);
      const expected = c.metadata?.expected_team_count;
      if (
        !expected ||
        scores.length !== expected ||
        scores.some((n) => !Number.isFinite(n))
      )
        return pending("Complete league scores are required for this special.");
      if (c.kind === "weekly_count_150") {
        if (
          line == null ||
          !Number.isInteger(line) ||
          line < 1 ||
          line > expected
        )
          return pending("Accepted team count is missing.");
        actual = scores.filter((s) => s >= 150).length;
        if (![String(line), "exact", `${line}+`].includes(c.side))
          return pending("Accepted count selection is invalid.");
        difference = (c.side === `${line}+` ? actual >= line : actual === line)
          ? 1
          : -1;
        evidence = `Actual: ${actual} ${actual === 1 ? "team" : "teams"} scored 150+. ${c.side === `${line}+` ? "At least" : "Exactly"} ${line} required.`;
      } else {
        if (!["yes", "no"].includes(c.side))
          return pending("Accepted Yes/No selection is missing.");
        actual =
          c.kind === "weekly_any_below_100"
            ? Math.min(...scores)
            : Math.max(...scores);
        const occurred =
          c.kind === "weekly_any_below_100" ? actual < 100 : actual >= 200;
        difference = (c.side === "yes") === occurred ? 1 : -1;
        evidence = `Actual: ${occurred ? "Yes" : "No"} Â· ${c.kind === "weekly_any_below_100" ? "Lowest" : "Highest"} score: ${actual.toFixed(2)}.`;
      }
      break;
    }
    case "weekly_count_projection":
    case "weekly_average":
    case "weekly_highest_score": {
      const rows = Object.entries(results.teams),
        expected = c.metadata?.expected_team_count;
      if (
        !expected ||
        rows.length !== expected ||
        rows.some(([, t]) => !Number.isFinite(t.points)) ||
        line === null
      )
        return pending(
          "Complete league scores and an accepted line are required.",
        );
      if (c.kind === "weekly_count_projection") {
        const targets = c.metadata?.projection_targets;
        if (
          !targets ||
          rows.some(([id]) => !Number.isFinite(targets[id])) ||
          Object.keys(targets).length !== expected ||
          !Number.isInteger(line) ||
          line < 0 ||
          line > expected
        )
          return pending("Accepted projection targets are incomplete.");
        actual = rows.filter(([id, t]) => t.points > targets[id]).length;
        if (
          ![String(line), "exact", ...(line > 0 ? [`${line}+`] : [])].includes(
            c.side,
          )
        )
          return pending("Accepted count selection is invalid.");
        difference = (c.side === `${line}+` ? actual >= line : actual === line)
          ? 1
          : -1;
        evidence = `Actual: ${actual} teams beat their accepted projection. ${c.side === `${line}+` ? "At least" : "Exactly"} ${line} required. Tied projections do not count.`;
      } else {
        if (!["over", "under"].includes(c.side))
          return pending("Accepted Over/Under selection is unavailable.");
        actual =
          c.kind === "weekly_average"
            ? rows.reduce((n, [, t]) => n + t.points, 0) / expected
            : Math.max(...rows.map(([, t]) => t.points));
        difference = c.side === "over" ? actual - line : line - actual;
        evidence = `Actual ${c.kind === "weekly_average" ? "league average" : "highest score"}: ${actual.toFixed(2)}.`;
      }
      break;
    }
    case "moneyline":
    case "spread": {
      if (!home || !away || !team)
        return pending("Matchup scores are missing.");
      const opponent = c.team_id === c.home_team_id ? away : home;
      actual = Math.round((team.points - opponent.points) * 100) / 100;
      if (c.kind === "spread" && line == null)
        return pending("Accepted spread is missing.");
      difference = actual + (c.kind === "spread" ? line! : 0);
      evidence = `${team.name} ${team.points} vs. ${opponent.name} ${opponent.points}; winning margin ${actual}.`;
      break;
    }
    case "match_total":
    case "team_total":
      if (line == null || (c.kind === "match_total" ? !home || !away : !team))
        return pending("Total score or accepted line is missing.");
      actual =
        c.kind === "match_total" ? home!.points + away!.points : team!.points;
      difference = c.side === "over" ? actual - line : line - actual;
      evidence = `Actual ${c.kind === "match_total" ? "match" : "team"} total: ${actual.toFixed(2)}.`;
      break;
    case "player_points": {
      const player = results.players[c.metadata?.player_id ?? ""];
      if (!player || line == null)
        return pending("Player participation or accepted line is unconfirmed.");
      if (!player.played)
        return {
          id: leg.id,
          status: "PUSH",
          actual_value: 0,
          evidence: "Player did not play; leg pushed.",
        };
      actual = player.points;
      difference = c.side === "over" ? actual - line : line - actual;
      evidence = `Actual player points: ${actual.toFixed(2)}.`;
      break;
    }
    case "weekly_high":
    case "weekly_low": {
      if (!team || !Object.keys(results.teams).length)
        return pending("League scores are missing.");
      // New terms freeze required result coverage; legacy accepted legs retain
      // their existing upstream-finalization contract when this field is absent.
      if (
        Object.prototype.hasOwnProperty.call(
          c.metadata ?? {},
          "expected_team_count",
        )
      ) {
        const expected = c.metadata?.expected_team_count;
        const scores = Object.values(results.teams);
        if (
          !Number.isInteger(expected) ||
          expected! < 2 ||
          expected! > 32 ||
          scores.length !== expected ||
          scores.some((t) => !Number.isFinite(t.points))
        )
          return pending(
            "Complete league scores matching the accepted field are required.",
          );
      }
      const target = (c.kind === "weekly_high" ? Math.max : Math.min)(
        ...Object.values(results.teams).map((t) => t.points),
      );
      const winners = Object.values(results.teams).filter(
        (t) => t.points === target,
      );
      actual = target;
      evidence = `Actual Winner: ${winners.map((t) => t.name).join(" / ")} Â· ${target.toFixed(2)}.`;
      if (team.points === target && winners.length > 1)
        return {
          id: leg.id,
          status: "PUSH",
          actual_value: actual,
          evidence: evidence + " Tied outcome pushed.",
        };
      difference = team.points === target ? 1 : -1;
      break;
    }
    default:
      return pending("This market needs a settlement rule.");
  }
  if (!Number.isFinite(actual) || !Number.isFinite(difference))
    return pending("Result value is unconfirmed.");
  return {
    id: leg.id,
    status:
      Math.abs(difference) < 0.000001
        ? "PUSH"
        : difference > 0
          ? "WON"
          : "LOST",
    actual_value: Math.round(actual * 100) / 100,
    evidence,
  };
}

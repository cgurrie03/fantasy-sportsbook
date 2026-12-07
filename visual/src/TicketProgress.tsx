import {live} from "./live";
import {betMonitor} from "./betMonitor";
import {useState} from "react";
import { league, teams, profileTeam } from "./model";
import type { Pick, Ticket } from "./model";
export function PickProgress({ pick: p }: { pick: Pick }) {

  if (p.kind === "future" && (!p.result||p.result.status=== "Open")) {
    if (p.line == null || !(p.family==="future_win_total"||p.id.startsWith("future-wins-")))
      return <small className="progress-pending">Season Outcome Pending</small>;
    const t = teams.find((t) => p.teamId === t.id) || profileTeam,
      target = p.line,
      pct = Math.min(100, Math.max(0, (t.wins / Math.max(0.5, target)) * 100));
    return (
      <div className="season-progress leg-progress">
        <div
          className="wins-meter"
          role="progressbar"
          aria-label={t.name + " Season Wins"}
          aria-valuenow={t.wins}
          aria-valuemin={0}
          aria-valuemax={Math.max(target, t.wins)}
          aria-valuetext={t.wins + " wins; accepted target " + target}
        >
          <span className="wins-track">
            <span style={{ width: pct + "%" }} />
          </span>
          <span
            className="wins-marker"
            style={{ left: "clamp(14px," + pct + "%,calc(100% - 14px))" }}
          >
            {t.wins}
          </span>
          <span className="wins-target">{target}</span>
        </div>
        <small>
          {Math.max(0, league.regularSeasonWeeks - t.games)} Regular-Season
          Games Remaining
        </small>
      </div>
    );
  }
  const monitor=betMonitor(p,live());
  return <div className="bet-monitor" aria-label="Bet Progress">
    {monitor.rows.map((row,index)=><div className="bet-monitor-row" key={row.name+index}>
      <div className="bet-monitor-identity"><MonitorPicture src={row.avatar}/><div><span className="bet-monitor-name">{row.name}{row.annotation&&<span className="bet-monitor-margin"> {row.annotation}</span>}</span>{row.outcome&&<span className="bet-monitor-outcome">{row.outcome}</span>}{row.info&&<span className="bet-monitor-info">{row.info}</span>}{row.gameTime&&<span className="bet-monitor-time">{row.gameTime}</span>}</div></div>
      <div className="bet-monitor-numbers"><div><span>{row.final?'Final':'Score'}</span><b>{row.current?.toFixed(2)??'—'}</b></div>{!row.final&&<div><span>Projected</span><b>{row.projected?.toFixed(2)??'—'}</b></div>}</div>
    </div>)}
    {!!monitor.metrics.length&&<div className="bet-monitor-metrics">{monitor.metrics.map(metric=><div key={metric.label}><span>{metric.label}</span><b>{metric.label.includes('Teams')?metric.value:metric.value.toFixed(2)}</b></div>)}</div>}
    {monitor.note&&<p className="bet-monitor-note">{monitor.note}</p>}
  </div>;
}
function MonitorPicture({src}:{src?:string}){
 const [failed,setFailed]=useState(false);
 if(!src||failed)return null;
 const url=/^https:\/\//.test(src)?src:'https://sleepercdn.com/avatars/thumbs/'+src;
 return <img className="bet-monitor-avatar" src={url} alt="" loading="lazy" onError={()=>setFailed(true)}/>;
}

export function TicketProgress({ ticket }: { ticket: Ticket }) {
  return (
    <>
      {ticket.picks.map((p) => (
        <PickProgress key={p.id} pick={p} />
      ))}
    </>
  );
}

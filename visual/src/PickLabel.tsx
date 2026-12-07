import type { Pick } from "./model";
import { line, teams } from "./model";
import {live} from './live';
export function PickLabel({ pick: p }: { pick: Pick }) {
  if(p.family==='player_h2h'){
    const data=live(),quote=data?.quotes?.find((q:any)=>q.id===p.id||q.metadata?.ui_id===p.id||p.quoteKey&&q.metadata?.quote_key===p.quoteKey),context=p.settlementContext??quote??{},meta=context.metadata??{};
    const players=data?.book?.payload?.players??[],home=meta.player_name??players.find((r:any)=>r.id===meta.player_id)?.name,away=meta.opponent_player_name??players.find((r:any)=>r.id===meta.opponent_player_id)?.name;
    const side=p.side??context.side,selected=side==='home'?home:side==='away'?away:p.label,opponent=side==='home'?away:side==='away'?home:[home,away].find(name=>name&&name!==p.label);
    return <span className="h2h-pick-label"><span>{selected??p.label} To Score More</span>{opponent&&<span className="h2h-pick-opponent">vs. {opponent}</span>}</span>;
  }
  if (p.family !== "spread") return <>{p.label}</>;
  const match = p.label.match(/\s([+-]?\d+(?:\.\d+)?)$/),
    value = p.line ?? Number(match?.[1]);
  const name =
    teams.find((t) => t.id === p.teamId)?.name ||
    (match ? p.label.slice(0, match.index) : p.label);
  return (
    <span className="pick-label">
      <span>{name}</span>
      <span className="pick-handicap">{line(value)}</span>
    </span>
  );
}

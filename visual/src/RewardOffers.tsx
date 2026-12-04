import { useEffect, useState } from "react";
import type { RewardKind } from "../server/fantasy-rewards";
import {earnedRewardLabel} from './BettingStreak';
import { auth, live } from "./live";
import { Badge } from "./ui";

export type EarnedReward = {
  expiresAt?: string; id: string; achievement: RewardKind | `betting${number}`; percent: number; week: number; season: number; ready: boolean; seen: boolean;
};
export function rewardReason(reward:EarnedReward){
  const streak=/^(win|loss|betting)(\d+)$/.exec(reward.achievement);
  if(streak)return (streak[1]==='betting'?`Signed in and bet for ${streak[2]} consecutive weeks`:`${streak[1]==='win'?'Won':'Lost'} ${streak[2]} consecutive fantasy matchups`)+` · Wk. ${reward.week}`;
  const reasons:Record<string,string>={topScorer:'Highest team score',highLoss:'High team score despite a loss',beatProjection:'Beat the qualifying projection margin',seasonRecord:'Set a season scoring record',leagueRecord:'Set an all-time league scoring record',closeWin:'Won a qualifying close matchup',upset:'Won as a qualifying underdog',playoffClinch:'Clinched a playoff berth',champion:'Won the league championship'};
  return `${reasons[reward.achievement]??earnedRewardLabel(reward.achievement)} · Wk. ${reward.week}`;
}

export function RewardCards({ rewards, select,selectedId }: { rewards: EarnedReward[]; select: (id: string) => void;selectedId?:string }) {
  if (!rewards.length) return null;
  return <div className="earned-reward-list">{rewards.map(reward => (
    <article className="earned-reward-card" key={reward.id}>
      <div><h3>{earnedRewardLabel(reward.achievement)}</h3><p>{rewardReason(reward)}</p><small>{reward.ready ? reward.expiresAt ? "Expires "+new Date(reward.expiresAt).toLocaleDateString() : "Expires at season end" : "Available next season"}</small></div>
      <Badge tone="gold">{reward.percent}% Boost</Badge>
      <button className="button primary compact-button" disabled={!reward.ready} onClick={() => select(reward.id)}>{selectedId===reward.id?'Selected':'Claim Boost'}</button>
    </article>
  ))}</div>;
}

type Correction = { season: number; week: number; awards: (EarnedReward & { team: string; used: boolean; removed: boolean })[] };
export function RewardCorrections() {
  const leagueId = live()?.leagueId;
  const [weeks, setWeeks] = useState<Correction[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function load(revoke?: string) {
    setPending(true);
    const result = await auth.rpc("dev_reward_corrections", { p_league: leagueId, ...(revoke ? {p_revoke: revoke} : {}) });
    if (result.error) setError(result.error.message);
    else { setError(""); setWeeks(result.data); }
    setPending(false);
  }
  useEffect(() => { if (leagueId) void load(); }, [leagueId]);
  return <section className="panel form-panel">
    <h3>Fantasy Reward Corrections</h3>
    {error && <p role="alert">{error}</p>}
    {!pending && !error && !weeks.length && <p>No corrections to review.</p>}
    {weeks.map(week => <div key={week.season + "-" + week.week}>
      <h4>{week.season} · Week {week.week}</h4>
      {week.awards.map(award => <div className="member-row" key={award.id}>
        <span>{award.team} · {earnedRewardLabel(award.achievement)} · {award.percent}%</span>
        {award.removed ? <Badge>Removed</Badge> : award.used ? <Badge>Redeemed</Badge>
          : <button className="button quiet" disabled={pending} onClick={() => {
            if (window.confirm("Remove this unused reward?")) void load(award.id);
          }}>Remove Boost</button>}
      </div>)}
    </div>)}
  </section>;
}

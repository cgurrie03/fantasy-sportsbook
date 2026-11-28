import { featureCatalog } from "./featuredOptions";
import type { FeatureKind } from "./featuredOptions";
import { Icon, InfoPopover } from "./ui";
import { live } from "./live";
import { league } from "./model";
import type { Matchup } from "./model";
import type { Assignment } from "./featuredRules";
import history from "./season-context.json";

function FeatureExplanation({ matchup, assignment }: { matchup: Matchup; assignment: Assignment }) {
  const { kind, targets } = assignment;
  const opponents = [matchup.away, matchup.home];
  const recipients = opponents.filter(team => targets.includes(team.id)).map(team => team.name.trim());
  const rows: { week: number; roster: number; opponent: number; points: number; against: number }[] =
    (live() ? live().matchupHistory ?? live().spreadHistory ?? [] : history.rows).filter((row: { week: number }) => row.week < league.week);
  const prior = rows.filter(row => row.roster === matchup.away.roster_id && row.opponent === matchup.home.roster_id).sort((a,b) => b.week-a.week)[0];
  const facts: string[] = [];
  if (kind === "revenge" && prior) {
    const awayWon = prior.points > prior.against;
    facts.push(`${awayWon ? matchup.home.name : matchup.away.name} lost the previous meeting by ${Math.abs(prior.points-prior.against).toFixed(2)} in Wk. ${prior.week}.`);
  }
  if (kind === "revenge" && !prior) facts.push("A rematch after a close loss earlier this season.");
  if (kind === "streak") for (const team of opponents) {
    const games = rows.filter(row => row.roster === team.roster_id).sort((a,b) => b.week-a.week);
    let wins = 0; for (const row of games) { if (row.points <= row.against) break; wins++; }
    if (wins) facts.push(`${team.name} entered this week with ${wins} consecutive win${wins === 1 ? "" : "s"}.`);
  }
  if (kind === "playoff") facts.push(`${recipients.join(" and ") || "The selected contender"} ${recipients.length > 1 ? "are" : "is"} fighting for a playoff spot.`);
  if (kind === "rivalry") facts.push("These teams are paired as rivals in your league.");
  if (kind === "upset") {
    const opening = live()?.book.payload.openingTargets;
    const away = live() ? opening?.[matchup.away.id] : matchup.awayProjection;
    const home = live() ? opening?.[matchup.home.id] : matchup.homeProjection;
    if (Number.isFinite(away) && Number.isFinite(home)) facts.push(`An underdog faces a top-ranked team, with a pre-game projection gap of ${Math.abs(away-home).toFixed(1)} points.`);
  }
  if (kind === "game") facts.push("This week's top matchup based on records, scoring and projected competitiveness.");
  if (kind === "tank") facts.push("Two struggling teams meet with a chance to turn their season around.");
  if (kind === "championship") facts.push("A rematch of last season's championship finalists.");
  return <p>{facts[0] || "A featured matchup under your league's rules."}</p>;
}
export function FeatureBadge({
  kind,
  label,
  boost,
  matchup,
  assignment,
}: {
  kind: FeatureKind;
  label?: string;
  boost?: number;
  matchup?: Matchup;
  assignment?: Assignment;
}) {
  const c = featureCatalog[kind];
  const badge = (
    <span
      className={"feature-badge feature-" + c.color}
      data-feature-type={kind}
    >
      <Icon name={c.icon} size={14} />
      <strong>{label || c.label}</strong>
      <small>{boost ?? c.boost}% Profit Boost</small>
    </span>
  );
  return matchup && assignment ? <InfoPopover title={label || c.label} triggerContent={badge} triggerClassName="feature-badge-button" hover>
    <FeatureExplanation matchup={matchup} assignment={assignment} />
  </InfoPopover> : badge;
}

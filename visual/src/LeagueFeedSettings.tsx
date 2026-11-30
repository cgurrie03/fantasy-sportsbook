import { feedOptions } from "./feedOptions";
import { useEffect, useState } from "react";
import { auth,live } from "./live";
import { Toggle } from "./ui";

const categories = ["Trade","This Week in History","Playoff History","Injury Report","Injury Update","Fantasy Reward",
  "Featured","Big Win","Underdog Watch","Live Score","Parlay Watch","Ticket Placed","Week Recap"];
const descriptions:Record<string,string>={
  Trade:"Completed Sleeper trades, grouped by the players and picks each team receives.",
  "This Week in History":"Notable performances and trades from this same fantasy week in earlier seasons.",
  "Playoff History":"Past playoff matchups and results from your league.",
  "Injury Report":"Players with an injury update this week. Reports stop when their game finishes.",
  "Injury Update":"Players returning from injury or receiving a new availability status.",
  "Fantasy Reward":"Earned fantasy-performance boosts and qualifying achievements.",
  Featured:"Published featured matchups, with their current moneylines and applicable boosts.",
  "Big Win":"Settled winning tickets that meet the profit or positive-odds threshold.",
  "Underdog Watch":"An underdog currently leading its fantasy matchup by the configured margin.",
  "Live Score":"Current fantasy matchup scores from the latest league refresh.",
  "Parlay Watch":"Open parlays with at least this many winning legs.",
  "Ticket Placed":"New tickets meeting the stake or leg-count threshold.",
  "Week Recap":"Recent league scoring leaders and notable weekly results.",
};

export function LeagueFeedSettings() {
  const leagueId=live()?.leagueId;
  const [choices,setChoices]=useState<Record<string,boolean|number>|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!leagueId)return;
    let active=true;
    void auth.rpc("dev_league_feed_preferences",{p_league:leagueId}).then(({data,error})=>{
      if(!active)return;
      if(error)setMessage(error.message);
      else setChoices(data);
    });
    return ()=>{active=false;};
  },[leagueId]);
  async function save(){
    setBusy(true);
    const {data,error}=await auth.rpc("dev_league_feed_preferences",{p_league:leagueId,p_choices:choices});
    setBusy(false);
    if(error){setMessage(error.message);return;}
    if(live())live().feedPreferences=data;
    setMessage("League feed settings saved.");
  }
  return <section className="panel form-panel league-feed-settings">
    <h2>League Feed</h2>
    {choices && <>
      <div className="feed-setting-list">{categories.map(category=><section className="feed-setting" key={category}>
        <div className="feed-setting-heading">
          <span className="slate-headline-category" data-category={category}>{category}</span>
          <Toggle label="Show" note={category} disabled={busy} checked={choices[category]!==false}
            onChange={()=>setChoices({...choices,[category]:choices[category]===false})}/>
        </div>
        <p className="feed-setting-description">{descriptions[category]}</p>
        {choices[category]!==false && <div className="feed-setting-options">{feedOptions.filter(option=>option.category===category).map(option=>
          "min" in option ? <label className="feed-setting-number" key={option.key}>{option.label}
            <input type="number" min={option.min} max={option.max} step={1} disabled={busy}
              value={Number(choices[option.key] ?? option.defaultValue)}
              onChange={event=>{const value=event.target.valueAsNumber;if(Number.isFinite(value))setChoices({...choices,[option.key]:value});}}/>
          </label> : <Toggle key={option.key} label={option.label} disabled={busy}
            checked={Boolean(choices[option.key] ?? option.defaultValue)}
            onChange={()=>setChoices({...choices,[option.key]:!(choices[option.key] ?? option.defaultValue)})}/>
        )}</div>}
      </section>)}</div>
      <div className="settings-actions"><button className="button primary" disabled={busy} onClick={()=>void save()}>{busy?"Saving…":"Save Changes"}</button></div>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}

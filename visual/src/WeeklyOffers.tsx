import {useCallback,useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from "react";
import { live } from "./live";
import { american, price } from "./model";
import { deadlineLabel } from "./settings";
import { Badge } from "./ui";
import type {EarnedReward} from './RewardOffers';
import {earnedRewardLabel} from './BettingStreak';
import {offerEligibilityReason} from './boostEligibility';
import type {Pick} from './model';

export type WeeklyOffer = {
  slot: string;
  title: string;
  description?: string;
  deadline: string;
  percent: number;
  base: number | null;
  claimed: boolean;
  used: boolean;
  picks: {id: string; label: string; odds: number; subject: string; kind: string; matchup: string}[];
};

type OfferCardsProps={
  offers: WeeklyOffer[];
  onOffer: (slot: string) => void;
  rewards?:EarnedReward[];
  onRewards?:()=>void;
};
type SummaryOffer=WeeklyOffer&{rewardCount?:number;rewardReason?:string;rewardReady?:boolean};
export function WeeklyOfferCards({offers,onOffer,rewards=[],onRewards}:OfferCardsProps){
  const ordered:SummaryOffer[]=[...offers].filter(offer=>!offer.used).sort((a,b)=>Number(b.picks.length>1)-Number(a.picks.length>1));
  if(rewards.length)ordered.unshift({slot:'earned-rewards',title:rewards.length===1?'Fantasy Reward':`${rewards.length} Fantasy Rewards`,rewardCount:rewards.length,
    rewardReason:rewards.length===1?earnedRewardLabel(rewards[0].achievement)+(rewards[0].ready?'':' · Next Season'):'Earned profit boosts',rewardReady:rewards.length===1&&rewards[0].ready,percent:rewards.length===1?rewards[0].percent:0,
    deadline:'',base:null,claimed:false,used:false,picks:[]});
  return ordered.length?<WeeklyOfferCarousel key={ordered.map(offer=>offer.slot).join('|')} offers={ordered} onOffer={slot=>slot==='earned-rewards'?onRewards?.():onOffer(slot)}/>:null;
}
function WeeklyOfferCarousel({offers:ordered,onOffer}:{offers:SummaryOffer[];onOffer:(slot:string)=>void}){
  const count=ordered.length;
  const [position,setPosition]=useState(count),[step,setStep]=useState(0),[visible,setVisible]=useState(Math.min(3,count));
  const [animate,setAnimate]=useState(false),[paused,setPaused]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [reduced,setReduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [hovered,setHovered]=useState(false),[focused,setFocused]=useState(false),[hidden,setHidden]=useState(document.hidden);
  const track=useRef<HTMLDivElement>(null),viewport=useRef<HTMLDivElement>(null),timer=useRef<SVGCircleElement>(null),elapsed=useRef(0);
  const resetFrame=useRef(0);
  const touch=useRef<{x:number;y:number}|null>(null);
  const active=count?((position-count)%count+count)%count:0;
  const overflowing=step>0&&count>visible;
  const stopped=paused||hovered||focused||hidden||!overflowing;
  const restart=useCallback(()=>{elapsed.current=0;timer.current?.style.setProperty('stroke-dashoffset','1');},[]);
  const advance=useCallback((direction:number)=>setPosition(value=>reduced||!animate?count+((value-count+direction)%count+count)%count:value+direction),[reduced,animate,count]);
  const showOffer=(index:number)=>{
    if(!overflowing)return;
    restart();
    setPosition(value=>{
      const current=((value-count)%count+count)%count;
      return reduced||!animate?count+index:value+(index-current+count)%count;
    });
  };
  useLayoutEffect(()=>{
    if(!count||!viewport.current)return;
    let frame=0;
    const measure=()=>{
      const card=track.current?.firstElementChild as HTMLElement|null;
      if(!card||!track.current||!viewport.current)return;
      const gap=parseFloat(getComputedStyle(track.current).columnGap)||0;
      const width=card.getBoundingClientRect().width+gap;
      const slots=Math.max(1,Math.min(count,Math.round((viewport.current.clientWidth+gap)/width)));
      setStep(width);setVisible(slots);
      if(slots>=count)setPosition(count);
    };
    measure();
    const observer=new ResizeObserver(measure);observer.observe(viewport.current);
    frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>setAnimate(true));});
    return()=>{observer.disconnect();cancelAnimationFrame(frame);cancelAnimationFrame(resetFrame.current);};
  },[count]);
  useEffect(()=>{restart();},[active,overflowing,restart]);
  useEffect(()=>{
    const update=()=>setHidden(document.hidden);
    document.addEventListener('visibilitychange',update);
    return()=>document.removeEventListener('visibilitychange',update);
  },[]);
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>{setReduced(media.matches);if(media.matches){setPaused(true);setPosition(value=>count+((value-count)%count+count)%count);}};
    media.addEventListener('change',update);return()=>media.removeEventListener('change',update);
  },[count]);
  useEffect(()=>{
    if(stopped||count<2)return;
    let frame=0,previous=performance.now();
    const tick=(now:number)=>{
      if(document.querySelector('dialog[open]')){previous=now;frame=requestAnimationFrame(tick);return;}
      elapsed.current+=now-previous;previous=now;
      timer.current?.style.setProperty('stroke-dashoffset',String(Math.max(0,1-elapsed.current/10000)));
      if(elapsed.current>=10000)advance(1);
      else frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
  },[position,count,stopped,advance]);
  const finishLoop=()=>{
    if(!overflowing||!count||position>=count&&position<count*2)return;
    setAnimate(false);setPosition(count+active);
    resetFrame.current=requestAnimationFrame(()=>{resetFrame.current=requestAnimationFrame(()=>setAnimate(true));});
  };
  if (!count) return null;
  const copies=overflowing?[...ordered,...ordered,...ordered]:ordered;
  return <section className="weekly-offer-carousel" aria-label="Weekly Offers" aria-roledescription="carousel"
    style={{'--offer-count':Math.min(3,count)} as CSSProperties}
    onPointerEnter={event=>{if(event.pointerType==='mouse')setHovered(true);}} onPointerLeave={()=>setHovered(false)}
    onFocusCapture={event=>setFocused(event.target.matches(':focus-visible'))} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setFocused(false);}}>
   <div className="weekly-offer-summaries" ref={viewport}
    onTouchStart={event=>{touch.current={x:event.changedTouches[0].clientX,y:event.changedTouches[0].clientY};}}
    onTouchEnd={event=>{const start=touch.current;touch.current=null;if(!start||!overflowing)return;
      const dx=event.changedTouches[0].clientX-start.x,dy=event.changedTouches[0].clientY-start.y;
      if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)){restart();advance(dx<0?1:-1);}
    }}>
    <div className="weekly-offer-track" ref={track} style={{transform:`translateX(-${overflowing?position*step:0}px)`,transition:animate&&overflowing?'transform 250ms cubic-bezier(.22,1,.36,1)':'none'}}
     onTransitionEnd={event=>{if(event.target===track.current)finishLoop();}}>
    {copies.map((offer,index)=>{
      const showing=!overflowing||index>=position&&index<position+visible;
      return <article className="weekly-offer-summary" key={offer.slot+':'+index} inert={!showing} aria-hidden={!showing}
        aria-label={`${index%count+1} of ${count}: ${offer.title}`} aria-roledescription="slide">
        <div className="offer-summary-copy"><strong>{offer.title}</strong>
        <span>{offer.rewardReason??`${offer.picks.length>1?`${offer.picks.length}-Leg Parlay · `:""}${offer.percent}% Boost`}</span></div>
        <div className="offer-summary-footer">
          <span className="offer-summary-value">{offer.rewardCount===1?`${offer.percent}% Boost`:offer.used?"Used":offer.base?price(american(1+(offer.base-1)*(1+offer.percent/100))):""}</span>
          <button className="button secondary compact-button" aria-label={`${offer.rewardCount===1&&offer.rewardReady?'Claim Boost':'View Details'}: ${offer.title}`} onClick={()=>onOffer(offer.slot)}>{offer.rewardCount===1&&offer.rewardReady?'Claim Boost':'View Details'}</button>
        </div>
      </article>;
    })}
    </div>
   </div>
   {overflowing&&<div className="carousel-controls weekly-offer-controls">
    <button type="button" className="carousel-pause" aria-label={paused?'Start Offer Rotation':'Pause Offer Rotation'} onClick={()=>setPaused(value=>!value)}>
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        {paused?<path d="m5 3 7 5-7 5Z"/>:<path d="M5 3v10M11 3v10"/>}
      </svg>
    </button>
    {ordered.map((offer,index)=><button type="button" key={offer.slot} className={'carousel-dot '+(active===index?'active':'')}
      aria-label={`Show Offer ${index+1}: ${offer.title}`} aria-current={active===index?'true':undefined}
      onClick={()=>showOffer(index)}>
      {active===index&&!paused&&<svg className="carousel-timer" viewBox="0 0 20 20" aria-hidden="true">
        <circle className="timer-track" cx="10" cy="10" r="8"/>
        <circle ref={timer} className="timer-progress" cx="10" cy="10" r="8" pathLength="1"/>
      </svg>}
    </button>)}
   </div>}
  </section>;
}
const marketNames: Record<string,string> = {
  player_h2h: "Player Head-to-Head",
  position_group: "Position Group",
  player_milestone: "Player Milestone",
  player_points: "Player Fantasy Points",
  moneyline: "Moneyline",
  spread: "Spread",
  match_total: "Matchup Total",
  team_total: "Team Total",
};

type OfferQuote = {
  id: string;
  matchup_key?: string;
  home_projection?: number | string | null;
  away_projection?: number | string | null;
  metadata?: {
    slot?: string;
    player_id?: string;
    opponent_player_id?: string;
    away_player_ids?: string[];
    home_player_ids?: string[];
  };
};
type OfferPlayer = { id: string; name: string; projection?: number | null };

function withProjection(name: string, projection: number | string | null | undefined) {
  return projection != null && projection !== "" && Number.isFinite(Number(projection))
    ? `${name} (${Number(projection).toFixed(1)})`
    : name;
}

function OfferLeg({ pick }: { pick: WeeklyOffer["picks"][number] }) {
  const book = live();
  const quote = (book?.quotes as OfferQuote[] | undefined)?.find(row => row.id === pick.id);
  const players = (book?.book.payload.players ?? []) as OfferPlayer[];
  const player = (id?: string) => players.find(row => String(row.id) === String(id));
  const meta = quote?.metadata;
  const slot = meta?.slot?.replaceAll("_"," ");
  const type = marketNames[pick.kind] ?? pick.kind.replaceAll("_"," ");
  const teams = book?.book.payload.teams ?? [];
  const matchupKey = quote?.matchup_key ?? pick.matchup;
  const opponents = teams.filter((team: {matchupId?: number | string}) => String(team.matchupId) === String(matchupKey));
  const matchup = opponents.length === 2 ? opponents.map((team: {name: string}) => team.name).join(" vs. ") : pick.subject.includes(" vs ") || pick.subject.includes(" vs. ") ? pick.subject : undefined;
  let label = pick.label.replace(/\u00c2(?=\u00b7)/g,"");
  let participants: string | undefined;
  if (pick.kind === "player_h2h") {
    const [away, home] = pick.subject.split(/\s+vs\.?\s+/i);
    const awayName = player(meta?.opponent_player_id)?.name ?? away;
    const homeName = player(meta?.player_id)?.name ?? home;
    participants = awayName && homeName
      ? `${withProjection(awayName,quote?.away_projection)} vs. ${withProjection(homeName,quote?.home_projection)}`
      : pick.subject;
  }
  if (pick.kind === "position_group") {
    const names = (ids?: string[]) => (ids ?? []).flatMap(id => {
      const member = player(id);
      return member ? [withProjection(member.name,member.projection)] : [];
    }).join(", ");
    const away=names(meta?.away_player_ids), home=names(meta?.home_player_ids);
    participants=away&&home?`${away} vs. ${home}`:undefined;
  }
  if (pick.kind === "player_milestone" || pick.kind === "player_points") {
    const selected = player(meta?.player_id);
    if (selected && label.startsWith(selected.name))
      label = withProjection(selected.name,selected.projection) + label.slice(selected.name.length);
  }
  return <li>
    <span><strong>{label}</strong>
      <small className="offer-player-context">{[type,slot].filter(Boolean).join(" · ")}</small>
      {matchup && <small className="offer-matchup-context">{matchup}</small>}
      {participants && <small className="offer-player-context">{participants}</small>}
    </span>
    <b>{price(pick.odds)}</b>
  </li>;
}

export function WeeklyOfferDetails({offer,onOffer,selected=[],now}:{offer:WeeklyOffer;onOffer:(slot:string)=>void;selected?:Pick[];now:number}){
  const reason=offer.base==null&&selected.length?offerEligibilityReason(offer,selected,now,live()?.quotes):'';
  return <div className="weekly-offer-details">
    {offer.picks.length > 0 && <ul className="inline-parlay">{offer.picks.map(pick => <OfferLeg key={pick.id} pick={pick}/>)}</ul>}
    <div className="offer-price-row">
      <Badge tone="gold">{offer.percent}% Profit Boost</Badge>
      {offer.base != null && <div className="offer-odds">
        <del>{price(american(offer.base))}</del>
        <strong>{price(american(1 + (offer.base - 1) * (1 + offer.percent / 100)))}</strong>
      </div>}
    </div>
    {reason&&<p className="weekly-offer-qualification" role="status">{reason}</p>}
    <div className="offer-inline-bottom">
      <div>
        {!offer.picks.length&&<small className="offer-player-context">4+ pre-game Player Head-to-Head picks · One per fantasy matchup</small>}
        <time className="offer-expiry" dateTime={offer.deadline}>Closes {deadlineLabel(offer.deadline)}</time>
      </div>
      <button className="button primary" disabled={offer.used} onClick={() => onOffer(offer.slot)}>
        {offer.used ? "Used" : offer.base ? "Add To Slip" : offer.claimed ? !selected.length||reason?'Choose Picks':'Use Claimed Boost' : "Claim Boost"}
      </button>
    </div>
  </div>;
}

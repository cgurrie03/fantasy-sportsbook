import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import App from '/src/App';
import {WeeklyOfferCards,WeeklyOfferDetails} from '/src/WeeklyOffers';
import {LeaguePage} from '/src/AccountPages';
import {exampleTickets} from '/src/model';
import {BoostPicker} from '/src/BoostPicker';
import {RewardCards,rewardReason} from '/src/RewardOffers';
import {availableRewards,offerFitsSlip,selectionsAllowBoost} from '/src/boostEligibility';
import {earnedRewardLabel} from '/src/BettingStreak';
import '/src/styles.css';import '/src/refinements.css';import '/src/brand.css';import '/src/design-cleanup.css';
const query=new URLSearchParams(location.search);
document.documentElement.dataset.theme=query.has('dark')?'dark':'light';
localStorage.setItem('boff-visual-theme',query.has('dark')?'dark':'light');
const offers=['Sunday Spotlight','The Scoreboard Sprint','Four Corners','Ten-Point Spotlight'].map((title,index)=>({slot:'offer-'+(index+1),title,deadline:'2099-01-01',percent:25,base:index===2?null:3.4,claimed:false,used:false,picks:Array.from({length:index<2?3:index===3?1:0},(_,n)=>({id:index+'-'+n,label:'Sample selection',odds:-110,subject:'Sample matchup',kind:'moneyline',matchup:'1'}))}));
function OfferFixture(){
 const [count,setCount]=useState(4);
 (window as any).__offerCount=setCount;
 return <main style={{padding:'24px',maxWidth:'1300px',margin:'auto'}}><h1>Weekly Offers</h1><WeeklyOfferCards offers={offers.slice(0,count)} onOffer={slot=>{document.body.dataset.selectedOffer=slot;}}/></main>;
}
function RewardFixture(){
 const [rewards,setRewards]=useState<any[]>([{id:'r1',achievement:'topScorer',percent:25,week:12,season:2026,ready:true,seen:true},{id:'r2',achievement:'win5',percent:15,week:12,season:2026,ready:true,seen:true}]);
 const [chosen,setChosen]=useState(''),[details,setDetails]=useState(false),[boosted,setBoosted]=useState(false);
 (window as any).__rewards=setRewards;
 (window as any).__boosted=setBoosted;
 const picks:any[]=offers[0].picks.map(pick=>({...pick,kind:'weekly',family:'moneyline',originalOdds:boosted?-120:undefined,matchupId:'1'}));
 const available=availableRewards(rewards,Date.now());
 const choices=selectionsAllowBoost(picks)?[
  ...available.filter(reward=>reward.ready).map(reward=>({id:'reward:'+reward.id,title:earnedRewardLabel(reward.achievement),reason:rewardReason(reward),percent:reward.percent})),
  ...offers.filter(offer=>offerFitsSlip(offer,picks,Date.now())).map(offer=>({id:'offer:'+offer.slot,title:offer.title,reason:'3-Leg Offer',percent:offer.percent}))
 ]:[];
 return <main style={{padding:20,maxWidth:1000,margin:'auto'}}><h1>Reward Offers</h1>
  <WeeklyOfferCards rewards={available} offers={offers} onRewards={()=>setDetails(true)} onOffer={()=>{}}/>
  {details&&<section aria-label="Fantasy Reward Details"><RewardCards rewards={available} selectedId={chosen.slice(7)} select={id=>{setChosen('reward:'+id);setDetails(false);}}/></section>}
  <div className="slip-panel" style={{maxWidth:320,margin:'20px auto',position:'relative'}}><div className="slip-stake"><div className="stake-heading"><label htmlFor="fixture-stake">Stake</label>
   <BoostPicker choices={choices} selectedId={chosen} appliedPercent={choices.find(choice=>choice.id===chosen)?.percent??0} busy={false} onSelect={async id=>{setChosen(id);return true;}}/>
  </div><div className="stake-input"><input id="fixture-stake" aria-label="Stake"/><span>credits</span></div><button type="button" className="button primary full" style={{marginTop:15}}>Review Bet</button></div></div>
 </main>;
}
function QualificationFixture(){
 const picks:any[]=['Brock Purdy','Jacory Croskey-Merritt','Harold Fannin Jr.','Bucky Irving'].map((label,index)=>({id:'duel'+index,label,kind:'weekly',family:'player_h2h',odds:100,matchupId:'same'}));
 return <main style={{padding:20,maxWidth:560,margin:'auto'}}><h1>Four Corners</h1><WeeklyOfferDetails offer={{...offers[2],claimed:true,picks:[]}} selected={picks} now={Date.parse('2026-12-03')} onOffer={()=>{}}/></main>;
}
if(query.has('share'))exampleTickets.splice(0,exampleTickets.length,{id:'share-sample',label:'Single',stake:10,odds:-110,status:'Open',participant:'Cooper Gurrie',created:'Sample',season:'2026',week:13,picks:[{id:'share-total',label:'Over 275.5',detail:'Matchup Total',family:'match_total',kind:'weekly',odds:-110,group:'sample-game',matchupLabel:'The 20 Year Rebuild vs. Kyle Monangai'}]});
if(!query.has('offers'))history.replaceState({},'', '/1312126153980391424/'+(query.has('share')?'all-bets':'matchups'));
createRoot(document.getElementById('root')!).render(query.has('qualification')?<QualificationFixture/>:query.has('rewards')?<RewardFixture/>:query.has('offers')?<OfferFixture/>:query.has('league')?<LeaguePage tickets={[]}/>:<App/>);

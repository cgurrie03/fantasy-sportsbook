import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import App from '/src/App';
import {WeeklyOfferCards} from '/src/WeeklyOffers';
import {LeaguePage} from '/src/AccountPages';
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
if(!query.has('offers'))history.replaceState({},'', '/1312126153980391424/matchups');
createRoot(document.getElementById('root')!).render(query.has('offers')?<OfferFixture/>:query.has('league')?<LeaguePage tickets={[]}/>:<App/>);

import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {auth} from '/src/live';
import {OwnerEmailCommunications} from '/src/OwnerEmailCommunications';
import {CommunicationsSettings} from '/src/CommunicationsSettings';
import '/src/styles.css';import '/src/refinements.css';import '/src/brand.css';import '/src/design-cleanup.css';
const league='11111111-1111-4111-8111-111111111111';
const snapshot={leagueId:league,board:{market_week:13},book:{payload:{leagueName:'Exact league NAME',teams:[],players:[]}},user:{id:'fixture-user'},quotes:[],standingsWallets:[],balance:50};
(window as any).__boffLive=snapshot;
history.replaceState({},'', '/123/owner');
(auth as any).rpc=async(name:string)=>({error:null,data:name==='dev_owner_leagues'?[{id:league,name:'Exact league NAME',season:2026}]:name==='dev_owner_filtered_email_log'?{members:[],logs:[]}:name==='my_notification_preferences'?{revision:1,available:{recap:true,monday_watch:true},overrides:{}}:{}});
function Fixture(){
 const [surface,setSurface]=useState('owner'),[version,setVersion]=useState(0);
 return <main style={{padding:20}}>
  <button onClick={()=>setSurface('owner')}>Owner Communications</button>
  <button onClick={()=>setSurface('member')}>Member Communications</button>
  <button onClick={()=>{(window as any).__boffLive={...snapshot,board:undefined};setVersion(v=>v+1);}}>Missing Board</button>
  {surface==='owner'?<OwnerEmailCommunications key={version}/>:<CommunicationsSettings/>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);

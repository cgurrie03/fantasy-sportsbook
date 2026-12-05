import type {Pick,Ticket} from './model';

type ShareContext={fallbackParticipant?:string;url?:string;matchups?:{id:string;label:string}[];teams?:{id:string;name:string}[]};
const statusIcons:Record<string,string>={Won:'✅',Lost:'❌',Push:'🟠',Open:'⏳',Voided:'⚪'};
const marketNames:Record<string,string>={moneyline:'Moneyline',spread:'Spread',match_total:'Matchup Total',team_total:'',player_h2h:'Player H2H',position_group:'',player_points:'',player_milestone:'',future_champion:'Championship Winner',future_first_pick:'#1 Pick',future_playoffs:'',future_win_total:'Regular-Season Wins',future_first_clinch:'First Playoff Clinch Week',future_first_elimination:'First Playoff Elimination Week'};
const price=(value:number)=>value>0?'+'+value:String(value);
function selectionText(pick:Pick,context:ShareContext){
  let label=pick.label;
  if(pick.family==='position_group')label=label.replace(/\bStarting\s+(?=(?:QB|RB|WR|TE|K|DEF|FLEX|SUPER[ _]FLEX)s?\s*$)/i,'');
  if(pick.family?.startsWith('player_')||pick.family?.startsWith('weekly_'))label=label.replace(/\s+fantasy points\s*$/i,'');
  if(pick.family==='team_total'&&/^(Over|Under)\b/.test(label)){
    const team=context.teams?.find(team=>team.id===pick.teamId);
    label=(team?.name||'Team Not Recorded')+' · '+label;
  }
  let market=marketNames[pick.family]??(pick.detail||pick.family?.replaceAll('_',' '));
  if(pick.family==='matchup_window')market='';
  if(pick.family?.startsWith('weekly_')&&/\bteams\b/i.test(label))market=market?.replace(/^teams\s+/i,'');
  return `${statusIcons[pick.result?.status??'Open']??'⏳'} ${label}${market?' · '+market:''} · ${price(pick.odds)}`;
}
export function ticketShareText(ticket:Ticket,context:ShareContext={}):string{
  const parlay=ticket.picks.length>1;
  const groups=new Map<string,{title:string;picks:Pick[]}>();
  for(const pick of ticket.picks){
    const ids=pick.group?.split(':')??[];
    const savedTeams=ids.length===2?ids.map(id=>context.teams?.find(team=>team.id===id)?.name):[];
    const savedMatchup=savedTeams.length===2&&savedTeams.every(Boolean)?savedTeams.join(' vs. '):undefined;
    const matchup=pick.matchupLabel?.trim()||savedMatchup||context.matchups?.find(match=>match.id===pick.matchupId)?.label;
    const future=pick.kind==='future'||pick.family?.startsWith('future_');
    const needsMatchup=['moneyline','spread','match_total','team_total','player_h2h','position_group','matchup_window'].includes(pick.family);
    const title=matchup||(future?'Season Futures'+(ticket.season?' · '+ticket.season:''):needsMatchup?'Matchup Not Recorded':"Weekly Specials");
    const key=matchup?'matchup:'+matchup:future?'futures':needsMatchup?'unknown:'+(pick.matchupId||pick.group):'specials';
    if(!groups.has(key))groups.set(key,{title,picks:[]});
    groups.get(key)!.picks.push(pick);
  }
  return [
    `${ticket.participant||context.fallbackParticipant||'Boff Member'}'s boff ${parlay?'Parlay':'Single Bet'}`,
    `${parlay?ticket.picks.length+'-Leg Parlay · ':''}${price(ticket.odds)} · ${ticket.status}`,
    ...[...groups.values()].flatMap(group=>['',group.title,...group.picks.map(pick=>selectionText(pick,context))]),
    ...(context.url?['',context.url]:[]),
  ].join('\n');
}

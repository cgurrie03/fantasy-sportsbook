type Context={book:{payload:{teams:{id:string;name:string}[]}};teams?:{id:string;team_name:string}[]};
export function currentTicketParticipant(participant:{id:string;name:string},data:Context){
 const team=data.book.payload.teams.find(t=>t.id===participant.id);
 return {...participant,name:team?.name??participant.name};
}
export function currentTicketNames(row:any,data:Context){
 const current=new Map(data.book.payload.teams.map(t=>[t.id,t.name]));
 const aliases=(data.teams??[]).filter(t=>t.team_name?.length>=3&&current.has(t.id)&&current.get(t.id)!==t.team_name)
  .sort((a,b)=>b.team_name.length-a.team_name.length);
 const rename=(value:string)=>aliases.reduce((text,t)=>text.split(t.team_name).join(current.get(t.id)!),value);
 return {...row,...(!row.user_wallet_id&&current.has(row.team_id)?{bettor_display_name:current.get(row.team_id)}:{}),ticket_legs:row.ticket_legs.map((leg:any)=>{
  const c=leg.settlement_context??{},name=current.get(c.team_id),home=current.get(c.home_team_id),away=current.get(c.away_team_id);
  let selection=rename(leg.selection);
  if(name&&c.kind==='moneyline')selection=name;
  if(name&&['future_champion','future_first_pick'].includes(c.kind))selection=name;
  if(name&&c.kind==='future_playoffs')selection=name+' · '+(['yes','make','over'].includes(c.side)?'Make':'Miss')+' Playoffs';
  if(name&&c.kind==='future_win_total'&&leg.accepted_line!=null)selection=name+' · '+(c.side==='over'?'Over':'Under')+' '+leg.accepted_line+' Wins';
  if(name&&c.kind==='spread'&&leg.accepted_line!=null)selection=name+' '+(Number(leg.accepted_line)>0?'+':'')+leg.accepted_line;
  return {...leg,selection,matchup:home&&away?home+' vs. '+away:rename(leg.matchup??''),result_evidence:rename(leg.result_evidence??'')};
 })};
}

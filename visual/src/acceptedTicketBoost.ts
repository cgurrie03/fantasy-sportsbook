// Recover the ticket-level percentage from immutable accepted prices, including
// legs subsequently pushed. Individual selection boosts are already in leg odds.
export function acceptedTicketBoost(ticket:any):number{
 const decimal=(odds:number)=>odds>0?1+odds/100:1+100/Math.abs(odds);
 const legs=ticket.ticket_legs??[];
 if(!legs.length||legs.some((leg:any)=>!Number.isFinite(leg.accepted_odds)||leg.accepted_odds===0)||!Number.isFinite(ticket.accepted_combined_odds)||ticket.accepted_combined_odds===0)return 0;
 const base=legs.reduce((n:number,leg:any)=>n*decimal(leg.accepted_odds),1);
 const estimate=((decimal(ticket.accepted_combined_odds)-1)/(base-1)-1)*100;
 return Number.isFinite(estimate)&&estimate>0?Math.max(0,Math.round(estimate)):0;
}

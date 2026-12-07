import type {Ticket} from './model';
import {money,decimal,ticketOdds,ticketReturn} from './model';
import {Icon} from './ui';
export function TicketFooter({ticket,onShare}:{ticket:Ticket;onShare?:()=>void}){return (<div className="ticket-card-bottom ticket-footer">
                <div className="ticket-financials"><span>Stake <b>{money(ticket.stake)}</b></span><span>{ticket.status==='Open'?'Potential Return':ticket.status==='Push'?'Stake Returned':'Return'} <b>{money(ticket.status==='Open'?ticket.stake*decimal(ticketOdds(ticket)):ticket.status==='Lost'?0:ticketReturn(ticket))}</b></span></div>
                {onShare&&<button className="text-button ticket-share" onClick={onShare}><Icon name="share" size={15}/>{ticket.status==='Won'?'Share This Win':'Share Ticket'}</button>}
                <small className="ticket-placed">{ticket.created}</small>
                <small className="ticket-short-id" title={ticket.id}>#{ticket.id.length>12?ticket.id.slice(0,8):ticket.id}</small>
              </div>);}

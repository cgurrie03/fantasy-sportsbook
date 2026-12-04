import type {Pick} from './model';
import type {EarnedReward} from './RewardOffers';
import type {WeeklyOffer} from './WeeklyOffers';

export function availableRewards(rewards:EarnedReward[],now:number){
  return rewards.filter(reward=>!reward.expiresAt||Date.parse(reward.expiresAt)>now);
}
export function selectionsAllowBoost(picks:Pick[]){
  return picks.length>0&&picks.every(pick=>pick.originalOdds==null);
}
export function offerFitsSlip(offer:WeeklyOffer,picks:Pick[],now:number,quotes:{id:string;metadata?:{live?:boolean;cutoff?:string}}[]=[]){
  if(offer.used||Date.parse(offer.deadline)<=now||!selectionsAllowBoost(picks)||picks.some(pick=>pick.odds< -1000||pick.kind==='future'))return false;
  return offer.base!=null
    ? picks.length===offer.picks.length&&offer.picks.every(pick=>picks.some(item=>item.id===pick.id))
    : picks.length>=4&&picks.every(pick=>pick.family==='player_h2h'&&quotes.some(quote=>quote.id===pick.id&&quote.metadata?.live===false&&Date.parse(quote.metadata.cutoff??'')>now))
      &&new Set(picks.map(pick=>pick.matchupId)).size===picks.length;
}

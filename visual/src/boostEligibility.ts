import type {Pick} from './model';
import type {EarnedReward} from './RewardOffers';
import type {WeeklyOffer} from './WeeklyOffers';

export function availableRewards(rewards:EarnedReward[],now:number){
  return rewards.filter(reward=>!reward.expiresAt||Date.parse(reward.expiresAt)>now);
}
export function selectionsAllowBoost(picks:Pick[]){
  return picks.length>0&&picks.every(pick=>pick.originalOdds==null);
}
type BoostQuote={id:string;metadata?:{live?:boolean;cutoff?:string}};
export function offerEligibilityReason(offer:WeeklyOffer,picks:Pick[],now:number,quotes:BoostQuote[]=[]):string{
  if(offer.used)return 'This boost has already been used.';
  if(!(Date.parse(offer.deadline)>now))return 'This offer has closed.';
  if(!picks.length)return 'Add selections to use this boost.';
  if(!selectionsAllowBoost(picks))return 'This boost cannot be combined with already-boosted lines.';
  if(picks.some(pick=>pick.odds< -1000))return 'Each offer pick must have odds of -1000 or longer.';
  if(picks.some(pick=>pick.kind==='future'))return 'This offer applies to weekly markets, not futures.';
  if(offer.base!=null)return picks.length===offer.picks.length&&offer.picks.every(pick=>picks.some(item=>item.id===pick.id))?'':'Use the exact selections listed in this offer.';
  if(picks.some(pick=>pick.family!=='player_h2h'))return 'Choose Player Head-to-Head picks for this boost.';
  if(picks.length<4)return `Add ${4-picks.length} more Player Head-to-Head ${picks.length===3?'pick':'picks'}, each from a different fantasy matchup.`;
  const matchups=new Set(picks.map(pick=>pick.matchupId)).size;
  if(matchups!==picks.length)return `Use one player duel per fantasy matchup. Your ${picks.length} picks cover ${matchups} ${matchups===1?'matchup':'matchups'}.`;
  if(picks.some(pick=>!quotes.some(quote=>quote.id===pick.id&&quote.metadata?.live===false&&Date.parse(quote.metadata.cutoff??'')>now)))return 'Each player duel must be verified as pre-game and still open.';
  return '';
}
export function offerFitsSlip(offer:WeeklyOffer,picks:Pick[],now:number,quotes:BoostQuote[]=[]){
  return offerEligibilityReason(offer,picks,now,quotes)==='';
}

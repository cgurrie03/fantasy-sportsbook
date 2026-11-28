import {live} from './live';
import {Icon} from './ui';
import {fantasyRewards} from '../server/fantasy-rewards';
export function bettingStreak(walletId:string|undefined){return Number(walletId&&live()?.standingsWallets?.find((w:{id:string})=>w.id===walletId)?.bettingStreak)||0;}
export function StreakBadge({walletId,count}:{walletId?:string;count?:number}){
 const streak=count??bettingStreak(walletId);if(streak<1)return null;
 const label=`${streak}-week betting streak · Sign in and place an accepted bet each week. Boosts at 3, 5, 7 and 10 weeks.`;
 return <span className="betting-streak" role="img" aria-label={label} title={label}><Icon name="flame" size={15}/><span>{streak}</span></span>;
}
export function earnedRewardLabel(kind:string){return ({betting3:'3-Week Betting Streak',betting5:'5-Week Betting Streak',betting7:'7-Week Betting Streak',betting10:'10-Week Betting Streak'} as Record<string,string>)[kind]??fantasyRewards[kind as keyof typeof fantasyRewards]?.label??'Earned Reward';}

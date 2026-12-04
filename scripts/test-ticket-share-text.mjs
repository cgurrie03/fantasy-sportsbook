import assert from 'node:assert/strict';
import {ticketShareText} from '../visual/src/ticketShareText.ts';
import {sharedBetSamples,shareContext} from './fixtures/shared-bet-samples.mjs';
for(const sample of sharedBetSamples){
 const text=ticketShareText(sample.ticket,shareContext);
 assert(text.includes(shareContext.url),sample.name+' retains its short ticket link');
 assert(!text.includes('undefined')&&!text.includes('[object Object]'),sample.name);
 if(sample.ticket.picks.some(pick=>pick.family==='future_playoffs'))assert(sample.ticket.picks.length>=2,'Make/miss samples respect the two-pick minimum');
 for(const pick of sample.ticket.picks)if(pick.matchupLabel)assert(text.indexOf(pick.matchupLabel)<text.indexOf(pick.label+' ·'),sample.name+' places its matchup before the selection');
}
const total=sharedBetSamples.find(row=>row.name==='Matchup Total — Over').ticket;
assert(ticketShareText(total,shareContext).includes('The 20 Year Rebuild vs. Kyle Monangai\n⏳ Over 275.5 · Matchup Total · -110'));
const sgp=ticketShareText(sharedBetSamples.find(row=>row.name==='Same-Game Parlay').ticket,shareContext);
assert.equal(sgp.split('The 20 Year Rebuild vs. Kyle Monangai').length-1,1);
const multi=ticketShareText(sharedBetSamples.find(row=>row.name==='Multi-Game Parlay').ticket,shareContext);
assert(multi.indexOf('Diabloo vs. Hellbean')<multi.indexOf('Under 310.5'));
assert(ticketShareText(sharedBetSamples.find(row=>row.name==='Team Total').ticket,shareContext).includes('The 20 Year Rebuild · Over 137.5 · Team Total'));
const archived={...total,picks:total.picks.map(pick=>({...pick,matchupLabel:undefined,matchupId:undefined}))};
assert(ticketShareText(archived,shareContext).includes('The 20 Year Rebuild vs. Kyle Monangai'));
assert(ticketShareText(archived).includes('Matchup Not Recorded'));
assert(!ticketShareText(total).includes('https://'));
const exactName={...total,picks:[{...total.picks[0],label:'over the hill',family:'moneyline',matchupLabel:'over the hill vs. Team B'}]};
assert(ticketShareText(exactName,shareContext).includes('over the hill vs. Team B'));
assert(ticketShareText(exactName,shareContext).includes('⏳ over the hill · Moneyline'));
console.log(`PASS: ${sharedBetSamples.length} share samples; over/under matchup context, team totals, same-/multi-game grouping, archived identity fallback, statuses and short links.`);

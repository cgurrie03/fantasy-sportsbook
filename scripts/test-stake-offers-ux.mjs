import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import {chromium} from 'playwright';
import {streakBreakerExplanation} from '../visual/src/streakBreakerExplanation.ts';
import {availableRewards,offerFitsSlip,offerEligibilityReason} from '../visual/src/boostEligibility.ts';
const boostNow=Date.parse('2026-12-03T12:00:00Z'),boostPick={id:'p1',kind:'weekly',family:'moneyline',odds:-110,matchupId:'1'};
const boostOffer={slot:'offer',used:false,claimed:false,deadline:'2026-12-04',base:2,percent:25,picks:[{id:'p1'}]};
assert(offerFitsSlip(boostOffer,[boostPick],boostNow));
for(const changed of [{...boostOffer,used:true},{...boostOffer,deadline:'2026-12-02'}])assert(!offerFitsSlip(changed,[boostPick],boostNow));
for(const changed of [{...boostPick,id:'other'},{...boostPick,originalOdds:-120},{...boostPick,odds:-1100},{...boostPick,kind:'future'}])assert(!offerFitsSlip(boostOffer,[changed],boostNow));
assert.equal(availableRewards([{id:'expired',expiresAt:'2026-12-02'},{id:'valid',expiresAt:'2026-12-04'}],boostNow)[0].id,'valid');
const duels=Array.from({length:4},(_,index)=>({...boostPick,id:'duel'+index,family:'player_h2h',matchupId:String(index)}));
const duelQuotes=duels.map(pick=>({id:pick.id,metadata:{live:false,cutoff:'2026-12-04'}}));
assert(offerFitsSlip({...boostOffer,base:null},duels,boostNow,duelQuotes));
assert(!offerFitsSlip({...boostOffer,base:null},duels,boostNow,duelQuotes.map(quote=>({...quote,metadata:{...quote.metadata,live:true}}))));
assert(!offerFitsSlip({...boostOffer,base:null},duels.map(pick=>({...pick,matchupId:'same'})),boostNow,duelQuotes));
assert.equal(offerEligibilityReason({...boostOffer,base:null},duels.map(pick=>({...pick,matchupId:'same'})),boostNow,duelQuotes),'Use one player duel per fantasy matchup. Your 4 picks cover 1 matchup.');
assert.match(offerEligibilityReason({...boostOffer,base:null},duels.slice(0,3),boostNow,duelQuotes),/Add 1 more/);
assert.equal(offerEligibilityReason({...boostOffer,base:null},duels,boostNow,duelQuotes),'');
const streakTeams=[{id:'kirko',name:'KirkOOO',roster_id:5,streak:'4W'},{id:'diablo',name:'Diabloo',roster_id:8,streak:'5W'}];
assert.equal(streakBreakerExplanation(streakTeams,['kirko'],[]),'Diabloo entered this week with 5 consecutive wins.');
assert.equal(streakBreakerExplanation([...streakTeams].reverse(),['kirko'],[]),'Diabloo entered this week with 5 consecutive wins.');
const streakResults=[1,2,3,4,5].map(week=>({week,roster:8,points:100,against:80}));
assert.equal(streakBreakerExplanation(streakTeams,['kirko'],streakResults),'Diabloo entered this week with 5 consecutive wins.');
assert(streakBreakerExplanation(streakTeams,['kirko','diablo'],[]).includes('KirkOOO entered this week with 4 consecutive wins.'));
const root=process.cwd(),output=path.join(root,'visual/test-results/stake-offers');
await fs.mkdir(output,{recursive:true});
for(const extension of ['html','tsx'])await fs.copyFile(path.join(root,'scripts/fixtures/stake-offers-review.'+extension),path.join(root,'visual/test-results/stake-offers-review.'+extension));
let server,browser;
const errors=[];
try{
 let origin=process.env.STAKE_OFFERS_ORIGIN;
 if(!origin){
  server=spawn(process.execPath,[path.join(root,'visual/node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','0'],{cwd:path.join(root,'visual'),windowsHide:true,stdio:['ignore','pipe','pipe']});
  origin=await new Promise((resolve,reject)=>{let log='';const timeout=setTimeout(()=>reject(Error('Local Vite startup timed out: '+log)),30000);
   const read=data=>{log+=data.toString();const found=stripVTControlCharacters(log).match(/http:\/\/127\.0\.0\.1:\d+/);if(found){clearTimeout(timeout);resolve(found[0]);}};
   server.stdout.on('data',read);server.stderr.on('data',read);server.once('exit',code=>{clearTimeout(timeout);reject(Error('Local Vite exited: '+code+' '+log));});
  });
 }
 browser=await chromium.launch({headless:true});
 async function pageFor(width,surface='offers',motion='no-preference',dark=false){
  const page=await browser.newPage({viewport:{width,height:950},reducedMotion:motion,hasTouch:width<760});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  if(surface==='offers'){await page.clock.install({time:new Date('2026-12-02T12:00:00Z')});await page.clock.pauseAt(new Date('2026-12-02T12:00:01Z'));}
  await page.goto(origin+'/test-results/stake-offers-review.html?'+new URLSearchParams({...surface==='offers'?{offers:'1'}:{},...dark?{dark:'1'}:{}}));
  await page.locator(surface==='offers'?'.weekly-offer-carousel':'.odds-button').first().waitFor();
  if(surface==='offers')await page.clock.runFor(100);
  return page;
 }
 for(const width of [1440,390]){
  const page=await pageFor(width,'stake');
  await page.locator('.odds-button:visible').first().click();
  if(width<760)await page.locator('.mobile-slip-handle').click();
  const input=page.locator('input[id^="stake-"]:visible');
  assert.equal(await input.inputValue(),'');
  assert.equal(await page.getByText('Enter at least 1 credit with up to two decimal places.',{exact:true}).count(),0);
  const quick=amount=>page.locator('.stake-quick:visible').getByRole('button',{name:`Add ${amount} credits to stake`,exact:true});
  await quick(5).click();await quick(5).click();assert.equal(await input.inputValue(),'10');
  await input.fill('12.34');
  for(const [amount,expected] of [[5,'17.34'],[10,'27.34'],[25,'52.34'],[50,'102.34']]){await quick(amount).click();assert.equal(await input.inputValue(),expected);}
  await input.fill('91.23');assert.equal(await input.inputValue(),'91.23');
  await input.fill('');await quick(50).click();assert.equal(await input.inputValue(),'50');
  await page.screenshot({path:path.join(output,'stake-'+width+'.png')});
  await page.getByRole('button',{name:'Clear All',exact:true}).filter({visible:true}).click();
  if(width<760){await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'hidden'});}
  await page.locator('.odds-button:visible').first().click();
  if(width<760)await page.locator('.mobile-slip-handle').click();
  assert.equal(await input.inputValue(),'','A new ticket starts blank');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Page overflow at '+width);
  await page.close();
 }
 const page=await pageFor(1440);
 const active=async()=>page.locator('.weekly-offer-controls [aria-current="true"]').getAttribute('aria-label');
 const visible=async()=>page.locator('.weekly-offer-summary[aria-hidden="false"] strong').allTextContents();
 assert((await active()).startsWith('Show Offer 1:'));
 assert.equal((await visible()).length,3);
 for(const [width,columns] of [[500,1],[800,2],[1200,3]]){
  await page.locator('main').evaluate((element,width)=>{element.style.width=width+'px';},width);
  await page.waitForTimeout(350);assert.equal((await visible()).length,columns,'Cards respond to available content width');
 }
 await page.clock.runFor(9700);assert((await active()).startsWith('Show Offer 1:'));
 await page.clock.runFor(400);assert((await active()).startsWith('Show Offer 2:'));
 for(const expected of [3,4,1]){await page.clock.runFor(10000);await page.waitForTimeout(300);await page.clock.runFor(50);assert((await active()).startsWith('Show Offer '+expected+':'));}
 assert.equal((await visible())[0],'Sunday Spotlight');
 // Dot navigation crosses the same forward-moving buffer as automatic rotation.
 await page.getByRole('button',{name:'Show Offer 4: Ten-Point Spotlight',exact:true}).click();
 await page.waitForTimeout(350);await page.clock.runFor(50);
 const trackX=()=>page.locator('.weekly-offer-track').evaluate(element=>new DOMMatrix(getComputedStyle(element).transform).m41);
 const lastX=await trackX();
 await page.getByRole('button',{name:'Show Offer 1: Sunday Spotlight',exact:true}).click();
 await page.waitForTimeout(70);const crossingX=await trackX();
 assert(crossingX<lastX,'Last-to-first dot navigation continues forward instead of reversing to the start');
 await page.waitForTimeout(300);await page.clock.runFor(50);
 assert.equal((await visible())[0],'Sunday Spotlight');
 await page.mouse.move(1,1);
 await page.locator('.weekly-offer-carousel').hover();const held=await active();await page.clock.runFor(20000);assert.equal(await active(),held);
 await page.mouse.move(1,1);
 await page.getByRole('button',{name:'Show Offer 4: Ten-Point Spotlight',exact:true}).click();
 assert((await active()).startsWith('Show Offer 4:'));await page.keyboard.press('Shift+Tab');await page.mouse.move(1,1);await page.clock.runFor(15000);assert((await active()).startsWith('Show Offer 4:'),'Keyboard focus pauses rotation');
 await page.locator('body').click({position:{x:2,y:2}});await page.clock.runFor(10100);await page.waitForTimeout(300);await page.clock.runFor(50);assert((await active()).startsWith('Show Offer 1:'));
 await page.evaluate(()=>{window.fixtureHidden=true;Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.fixtureHidden});document.dispatchEvent(new Event('visibilitychange'));});
 const hidden=await active();await page.clock.runFor(20000);assert.equal(await active(),hidden);
 await page.evaluate(()=>{window.fixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
 await page.clock.runFor(10100);assert((await active()).startsWith('Show Offer 2:'));
 await page.screenshot({path:path.join(output,'offers-desktop.png')});
 await page.evaluate(()=>window.__offerCount(3));await page.clock.runFor(100);
 assert.equal(await page.locator('.weekly-offer-controls').count(),0,'All three visible offers remain static');
 assert.equal((await visible()).length,3);const staticThree=await trackX();await page.clock.runFor(30000);assert.equal(await trackX(),staticThree);
 await page.evaluate(()=>window.__offerCount(2));await page.clock.runFor(100);
 assert.equal((await visible()).length,2);assert.equal(await page.locator('.weekly-offer-controls').count(),0);
 const staticTwo=await trackX();await page.clock.runFor(30000);assert.equal(await trackX(),staticTwo,'Two visible offers do not auto-rotate');
 assert.equal(await page.locator('.weekly-offer-summary').count(),2,'Static offers do not render loop copies');
 // A narrow desktop content area shows one card: rotation is required there too.
 await page.locator('main').evaluate(element=>{element.style.width='500px';});await page.waitForTimeout(350);await page.clock.runFor(100);
 assert.equal((await visible()).length,1);assert.equal(await page.locator('.weekly-offer-controls').count(),1);
 await page.clock.runFor(10100);assert((await active()).startsWith('Show Offer 2:'));
 // Expanding back to two visible cards stops and resets to the natural order.
 await page.locator('main').evaluate(element=>{element.style.width='1200px';});await page.waitForTimeout(350);await page.clock.runFor(100);
 assert.equal(await page.locator('.weekly-offer-controls').count(),0);assert.equal((await visible())[0],'Sunday Spotlight');
 await page.clock.runFor(30000);assert.equal(await trackX(),0);
 await page.evaluate(()=>window.__offerCount(1));await page.clock.runFor(100);
 assert.equal(await page.locator('.weekly-offer-controls').count(),0);assert.equal((await visible()).length,1);
 await page.evaluate(()=>window.__offerCount(0));assert.equal(await page.locator('.weekly-offer-carousel').count(),0);
 await page.close();
 for(const [width,motion,dark] of [[390,'no-preference',false],[320,'reduce',true]]){
  const mobile=await pageFor(width,'offers',motion,dark);
  assert.equal(await mobile.locator('.weekly-offer-summary[aria-hidden="false"]').count(),1);
  await mobile.getByRole('button',{name:'Show Offer 3: Four Corners',exact:true}).tap();await mobile.clock.runFor(100);await mobile.waitForTimeout(300);
  await mobile.getByRole('button',{name:'View Details: Four Corners',exact:true}).tap();assert.equal(await mobile.evaluate(()=>document.body.dataset.selectedOffer),'offer-3');
  if(motion==='reduce'){assert.equal(await mobile.getByRole('button',{name:'Start Offer Rotation',exact:true}).count(),1);await mobile.clock.runFor(20000);assert.equal(await mobile.locator('[aria-current="true"]').getAttribute('aria-label'),'Show Offer 3: Four Corners');}
  else {await mobile.clock.runFor(10100);assert.equal(await mobile.locator('[aria-current="true"]').getAttribute('aria-label'),'Show Offer 4: Ten-Point Spotlight','Rotation continues after touch navigation');}
  await mobile.evaluate(()=>window.__offerCount(2));await mobile.clock.runFor(100);
  assert.equal(await mobile.locator('.weekly-offer-summary[aria-hidden="false"]').count(),1);assert.equal(await mobile.locator('.weekly-offer-controls').count(),1,'Two offers still need mobile navigation');
  if(motion!=='reduce'){await mobile.clock.runFor(10100);assert((await mobile.locator('[aria-current="true"]').getAttribute('aria-label')).startsWith('Show Offer 2:'),'Two offers rotate when mobile shows only one');}
  await mobile.evaluate(()=>window.__offerCount(1));await mobile.clock.runFor(100);
  await mobile.locator('.weekly-offer-controls').waitFor({state:'detached'});
  assert.equal(await mobile.locator('.weekly-offer-controls').count(),0,'One mobile offer stays static');
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Offer page overflow at '+width);
  await mobile.screenshot({path:path.join(output,'offers-'+width+'.png')});await mobile.close();
 }
 assert.deepEqual(errors,[]);
 const standings=await browser.newPage();
 await standings.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
 await standings.goto(origin+'/test-results/stake-offers-review.html?league=1');
 const leagueTabs=standings.getByRole('tablist',{name:'League Views'});
 assert.equal(await leagueTabs.getByRole('tab').first().textContent(),'boff Standings');
 assert.equal(await leagueTabs.getByRole('tab',{name:'boff Standings',exact:true}).getAttribute('aria-selected'),'true');
 await leagueTabs.getByRole('tab',{name:'Sleeper Standings',exact:true}).click();
 assert.equal(await leagueTabs.getByRole('tab',{name:'Sleeper Standings',exact:true}).getAttribute('aria-selected'),'true');
 await standings.close();
 for(const width of [1440,390]){
  const sharePage=await browser.newPage({viewport:{width,height:950},hasTouch:width<760});
  await sharePage.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await sharePage.addInitScript(()=>{
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.fixtureCopied=text;}}});
   Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.fixtureShared=data;}});
  });
  await sharePage.goto(origin+'/test-results/stake-offers-review.html?share=1');
  await sharePage.getByRole('button',{name:'Share Ticket',exact:true}).click();
  const dialog=sharePage.locator('dialog[open]');
  const sms=await dialog.getByRole('link',{name:'Text',exact:true}).getAttribute('href');
  const message=decodeURIComponent(sms.slice(sms.indexOf('body=')+5));
  assert(message.includes('The 20 Year Rebuild vs. Kyle Monangai\n⏳ Over 275.5 · Matchup Total · -110'));
  await dialog.getByRole('button',{name:'Copy',exact:true}).click();
  assert.equal(await sharePage.evaluate(()=>window.fixtureCopied),message);
  await dialog.getByRole('button',{name:'More',exact:true}).click();
  assert.equal(await sharePage.evaluate(()=>window.fixtureShared.text),message);
  await sharePage.close();
 }
 for(const width of [1440,390,320]){
  const rewardPage=await browser.newPage({viewport:{width,height:950},hasTouch:width<760});
  rewardPage.on('pageerror',error=>errors.push(error.message));
  await rewardPage.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await rewardPage.goto(origin+'/test-results/stake-offers-review.html?rewards=1'+(width===320?'&dark=1':''));
  const visibleCards=rewardPage.locator('.weekly-offer-summary[aria-hidden="false"]');
  assert.equal(await visibleCards.first().locator('strong').textContent(),'2 Fantasy Rewards');
  await rewardPage.getByRole('button',{name:'View Details: 2 Fantasy Rewards',exact:true}).click();
  const details=rewardPage.getByRole('region',{name:'Fantasy Reward Details'});
  assert.equal(await details.locator('.earned-reward-card').count(),2);
  await details.getByRole('button',{name:'Claim Boost',exact:true}).first().click();
  const toggle=rewardPage.locator('.boost-count');
  assert.equal((await toggle.textContent()).trim(),'','Only the boost icon is visible');
  const toggleBox=await toggle.boundingBox(),headingBox=await rewardPage.locator('.stake-heading').boundingBox();
  assert(Math.abs(toggleBox.x+toggleBox.width-headingBox.x-headingBox.width)<2,'Boost icon aligns with the right edge of stake entry');
  assert((await toggle.getAttribute('aria-label')).includes('25% applied'));
  await toggle.click();await rewardPage.waitForTimeout(250);
  assert.equal(await rewardPage.getByRole('region',{name:'Available Profit Boosts'}).getByRole('button',{name:/Scorer/}).getAttribute('aria-pressed'),'true');
  await rewardPage.getByRole('button',{name:/5-Game Win Streak/}).click();
  assert((await toggle.getAttribute('aria-label')).includes('15% applied'));
  await toggle.click();await rewardPage.getByRole('button',{name:'Remove Boost',exact:true}).click();
  await toggle.click();await rewardPage.getByRole('button',{name:/Sunday Spotlight.*3-Leg Offer/}).click();
  assert((await toggle.getAttribute('aria-label')).includes('25% applied'));
  await toggle.click();await rewardPage.waitForTimeout(250);
  const pickerBounds=await rewardPage.locator('.boost-options').boundingBox(),panelBounds=await rewardPage.locator('.slip-panel').boundingBox();
  assert(pickerBounds.y+pickerBounds.height<=panelBounds.y+panelBounds.height,'Boost actions fit inside the clipped bet-slip panel');
  await rewardPage.screenshot({path:path.join(output,'boost-picker-'+width+'.png')});
  await rewardPage.getByRole('button',{name:'Remove Boost',exact:true}).click();
  await toggle.click();await toggle.press('Escape');assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  await rewardPage.evaluate(()=>window.__rewards([{id:'r1',achievement:'topScorer',percent:25,week:12,season:2026,ready:true,seen:true}]));
  await visibleCards.first().getByText('Fantasy Reward',{exact:true}).waitFor();
  assert.equal(await visibleCards.first().locator('strong').textContent(),'Fantasy Reward');
  assert((await visibleCards.first().textContent()).includes('Top Scorer of the Week'));
  await rewardPage.evaluate(()=>window.__rewards([]));
  await visibleCards.first().getByText('Sunday Spotlight',{exact:true}).waitFor();
  assert.equal(await visibleCards.first().locator('strong').textContent(),'Sunday Spotlight');
  await rewardPage.evaluate(()=>window.__boosted(true));
  await rewardPage.getByRole('button',{name:'0 boosts available',exact:true}).waitFor();
  assert((await toggle.getAttribute('aria-label')).startsWith('0 boosts'));
  assert(await rewardPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Reward/boost layout overflow at '+width);
  await rewardPage.goto(origin+'/test-results/stake-offers-review.html?qualification=1');
  assert.equal(await rewardPage.getByRole('status').textContent(),'Use one player duel per fantasy matchup. Your 4 picks cover 1 matchup.');
  assert((await rewardPage.locator('.offer-player-context').textContent()).includes('One per fantasy matchup'));
  await rewardPage.screenshot({path:path.join(output,'offer-qualification-'+width+'.png')});
  await rewardPage.close();
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: desktop/mobile blank stakes, additive presets and cents, manual entry, clear/reset, 10-second offer loop, dot navigation, hover/focus/hidden pauses, changing lists, reduced motion, details actions and layout. No hosted requests or real bets.');
}finally{await browser?.close();server?.kill();}

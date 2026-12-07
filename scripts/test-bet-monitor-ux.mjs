import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {stripVTControlCharacters} from 'node:util';import {chromium} from 'playwright';
await fs.mkdir('visual/test-results/bet-monitor',{recursive:true});for(const ext of ['html','tsx'])await fs.copyFile('scripts/fixtures/bet-monitor-review.'+ext,'visual/test-results/bet-monitor-review.'+ext);
let server,browser;
try{
 server=spawn(process.execPath,[path.resolve('visual/node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','0'],{cwd:path.resolve('visual'),windowsHide:true,stdio:['ignore','pipe','pipe']});
 const origin=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Startup timeout')),30000);const read=c=>{output+=c;const match=stripVTControlCharacters(output).match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0]);}};server.stdout.on('data',read);server.stderr.on('data',read);});
 browser=await chromium.launch({headless:true});
 for(const width of [1440,390,320])for(const theme of ['light','dark']){
  const page=await browser.newPage({viewport:{width,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.request().resourceType()==='image'?r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#c7b270"/><circle cx="24" cy="17" r="10" fill="#1d4035"/><path d="M6 48a18 18 0 0 1 36 0" fill="#1d4035"/></svg>'}):r.abort());await page.goto(origin+'/test-results/bet-monitor-review.html?theme='+theme);
  await page.getByLabel('Bet Progress').first().waitFor();assert.equal(await page.locator('.bet-monitor').count(),8);
  assert.equal(await page.locator('.h2h-pick-label>span').first().textContent(),'Jaxon Smith-Njigba To Score More');assert.equal(await page.locator('.h2h-pick-opponent').textContent(),'vs. Jacory Croskey-Merritt');
  assert(await page.locator('.bet-monitor-outcome').first().evaluate(el=>el.getBoundingClientRect().top>=el.previousElementSibling.getBoundingClientRect().bottom-1),'Spread outcome on its own line');
  assert(await page.locator('.bet-monitor-time').first().evaluate(el=>el.getBoundingClientRect().top>=el.previousElementSibling.getBoundingClientRect().bottom-1),'Game time on its own line');
  assert.equal(await page.locator('.bet-monitor-avatar:visible').count(),2,'Player photos remain visible on mobile');assert((await page.locator('body').textContent()).includes('8:15'));

  assert(!(await page.locator('body').textContent()).includes('Remaining'));assert(!(await page.locator('body').textContent()).includes('tie pushes'));
  const overlap=await page.locator('.bet-monitor-row').evaluateAll(rows=>rows.filter(row=>{const a=row.querySelector('.bet-monitor-identity').getBoundingClientRect(),b=row.querySelector('.bet-monitor-numbers').getBoundingClientRect();return a.right>b.left+1;}).length);assert.equal(overlap,0,'No score/name overlap');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No page overflow');
  const footer=await page.locator('.ticket-footer').evaluate(el=>{const at=s=>el.querySelector(s).getBoundingClientRect();return {time:at('.ticket-placed').top,id:at('.ticket-short-id').top,share:at('.ticket-share').top,financial:at('.ticket-financials').top}});assert(Math.abs(footer.time-footer.id)<2);assert(footer.share<footer.id);assert(footer.financial<footer.time);
  await page.screenshot({path:`visual/test-results/bet-monitor/${width}-${theme}.png`,fullPage:true});assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: live/settled matchup, team total, H2H awaiting opponent, weekly specials and footer layouts at 1440/390/320 in light/dark with no overlap.');
}finally{await browser?.close();server?.kill();}

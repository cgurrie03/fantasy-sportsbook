import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import {chromium} from 'playwright';
const root=process.cwd();
await fs.mkdir('visual/test-results/communications',{recursive:true});
for(const ext of ['html','tsx'])await fs.copyFile(`scripts/fixtures/communications-review.${ext}`,`visual/test-results/communications-review.${ext}`);
let server,browser;
try{
 server=spawn(process.execPath,[path.resolve('visual/node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','0'],{cwd:path.join(root,'visual'),windowsHide:true,stdio:['ignore','pipe','pipe']});
 const origin=await new Promise((resolve,reject)=>{
  let log='';const timer=setTimeout(()=>reject(Error('Vite startup timeout')),30000);
  const read=chunk=>{log+=chunk;const match=stripVTControlCharacters(log).match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0]);}};
  server.stdout.on('data',read);server.stderr.on('data',read);server.once('exit',code=>{clearTimeout(timer);reject(Error('Vite exited '+code));});
 });
 browser=await chromium.launch({headless:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await page.goto(origin+'/test-results/communications-review.html');
  const selector=page.getByLabel('Email Type',{exact:true});
  await selector.waitFor();
  assert.equal(await selector.locator('option').count(),10);
  for(const option of await selector.locator('option').evaluateAll(options=>options.map(option=>option.value))){
   const before=await page.locator('iframe').getAttribute('srcdoc');
   await selector.selectOption(option);
   if(option!=='settled'||!before.includes('Ticket Settled'))await page.waitForFunction(before=>document.querySelector('iframe')?.srcdoc!==before,before);
   const frame=page.frameLocator('iframe[title="Email Template Preview"]');
   await frame.locator('h1').waitFor({state:'visible'});
   if(option==='opening')await frame.getByText('Week 13',{exact:true}).waitFor();
   assert((await frame.locator('body').innerText()).includes('Exact league NAME'));
   assert.deepEqual(errors,[],'Template '+option+' crashed');
  }
  await page.getByRole('button',{name:'Missing Board',exact:true}).click();
  await page.frameLocator('iframe').getByText('Week 10',{exact:true}).waitFor();
  assert.deepEqual(errors,[],'Missing board crashed preview');
  await page.getByRole('button',{name:'Member Communications',exact:true}).click();
  await page.getByRole('button',{name:'Save Preferences',exact:true}).waitFor();
  assert.deepEqual(errors,[],'Member preferences crashed');
  await page.screenshot({path:`visual/test-results/communications/member-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Owner Communications',exact:true}).click();
  await page.getByRole('heading',{name:'Email Templates',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('PASS: owner Communications opens; all ten previews render with the live top-level board shape and correct week; missing-board fallback and member Communications work on desktop/mobile. No hosted requests.');
}finally{await browser?.close();server?.kill();}

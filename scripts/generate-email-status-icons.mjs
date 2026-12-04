import fs from 'node:fs/promises';
import {chromium} from 'playwright';
// Rasterize at 4x the display size: email clients get sharp, opaque status marks.
const shapes={
 won:'<circle cx="12" cy="12" r="11" fill="#173d32"/><path d="m6.5 12 3.6 3.6 7.4-8" stroke="#e8c778"/>',
 lost:'<circle cx="12" cy="12" r="11" fill="#a23e34"/><path d="m8 8 8 8m0-8-8 8" stroke="#ffffff"/>',
 open:'<circle cx="12" cy="12" r="10" fill="#ffffff" stroke="#53675d"/><path d="M12 6v6l4 2" stroke="#173d32"/>',
 push:'<circle cx="12" cy="12" r="11" fill="#806026"/><path d="M7 12h10" stroke="#ffffff"/>',
 voided:'<circle cx="12" cy="12" r="10" fill="#ffffff" stroke="#53675d"/><path d="m6 18 12-12" stroke="#53675d"/>',
};
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:96,height:96},deviceScaleFactor:1});
 const dir='visual/public/email-icons/v2';await fs.mkdir(dir,{recursive:true});
 const bundle={};
 for(const [name,shape] of Object.entries(shapes)){
  await page.setContent(`<html><body style="margin:0;background:transparent"><svg width="96" height="96" viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">${shape}</svg></body></html>`);
  const png=await page.screenshot({omitBackground:true});
  await fs.writeFile(`${dir}/leg-${name}.png`,png);bundle[`leg-${name}.png`]=png.toString('base64');
 }
 await fs.writeFile('visual/server/email-status-icons.json',JSON.stringify(bundle,null,2)+'\n');
}finally{await browser.close();}

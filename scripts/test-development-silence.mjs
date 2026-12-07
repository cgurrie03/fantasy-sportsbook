import assert from 'node:assert/strict';import fs from 'node:fs/promises';import vm from 'node:vm';import ts from 'typescript';import {PGlite} from '@electric-sql/pglite';import delivery from '../visual/api/notification-delivery.mjs';
const oldEnv={...process.env},oldFetch=fetch;let network=0,sends=0,receipts=0;
try{
 Object.assign(process.env,{BOFF_RELEASE_TARGET:'development',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_X7XPj0svAnCB9TWU7JQ1EvDjSlts',SUPABASE_URL:'https://whlcnlacueweaqpsupqs.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-only',RESEND_API_KEY:'fixture-only'});
 globalThis.fetch=async()=>{network++;throw Error('Delivery attempted in Development');};
 const output={};const res={setHeader(){},status(code){output.status=code;return this},json(body){output.body=body;return this}};
 for(const action of ['deliver','confirmation']){await delivery({method:'POST',headers:{authorization:'Bearer '+'a'.repeat(64)},body:{action,ticketId:'11111111-1111-4111-8111-111111111111'}},res);assert.equal(output.status,503);}
 assert.equal(network,0,'Development cannot reach mail provider or claim its queue');
 const exports={};vm.runInNewContext(ts.transpileModule(await fs.readFile('visual/server/notification-push.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,URL,require:name=>name.includes('push-target')?{pushTarget:()=>'/'}:{__esModule:true,default:{sendNotification:async()=>{sends++;}}}});
 const device={id:'fixture',endpoint:'https://web.push.apple.com/fixture',keys:{auth:'fixture',p256dh:'fixture'}};
 await exports.deliverPush(async()=>{receipts++;},'league','opening:fixture',device,{},'Fixture','https://dev.sportsbook.coopergurrie.com');assert.equal(sends,0);assert.equal(receipts,0,'No false push-delivery receipt');
 const db=new PGlite();try{
  await db.exec(`create function public.application_environment_identity() returns jsonb language sql as $$select jsonb_build_object('environment',coalesce(current_setting('fixture.environment',true),'development'),'project_ref','whlcnlacueweaqpsupqs')$$;create table audit(id int);create function public.dev_member_verification_resend(uuid,uuid) returns text language plpgsql as $$BEGIN PERFORM pg_advisory_xact_lock(1);INSERT INTO audit VALUES(1);RETURN 'fixture@example.invalid';END$$;`);
  const sql=await fs.readFile('visual/server/development-silent-communications.sql','utf8');await db.exec(sql);await db.exec(sql);
  await assert.rejects(db.query("select public.dev_member_verification_resend('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111')"),/Verification delivery is disabled in Development/);
  assert.equal((await db.query('select count(*) n from audit')).rows[0].n,0);
  // A local fixture verifies the existing non-Development branch is preserved.
  await db.exec("set fixture.environment='production'");assert.equal((await db.query("select public.dev_member_verification_resend('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111') v")).rows[0].v,'fixture@example.invalid');
 }finally{await db.close();}
 console.log('PASS: Development email/confirmation provider calls=0; push calls=0; verification resend blocked before audit/address release; repeat-safe migration; no live invitations or messages.');
}finally{globalThis.fetch=oldFetch;for(const key of Object.keys(process.env))if(!(key in oldEnv))delete process.env[key];Object.assign(process.env,oldEnv);}

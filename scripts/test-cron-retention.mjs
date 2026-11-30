import fs from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
const source=await fs.readFile('visual/server/cron-retention-efficiency.sql','utf8');
const statement=source.match(/\$new\$([\s\S]*?)\$new\$/)?.[1];assert.ok(statement);
const db=new PGlite();
try{
 await db.exec(`CREATE SCHEMA cron;CREATE TABLE cron.job(jobid bigint PRIMARY KEY,jobname text);
 CREATE TABLE cron.job_run_details(jobid bigint,runid bigint,status text,start_time timestamptz,end_time timestamptz,PRIMARY KEY(jobid,runid));
 INSERT INTO cron.job VALUES(1,'sportsbook-weekly-worker'),(2,'boff-production-live-refresh'),(3,'unrelated-job');
 INSERT INTO cron.job_run_details SELECT 1,n,'succeeded',now()-interval '40 days',now()-interval '40 days' FROM generate_series(1,1200)n;
 INSERT INTO cron.job_run_details SELECT 3,n,'succeeded',now()-interval '40 days',now()-interval '40 days' FROM generate_series(1,20)n;
 INSERT INTO cron.job_run_details VALUES(2,1,'succeeded',now()-interval '6 days',now()-interval '6 days'),
 (2,2,'failed',now()-interval '20 days',now()-interval '20 days'),(2,3,'running',now()-interval '40 days',null),
 (2,4,'failed',now()-interval '31 days',now()-interval '31 days');`);
 const first=await db.exec(statement);assert.equal(first[0].affectedRows,500);
 const rows=(await db.query('select jobid,runid from cron.job_run_details')).rows;
 assert.equal(rows.filter(r=>r.jobid===3).length,20,'Other jobs are protected even when run IDs overlap');
 assert.ok(rows.some(r=>r.jobid===2&&r.runid===1),'Recent success retained');
 assert.ok(rows.some(r=>r.jobid===2&&r.runid===2),'Failure retained for thirty days');
 assert.ok(rows.some(r=>r.jobid===2&&r.runid===3),'Unfinished runs retained');
 assert.ok(rows.some(r=>r.jobid===2&&r.runid===4),'Older failure follows older success in oldest-first batch');
 await db.exec(statement);await db.exec(statement);
 assert.equal((await db.query('select count(*)::int n from cron.job_run_details')).rows[0].n,23);
 console.log('PASS: materialized 500-row batches, exact physical-row deletion, oldest-first processing, success/failure retention, unrelated-job and unfinished-run protection.');
}finally{await db.close();}

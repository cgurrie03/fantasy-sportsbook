import {spawn} from 'node:child_process';
const scripts=['scripts/release-source-scan.mjs','scripts/test-ticket-share-text.mjs','scripts/test-production-worker.mjs','scripts/test-production-package.mjs',
 'visual/scripts/account-isolation-tests.mjs','visual/scripts/book-request-history-tests.mjs','visual/scripts/live-book-access-tests.mjs',
 'visual/scripts/intake-api-tests.mjs','visual/scripts/member-invitation-api-tests.mjs','visual/scripts/refresh-push-tests.mjs',
 'visual/scripts/live-policy-tests.mjs','visual/scripts/live-team-pricing-tests.mjs','visual/scripts/weekly-rollover-tests.mjs','visual/scripts/fantasy-rewards-tests.mjs',
 'visual/scripts/weekly-reward-results-tests.mjs','visual/scripts/playoff-timing-tests.mjs','visual/scripts/futures-timing-window-tests.mjs','scripts/test-email-switcher.mjs',
 'scripts/test-development-silence.mjs','scripts/test-production-communications.mjs','scripts/test-email-template-review.mjs','scripts/test-communications-screen.mjs','scripts/test-email-offer-review.mjs','scripts/test-bet-monitor.mjs','scripts/test-bet-monitor-ux.mjs','scripts/test-game-windows.mjs','scripts/test-game-windows-ux.mjs','scripts/test-player-participation.mjs','scripts/test-timely-settlement.mjs','scripts/test-stake-offers-ux.mjs','scripts/test-betting-streaks.mjs','scripts/test-streak-policy.mjs','scripts/test-shared-refresh.mjs','scripts/test-cron-retention.mjs','scripts/test-current-ticket-names.mjs','scripts/test-legacy-bettor-display.mjs','visual/scripts/storage-run.mjs'];
for(const script of scripts){
 await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[script],{windowsHide:true,stdio:'inherit'});
  child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error(`${script} failed (${code})`)));
 });
}
console.log('PASS: portable visual/Production-source qualification. Native-backup/browser-hosted/device acceptance remains separate.');

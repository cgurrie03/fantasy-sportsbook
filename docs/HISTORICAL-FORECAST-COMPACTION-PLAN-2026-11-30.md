# Protected historical forecast compaction plan

The November 30 read-only Production inventory measured approximately 384 MiB allocated to the database. Three historical tables account for approximately 281 MiB: model_forecast_runs (218 MiB), forecast_snapshots (36 MiB), and live_forecast_runs (28 MiB). Allocated relation bytes include indexes and TOAST/free space; they are not a measurement of reclaimable live payload.

No historical forecast, accepted ticket, ledger, result evidence, Auth identity or balance was deleted or rewritten in this release. The old worker is disabled. Current worker payloads remain bounded and unchanged values are not rewritten. Short-lived board deltas replace downloading full unchanged snapshots.

The next historical conversion must:

1. Take a fresh encrypted recovery checkpoint, with verified hashes and restore evidence.
2. Inventory references and payload shapes in bounded primary-key batches. Record baseline ticket/leg/ledger content hashes, row counts, held futures and balance totals.
3. Preserve accepted settlement inputs, published pregame/ATS provenance, unresolved outcomes and forecast evaluation references. Exclude active/open/leased rows and unsupported payload shapes.
4. Deduplicate only immutable repeated context into the existing receipt/evidence stores. Retain source IDs and a reversible row-to-archive manifest. Preserve useful weekly model summaries rather than simply truncating old JSON.
5. Rehearse conversion against a disposable restored database. Require equal ticket outcomes, historical displays, wallet totals and integrity checks, plus rollback verification.
6. Perform bounded resumable conversion outside games, with lock and statement timeouts and explicit progress. Stop on any reference or invariant mismatch.
7. Measure live payload and allocated storage separately. Ordinary vacuum may reuse space without shrinking the disk file. Do not run VACUUM FULL or an equivalent blocking rewrite as part of routine cleanup.

Completed efficiency work in this release: publication computes team completion once per team; maintenance caches invariant FK metadata once per call; Boff cron diagnostic retention runs in bounded batches of 2,000, keeping routine success history for 7 days and failures for 30 days. Financial records are outside this retention scope. Browser price GETs coalesce across tabs; personalized account refreshes and mutations bypass the shared cache.

Remaining acceptance: a real game-window IO/latency sample, and physical-device rendering/push delivery. Historical allocated storage does not establish current Disk IO budget or a current exhaustion incident.

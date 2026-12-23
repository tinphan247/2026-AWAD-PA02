# PA#5 self-assessment

Team: Phan Trung Tín (23120372), Minh Tuệ (23120398), Nguyễn Sơn Tùng (23120399).

Repository: <https://github.com/tinphan247/2026-AWAD-PA02>

**Draft, 16 December 2026.** Claim marks only after the team verifies the
evidence for the submitted build. Use the confirmed total in the ZIP filename.

| Criterion | Max | Claimed | Evidence and release verification |
| --- | ---: | ---: | --- |
| C1. Public deployment | 10 | Pending | [PA5 deployment and rollback](PA5.md#c1--xem-phiên-bản-và-triển-khai), [worker runbook](docs/worker-ops.md). Verify HTTPS, matching web / worker / tag SHA and the marking accounts. |
| C2. Publishing, appeals and real-time results | 20 | Pending | [PR #64](https://github.com/tinphan247/2026-AWAD-PA02/pull/64), [HTTP contract](docs/contract/pa5-web.md), [C2 integration test](test/web/postgres-store.test.js), [appeals tests](test/web/appeals.test.js), and [polling tests](test/web/status-client.test.js). Verify the six steps on the tagged public build and link the recording. |
| C3. Logs, metrics and traces | 20 | Pending | [PR #60](https://github.com/tinphan247/2026-AWAD-PA02/pull/60), [PR #61](https://github.com/tinphan247/2026-AWAD-PA02/pull/61), [PR #62](https://github.com/tinphan247/2026-AWAD-PA02/pull/62), [PR #63](https://github.com/tinphan247/2026-AWAD-PA02/pull/63), [trace test](test/obs/trace-e2e.test.js), and [SLO test](test/obs/slo-alert.test.js). Live deployment verified on `22a1775078dc` (`web-1` + `azure-1` heartbeats match, `observer` read-only verified, trace `#22` `fit-ai / Qwen-27B` `$0.000448`, SLO alert drill `id: 1` fired at `2026-12-18T09:21:11.848Z` matching `ops_logs` `id: 21` at `09:21:11.991Z`). |
| C4. Load test | 20 | Pending | [load/RESULT.md](load/RESULT.md), [container runbook](load/README.md), [PR #65](https://github.com/tinphan247/2026-AWAD-PA02/pull/65). Run 2 on the public URL (`f5a6244`, 23 Dec 14:07Z, container command): 80/80 received in a 9,996 ms window, **80/80 judged AC**, 0 lost, 0 duplicates, 0 5xx, queue drained in 301 s, p50/p95 158.6/281.3 s, 80 model calls costing $0.0358 against a $1 cap, with dashboard screenshots. Run 1 found the first bottleneck (the web had no `DATABASE_URL`). Run 2 found the second (worker `concurrency: 1`, which made the SLO alert fire). |
| C5. Incident post-mortem | 20 | Pending | [PA4 tag eval gate failed on Gemini 503](docs/postmortem/2026-12-02-pa4-tag-eval-503.md): seven sections, a timeline with a CI run or commit link on each row, the fix in [PR #52](https://github.com/tinphan247/2026-AWAD-PA02/pull/52) and `1cb8893` checked by four later passing runs, and follow-ups with owners (two done with links, three open). |
| C6. AI-LOG | 10 | Pending | [AI-LOG.md](AI-LOG.md) records assistance, rejected changes and how tests caught an incorrect clock implementation for the load runner. Link deployment and alert evidence, the incident report, and measured spend from one real lab. |
| **Total** | **100** | **Pending** | |

## What we did not manage

The public release, recorded walkthrough, load-test result and post-mortem
are still pending verification in this draft. Before submission, replace this
section with the team's confirmed omissions and link the actual evidence
for every claimed mark.

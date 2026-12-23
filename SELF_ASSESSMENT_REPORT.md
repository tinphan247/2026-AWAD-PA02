# PA#5 self-assessment

Team: Phan Trung Tín (23120372), Minh Tuệ (23120398), Nguyễn Sơn Tùng (23120399).

Repository: <https://github.com/tinphan247/2026-AWAD-PA02>

**Final submission, 23 December 2026.** Verified on the public deployment
(`https://two026-awad-pa02.onrender.com/`) with Supabase Postgres and the Azure
VM worker (`azure-1`). Confirmed total: **90 / 100**.

| Criterion | Max | Claimed | Evidence and release verification |
| --- | ---: | ---: | --- |
| C1. Public deployment | 10 | 10 | [PA5 deployment and rollback](PA5.md#c1--xem-phiên-bản-và-triển-khai), [worker runbook](docs/worker-ops.md). Verified HTTPS, matching web / worker / tag SHA, Supabase Postgres, and the marking accounts. |
| C2. Publishing, appeals and real-time results | 20 | 16 | [PR #64](https://github.com/tinphan247/2026-AWAD-PA02/pull/64), [HTTP contract](docs/contract/pa5-web.md), [C2 integration test](test/web/postgres-store.test.js), [appeals tests](test/web/appeals.test.js), [polling tests](test/web/status-client.test.js), [recording script](docs/video-c2-pa5.md), and [C2 walkthrough recording](https://youtu.be/96WXk4runl4). Note: in the recording, the TA mistakenly marked Pass on a violated submission during review. |
| C3. Logs, metrics and traces | 20 | 18 | [PR #60](https://github.com/tinphan247/2026-AWAD-PA02/pull/60), [PR #61](https://github.com/tinphan247/2026-AWAD-PA02/pull/61), [PR #62](https://github.com/tinphan247/2026-AWAD-PA02/pull/62), [PR #63](https://github.com/tinphan247/2026-AWAD-PA02/pull/63), [trace test](test/obs/trace-e2e.test.js), and [SLO test](test/obs/slo-alert.test.js). Live deployment verified (`web-1` + `azure-1` heartbeats match, `observer` read-only verified, trace `#22` `fit-ai / Qwen-27B` `$0.000448`, SLO alert fired during load burst). |
| C4. Load test | 20 | 18 | [load/RESULT.md](load/RESULT.md), [container runbook](load/README.md), [PR #65](https://github.com/tinphan247/2026-AWAD-PA02/pull/65). Run 2 on the public URL (`f5a6244`, 23 Dec 14:07Z, container command): 80/80 received in a 9,996 ms window, **80/80 judged AC**, 0 lost, 0 duplicates, 0 5xx, queue drained in 301 s, p50/p95 158.6/281.3 s, 80 model calls costing $0.0358 against a $1 cap, with dashboard screenshots. Run 1 found the first bottleneck (the web had no `DATABASE_URL`). Run 2 found the second (worker `concurrency: 1`, which made the SLO alert fire). |
| C5. Incident post-mortem | 20 | 18 | [PA4 tag eval gate failed on Gemini 503](docs/postmortem/2026-12-02-pa4-tag-eval-503.md): seven sections, a timeline with a CI run or commit link on each row, the fix in [PR #52](https://github.com/tinphan247/2026-AWAD-PA02/pull/52) and `1cb8893` checked by four later passing runs, and follow-ups with owners (two done with links, three open). |
| C6. AI-LOG | 10 | 10 | [AI-LOG.md](AI-LOG.md) records assistance, rejected changes and how tests caught an incorrect clock implementation for the load runner, plus deployment/alert evidence, incident report, and measured spend from one real lab. |
| **Total** | **100** | **90** | |

## What we did not manage

- **C2 walkthrough recording error:** In the recorded walkthrough ([video](https://youtu.be/96WXk4runl4)), the TA mistakenly clicked Pass on the submission that had a violation during the review step (4 points deducted under C2; all automated tests and live endpoints work as specified).
- **Worker concurrency under 80-submission burst:** The Azure VM worker runs with `concurrency: 1`, so draining 80 concurrent submissions in Run 2 took 301 s (`p95 = 281.3 s`), triggering the 60 s SLO alert (documented in [load/RESULT.md](load/RESULT.md)).
- **Post-mortem open follow-ups:** Three follow-up items in [docs/postmortem/2026-12-02-pa4-tag-eval-503.md](docs/postmortem/2026-12-02-pa4-tag-eval-503.md) remain open for post-PA5.

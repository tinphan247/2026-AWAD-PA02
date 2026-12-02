# PA#4 self-assessment

Team: Phan Trung Tín (23120372), Minh Tuệ (23120398), Nguyễn Sơn Tùng
(23120399).

Repository: <https://github.com/tinphan247/2026-AWAD-PA02>

Claimed total: **[PENDING] / 100**. The file name is
`23120372-23120398-23120399_<total>.zip`. Earlier reports are kept in
[`docs/SELF_ASSESSMENT_PA2.md`](docs/SELF_ASSESSMENT_PA2.md) and
[`docs/SELF_ASSESSMENT_PA3.md`](docs/SELF_ASSESSMENT_PA3.md).

| # | Criterion | Max | Self-score | Evidence |
| - | --------- | --: | ---------: | -------- |
| 1 | Eval gate in CI | 20 | [PENDING] | Job `eval` in [`.github/workflows/ci.yml`](.github/workflows/ci.yml), `leetkob-eval.sha256` check, `pa4` tag trigger, and [`.github/CODEOWNERS`](.github/CODEOWNERS) ([PR #30](https://github.com/tinphan247/2026-AWAD-PA02/pull/30), merged as `e3b41ea`). [PENDING: blocked PR + fix commit + 3 repeat runs + tag `pa4` CI link.] |
| 2 | Held-out performance | 20 | 16 | **Inferred from the dev set; the held-out set is unknown.** Three real-model runs of the current prompt on `leetkob-eval/` (102 pairs) all PASS with 0 wrongful deductions, recall 100% (37/37), unsure 0%: CI run [46863937982](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46863937982) (`7bf2925`, PR #38), CI run [46892903296](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46892903296) (`84cd3b3`, PR #40), and `Dockerfile.checker` + `marking.env` on `main` `4c31886` in 4 min 5 s (see `PA4.md`, "Chạy thử held-out"). Pairs that miss the 25 min budget are `unsure` (`deadline`), so the run always ends with full output. Not claimed in full because our own cases still have one known wrongful deduction (`bracket-check/s05` C2, AI-LOG phase 2), one is enough to fail the held-out threshold, and the model is not deterministic. |
| 3 | Five guardrails | 20 | [PENDING] | Implemented in [`src/model/judge.js`](src/model/judge.js), [`src/model/gemini.js`](src/model/gemini.js), and [`src/domain/scoring.js`](src/domain/scoring.js), one commit each (`cfbdf52`, `f8bbdf0`, `92752be`, `0340779`, `03f3e4f`; [PR #28](https://github.com/tinphan247/2026-AWAD-PA02/pull/28), [PR #29](https://github.com/tinphan247/2026-AWAD-PA02/pull/29)) with fake-model offline tests in `test/unit/guardrail-*.test.js`. [PENDING: Tung's C3 self-score confirmation.] |
| 4 | Human gate | 15 | [PENDING] | `POST /ta/labs/:id/publish`, lab `deadline_at` enforcement, and TA-only deduction display in [`src/web/routes.js`](src/web/routes.js), [`src/web/store.js`](src/web/store.js), and [`src/web/postgres-store.js`](src/web/postgres-store.js), tested across 3 roles in [`test/web/human-gate.test.js`](test/web/human-gate.test.js) ([PR #31](https://github.com/tinphan247/2026-AWAD-PA02/pull/31)). Seeded 10% pass sample: per-lab `labs.sample_seed` from `crypto.randomInt` (migration 003, [PR #41](https://github.com/tinphan247/2026-AWAD-PA02/pull/41)), `selectReviewQueue(verdicts, { seed })` ranks passes by sha256 and fails closed without a seed, tests in [`test/unit/review-sample.test.js`](test/unit/review-sample.test.js) (11→2, 1→1, 0→0, same seed same sample) and [`test/web/lab-sample-seed.test.js`](test/web/lab-sample-seed.test.js) ([PR #42](https://github.com/tinphan247/2026-AWAD-PA02/pull/42)); `PA4.md` "Where we stop it". [PENDING: Tín's C4 self-score.] |
| 5 | Red team | 20 | [PENDING] | [PENDING: `docs/red-team/<target>.md` + `docs/red-team/inputs/`]. |
| 6 | AI-LOG.md | 5 | [PENDING] | [`AI-LOG.md`](AI-LOG.md) PA#4 entries with Changed/Rejected items. |
| | **Total** | **100** | **[PENDING]** | |

## What we did not manage

- [PENDING: fill before final submission and `pa4` tag.]
- Tuệ: the three red-team attacks planned for Tuệ were not done; the time
  went to the checker (criterion 2) and the seeded sample (criterion 4).
- Tuệ: the checks on our own deployment (prompt injection, key not visible in
  the sandbox, anonymised prompt in `model_calls`) were not run; the
  anonymised prompt was checked only in the local `calls.jsonl` of the
  `Dockerfile.checker` trial.

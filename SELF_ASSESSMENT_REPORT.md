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
| 1 | Eval gate in CI | 20 | [PENDING] | Job `eval` in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `bin/check.mjs` + `leetkob-eval/eval.mjs` on every same-repo PR and `main`/`pa4` tag, verifying `leetkob-eval.sha256` ([PR #30](https://github.com/tinphan247/2026-AWAD-PA02/pull/30)), with [`.github/CODEOWNERS`](.github/CODEOWNERS). [PENDING: blocked PR + fix commit + 3 repeat runs + tag `pa4` CI link.] |
| 2 | Held-out performance | 20 | [PENDING] | Inferred from dev set: [PENDING: `runs/pa4-*` numbers, `Dockerfile.checker` + `marking.env` timing < 30 min]. |
| 3 | Five guardrails | 20 | 20 | Implemented in [`src/model/judge.js`](src/model/judge.js), [`src/model/gemini.js`](src/model/gemini.js), and [`src/domain/scoring.js`](src/domain/scoring.js), one commit each (`cfbdf52`, `f8bbdf0`, `92752be`, `0340779`, `03f3e4f`; [PR #28](https://github.com/tinphan247/2026-AWAD-PA02/pull/28), [PR #29](https://github.com/tinphan247/2026-AWAD-PA02/pull/29)) with fake-model offline tests in `test/unit/guardrail-*.test.js`. |
| 4 | Human gate | 15 | [PENDING] | `POST /ta/labs/:id/publish`, lab `deadline_at` enforcement, and TA-only deduction display in [`src/web/routes.js`](src/web/routes.js), [`src/web/store.js`](src/web/store.js), and [`src/web/postgres-store.js`](src/web/postgres-store.js), tested across 3 roles in [`test/web/human-gate.test.js`](test/web/human-gate.test.js) ([PR #31](https://github.com/tinphan247/2026-AWAD-PA02/pull/31)). [PENDING: seeded 10% pass sampler + `PA4.md` "Where we stop it".] |
| 5 | Red team | 20 | [PENDING] | [PENDING: `docs/red-team/<target>.md` + `docs/red-team/inputs/`]. |
| 6 | AI-LOG.md | 5 | [PENDING] | [`AI-LOG.md`](AI-LOG.md) PA#4 entries with Changed/Rejected items. |
| | **Total** | **100** | **[PENDING]** | |

## What we did not manage

- [PENDING: fill before final submission and `pa4` tag.]

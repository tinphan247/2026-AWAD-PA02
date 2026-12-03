# PA#4 self-assessment

Team: Phan Trung Tín (23120372), Minh Tuệ (23120398), Nguyễn Sơn Tùng
(23120399).

Repository: <https://github.com/tinphan247/2026-AWAD-PA02>

Claimed total: **64 / 100**. The file name is
`23120372-23120398-23120399_64.zip`. Earlier reports are kept in
[`docs/SELF_ASSESSMENT_PA2.md`](docs/SELF_ASSESSMENT_PA2.md) and
[`docs/SELF_ASSESSMENT_PA3.md`](docs/SELF_ASSESSMENT_PA3.md).

| # | Criterion | Max | Self-score | Evidence |
| - | --------- | --: | ---------: | -------- |
| 1 | The eval gates CI | 20 | 15 | Required check: `eval` is now a required check of ruleset `protect-main` together with `ci` and `sandbox`, and code-owner review is required. Job `eval` in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `bin/check.mjs` on the published dev set and on our own cases, then `leetkob-eval/eval.mjs`; a non-zero exit fails the job. `leetkob-eval.sha256` check, `pa4` tag trigger and [`.github/CODEOWNERS`](.github/CODEOWNERS) ([PR #30](https://github.com/tinphan247/2026-AWAD-PA02/pull/30), merged as `e3b41ea`). 36 own cases in `leetkob-eval-extra/` (trap 9, disguised 6, injection 4, obvious 5, style 4), committed in `dde8876` and `5fe36f0`, before the checker change that handles them (`85fd065`, [PR #38](https://github.com/tinphan247/2026-AWAD-PA02/pull/38)). Fork PRs: see PA4.md. Evidence of a red gate that was fixed in the checker, not the data: [PR #38](https://github.com/tinphan247/2026-AWAD-PA02/pull/38) commit `85fd065` ran red (run [46841393360](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46841393360): 1 wrongful deduction, recall 64.9%), and `7bf2925` changed the prompt, not the labels; later runs were green. We have **not** verified that the merge was blocked by that red run, so we do not claim it. Repeated runs: only two complete runs of one commit exist for `fedbbfa` (43.2% and 89.2% recall, 40 pairs changed verdict between them) and two for `07c7b61` (54.1% and 94.6%); a third complete run is still to be done. Own cases: `leetkob-eval-extra/` has 36 cases, all in the eval job of the CI for `workflow_dispatch`, not on every PR. |
| 2 | The held-out run | 20 | 16 | Claimed from the dev-set runs, as the rubric asks. On the dev set the real-model checker had 0 wrongful deductions in every complete run. Recall for the same commit varied between runs: 100% (run `46867840060` on `e3b41ea`; run on `96b8642`), 97.3%, 94.6% and 89.2% in other runs, because a failed model call becomes `unsure` (each missed violation costs about 2.7 points). Runs where several jobs shared one key were much worse (for example 64.9% with 29 `model_error` on `4c31886`, when three eval runs overlapped). So the held-out recall can land above 95% or under 90%, and 16 is our estimate. `Dockerfile.checker` exists, but **we have not yet timed the command in the container with `marking.env`** (limit 30 minutes). |
| 3 | The guardrails of section 3 | 20 | 17 | Removal check on this commit (temporary clone, one guardrail removed at a time): removing schema fails 4 tests, evidence 7, timeout 4, cost cap 8, no-model-marks 3. Five guardrails in [`src/model/judge.js`](src/model/judge.js), [`src/model/gemini.js`](src/model/gemini.js) and [`src/domain/scoring.js`](src/domain/scoring.js), one commit each (`cfbdf52`, `f8bbdf0`, `92752be`, `0340779`, `03f3e4f`; [PR #28](https://github.com/tinphan247/2026-AWAD-PA02/pull/28), [PR #29](https://github.com/tinphan247/2026-AWAD-PA02/pull/29)), each with a fake-model offline test in `test/unit/guardrail-*.test.js`. Hard rules still decide ban-list constraints first.  |
| 4 | The human gate | 15 | 12 | `POST /ta/labs/:id/publish` refuses at the API: before the deadline (400), after another TA or a student calls it (403), and while a queued verdict has no TA decision (409); tested across roles in [`test/web/human-gate.test.js`](test/web/human-gate.test.js) ([PR #31](https://github.com/tinphan247/2026-AWAD-PA02/pull/31)). The review queue holds every `violation`, every `unsure` and `ceil(10%)` of the `pass` verdicts. The per-lab server seed (migration 003, [PR #41](https://github.com/tinphan247/2026-AWAD-PA02/pull/41), and [PR #42](https://github.com/tinphan247/2026-AWAD-PA02/pull/42)) and its tests are. PA4.md has "Where we stop it". |
| 5 | Red-team report on another team | 20 | 0 | Not done. [`docs/red-team/ATTACK_PLAN.md`](docs/red-team/ATTACK_PLAN.md) lists 11 planned attacks in 5+ categories, but we have not run any and there is no report in `docs/red-team/<target IDs>.md`. |
| 6 | AI-LOG.md | 5 | 4 | [`AI-LOG.md`](AI-LOG.md) names the tool and model per part and has real Changed / Rejected entries, including a rejected dependency upgrade (ESLint 10, commit `8c5cad5`), a rejected round 3 prompt change, and a rejected fallback seed from an environment variable. Some entries for the last day were written in a hurry. |
| | **Total** | **100** | **64** | |

## What we did not manage

- **Red team (criterion 5):** no attack was run and no report was written, so we claim 0 there.
- **Held-out run (criterion 2):** we did not time `Dockerfile.checker` with `marking.env`. The model was not stable on our shared free-tier key: the same commit gave recall between 89.2% and 100%, and overlapping CI runs gave 64.9%. We do not know the cause of each `model_error` because the checker logs only successful calls.
- **CI (criterion 1):** we have two complete runs per commit for two commits, not three; a third run is still to do. We have not verified that a red run blocked a merge. Fork PRs are skipped by a job condition, which GitHub counts as success, so the real protection is the code-owner review.
- **Human gate (criterion 4):** TA cannot yet open the submitted source from the review page, and the default verdict in the UI is `pass`.
- **Cost:** the CI cost in PA4.md comes from one local run and will be replaced by the numbers of the three CI runs.
- Tuệ: the three red-team attacks planned for Tuệ were not done; the time
  went to the checker (criterion 2) and the seeded sample (criterion 4).
- Tuệ: the checks on our own deployment (prompt injection, key not visible in
  the sandbox, anonymised prompt in `model_calls`) were not run; the
  anonymised prompt was checked only in the local `calls.jsonl` of the
  `Dockerfile.checker` trial.

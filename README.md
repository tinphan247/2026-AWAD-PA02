# LeeTKOB — PA#2 harness and quality gate

PA#2 checkpoint for **CSC13114 — Advanced Web Application Development**.
This repository is the ground the LeeTKOB product stands on before the LLM
feature arrives in PA#3.

## Status

PA#2 is complete. The toolchain, health route and required CI are in place,
`POST /v1/labs/{labId}/submissions` is implemented, and its contract tests
cover success, errors, authentication, ownership and idempotency.

- Contract: [`docs/contract/post-labs-labId-submissions.md`](docs/contract/post-labs-labId-submissions.md)
- Submission links and evidence: [`PA2.md`](PA2.md)
- Self-assessment: [`SELF_ASSESSMENT_REPORT.md`](SELF_ASSESSMENT_REPORT.md)

## Requirements

- **Node.js 24 LTS** (see `.nvmrc`; CI uses the same version)
- npm 11+

## Commands

```bash
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
```

These are the exact commands CI runs. A fresh clone that follows this README
must be green. `npm test` needs no network, Docker or database.

Sandbox attack tests (PA#3 criterion 2) need Docker and run in the CI job
`sandbox`:

```bash
docker build -t leetkob-sandbox:test sandbox
npm run test:sandbox
```

## Guardrail tests (PA#4 criterion 3)

The five guardrails around the model each have a test file that uses a fake model
and no network (42 tests, about 6 seconds). Run only them:

```bash
node --test test/unit/guardrail-*.test.js
```

| Guardrail | Test file |
|---|---|
| Schema | `test/unit/guardrail-schema.test.js` |
| Evidence | `test/unit/guardrail-evidence.test.js` |
| Timeout | `test/unit/guardrail-timeout.test.js` |
| Cost cap per lab | `test/unit/guardrail-cost-cap.test.js` |
| No deduction from the model | `test/unit/guardrail-no-model-marks.test.js` |

`npm test` runs them with everything else and needs no network, Docker or
database. It takes about 1 minute 15 seconds, well under the 15-minute limit. The
hard rules still decide ban-list constraints before any model call: the pipeline
test `the judge runs the sandbox, then the hard rule, then the model` checks that
order.

## Checker command (PA#3 criterion 6)

One command line takes a dataset folder (the layout of `leetkob-eval/`) and
writes the prediction file, plus `decisions.jsonl` next to it (who decided
each pair, and whether the model was called). It works from `statement.md`
and `constraints.json` alone; `labels.jsonl` is never read.

```bash
node bin/check.mjs --dataset leetkob-eval --out runs/out/predictions.jsonl
node leetkob-eval/eval.mjs --data leetkob-eval --predictions runs/out/predictions.jsonl
```

**Model-off switch: `MODEL_OFF=1`.** Ban-list constraints are decided by the
hard rules (`src/checker/hard-rules/`, tree-sitter), every semantic
constraint is `unsure`, and no network connection is opened. Without a
`MODEL_API_KEY` the checker behaves the same way.

Docker image, run with the model off and the network cut:

```bash
docker build -f Dockerfile.checker -t leetkob-checker .
docker run --rm --network none --memory 1g --pids-limit 256 \
  --cap-drop ALL --cap-add DAC_OVERRIDE --security-opt no-new-privileges \
  -v "$PWD/leetkob-eval:/data:ro" -v "$PWD/runs/out:/out" \
  -e MODEL_OFF=1 leetkob-checker --dataset /data --out /out/predictions.jsonl
```

The image has no `USER` line, so the process is root inside the container (the
output folder you mount may belong to any uid). `--cap-drop ALL` removes every
Linux capability from that root and `--security-opt no-new-privileges` stops
the process from gaining any later. The one capability kept is
`DAC_OVERRIDE`: without it root cannot write into an output folder owned by
another uid (`EACCES` on `/out/predictions.jsonl.tmp`, checked with a volume
owned by uid 4242). If your output folder is writable by the container's uid,
you can drop it too.

Committed runs:

- [`runs/pa3-dev-model-off/`](runs/pa3-dev-model-off/README.md): the image
  above on the dev set. 0 wrongful deductions; every ban-list pair decided.
- `runs/pa3-dev/`: the real-model run, added once the model client is wired
  into the checker.

Our own cases, same layout, scored with the same `eval.mjs`:
[`leetkob-eval-extra/`](leetkob-eval-extra/README.md).

Local development:

```bash
npm run dev
```

The server listens on `127.0.0.1:3000` by default. Override with `PORT` /
`HOST`.

## Model and run time (PA#4)

- Model: `gemini-3.1-flash-lite` everywhere: the default of `bin/check.mjs`,
  the worker and `src/model/gemini.js`. List price USD 0.25 per million tokens
  in and USD 1.50 out (`src/model/cost.js`). The CI job reads the key from the
  `GEMINI_API_KEY` repository secret; the held-out run reads it from
  `marking.env` (never committed, see `.gitignore`).
- `MODEL_PROVIDER` picks the client the worker and the checker both resolve
  through `src/model/provider.js`: `gemini` (default, unchanged) or `fit-ai` /
  `openai-compat` for an OpenAI-compatible gateway such as HCMUS's FIT-AI
  service (`src/model/openai-compat.js`, Qwen-27B behind
  `https://api-fit.hcmus.edu.vn/v1` by default, overridable with
  `MODEL_BASE_URL`; see https://www.fit.hcmus.edu.vn/llm-services/). An
  unknown value fails startup instead of silently running Gemini or the model
  off. Every guardrail in `judge.js` — the cost cap check, anonymisation, the
  deadline, schema validation and evidence verification — runs the same way
  regardless of provider; only the HTTP shape differs. The same secrets rule
  applies: a FIT-AI key is read only from the environment, never committed,
  never passed into the sandbox, and never printed (brief, minimum 9).
- A priority list such as `MODEL_PROVIDER=gemini,fit-ai` uses one key per
  provider and each provider's `GEMINI_MODEL` / `FIT_AI_MODEL`; the pipeline
  default model follows the first provider. A single `fit-ai` provider uses
  `FIT_AI_API_KEY` (or `MODEL_API_KEY`) and never falls back to a Gemini key.
- The worker's FIT-AI daily cap defaults to USD 1.80, leaving USD 0.20 below the
  gateway's USD 2 key limit. It sums `model_calls` since 00:00 UTC and fails
  closed if the database read fails. The check is best effort: parallel calls
  can pass before either is recorded, so in-flight calls can exceed the app cap.
- The checker reads `MODEL_PROVIDER`, `MODEL_OFF` and the configured provider
  keys. `MODEL_OFF=1` bypasses provider/key resolution and runs hard rules only.
  Its defaults: 30 s per call, a call start
  every 4 s, up to 6 pairs waiting on the model at once, a 429 / 503 / timeout
  retried 6 times after 20 s. The wait for a slot or a retry does not count
  against the call's timeout.
- Run budget: after 25 minutes no new model call starts, and every pair left is
  written as `unsure` (reason `deadline` in `decisions.jsonl`), so a held-out
  run always ends inside its 30 minutes with one prediction per pair. The last
  line of the run prints the time taken and the unsure pairs by reason.

With the key in `marking.env` (`GEMINI_API_KEY=...` and
`MODEL_NAME=gemini-3.1-flash-lite`):

```bash
docker build -f Dockerfile.checker -t leetkob-checker .
docker run --rm --env-file marking.env \
  -v "$PWD/leetkob-eval:/data:ro" -v "$PWD/runs/out:/out" \
  leetkob-checker --dataset /data --out /out/predictions.jsonl
node leetkob-eval/eval.mjs --data leetkob-eval --predictions runs/out/predictions.jsonl
```

## Host and PA#3 dev run

- Host: the web app runs on **Render** (<https://two026-awad-pa02.onrender.com/>),
  the worker runs in **Docker** on an **Azure VM** (`leetkob-worker`, Ubuntu
  24.04, **Japan East** per [`PA3.md`](PA3.md); [`docs/azure-vm.md`](docs/azure-vm.md)
  was the initial runbook), and the database is **Neon Postgres** (Singapore).
  CI runs on GitHub-hosted `ubuntu-latest` runners.
- PA#3 dev run ([`runs/pa3-dev/`](runs/pa3-dev/)): 36 replies, 23,581 tokens in
  and 4,129 out (stored before `src/model/cost.js` had the lite price; see
  [`PA3.md`](PA3.md)).

## Project layout

```text
src/app.js                  HTTP application factory and routing
src/server.js               startServer() for tests and production
src/main.js                 process entry point
src/auth.js                 bearer token, content type and lab id parsing
src/domain/submissions.js   the 12 checks for the endpoint
src/http/                   RFC 9457 problem details and body reading
src/repo/memory.js          in-memory seed, submissions and idempotency store
test/contract/              contract tests and their shared seam
test/unit/                  unit and smoke tests
docs/contract/              frozen endpoint contract
docs/evidence/              branch protection, secret scan and contract break
.github/workflows/          required CI
```

## Scope of PA#2

In scope: rules, permissions, secrets handling, four checks, a blocking CI,
one LeeTKOB endpoint contract and its contract tests.

Out of scope for this checkpoint: the LLM feature, sandbox, submission queue,
review queue, publishing, appeals, load testing and public deployment.

## Secrets

No secret belongs in this repository. The model API key is read only from the
environment, must never be visible inside the sandbox, and must have a spending
cap on the provider dashboard. PA#2 makes no model calls.

Only `HOST` and `PORT` are currently read by the application; `.env.example`
lists them without values. The application does not load a `.env` file itself.
The `MODEL_*` and `DATABASE_PATH` entries are reserved for PA#3.

PA#2 makes no model calls, so its model API cost is USD 0.

The LeeTKOB model API **spending cap is USD 0**. Paid API billing is not
enabled for this project and may only be enabled after the whole team agrees,
so no model call can create a charge while the cap stands. The application may
use free-tier quota only, and the account owner must check the provider's
free-tier limits before any call. The provider and exact model ID are chosen
in PA#3 after that check; they are deliberately not fixed here. The account
owner is Tùng (security lead) and Tín reviews the evidence. The account owner
records the provider-side limit and its evidence before the first PA#3 call.
PA#3 per-lab cost will be measured during evaluation.

The history scan procedure and its scope are recorded in
`docs/evidence/secret-scan.txt`. Repeat the scan on the final submission commit.

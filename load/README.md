# PA5 C4 load runner

Submits one solution per student account to one lab, follows every submission
ID to a final result, and prints a reconciled report. It uses only the public
web contract in [docs/contract/pa5-web.md](../docs/contract/pa5-web.md). It has
no database access and no dependencies beyond Node.js 24.

## Accounts

The seed in `src/web/store.js` holds a separate class, `Lớp kiểm thử tải`,
with its own TA (`load-ta-token`) and 80 students (`load01-token` …
`load80-token`). Class 1, used for the C2 walkthrough, never sees the load run.
Locally these aliases log in as they are. On a deployment with
`MARKING_ACCOUNTS`, an alias logs in only through a private token mapped to
it:

```sh
node load/make-tokens.js > load-tokens.json   # ignored by Git
```

Merge `markingAccounts` from that file into the deployment's
`MARKING_ACCOUNTS`. Use `loadTaToken` as `LOAD_TA_TOKEN` and `loadAccounts` as
`LOAD_ACCOUNTS`. Hand the file over through a private channel, never in the
repository.

## Run in a container

The image holds only the runner and the lab fixture. It needs network access
to the deployment and nothing else: no volume, no database, no checkout.

```sh
docker build -t leetkob-load load

export LOAD_BASE_URL=https://<deployment>
export LOAD_TA_TOKEN=<TA token of the load class>
export LOAD_ACCOUNTS='load01,<token>;load02,<token>;...'   # 80 entries
export LOAD_OBSERVER_TOKEN=<read-only ops token>
docker run --rm -e LOAD_BASE_URL -e LOAD_TA_TOKEN -e LOAD_ACCOUNTS \
  -e LOAD_OBSERVER_TOKEN leetkob-load > report.json
```

`-e NAME` without a value copies the variable from your shell, so no token
appears on the command line or in shell history. Each run creates a fresh lab
from [fixtures/merge-sort](fixtures/merge-sort) with the TA account, prints
its ID on stderr, and submits the fixture's AC solution from every account.

Without Docker, the same variables work with `node load/run.js`.

The JSON report goes to stdout and a short summary to stderr. Ctrl+C stops the
run and still prints the report.

| Variable | Default | Meaning |
|---|---|---|
| `LOAD_BASE_URL` | required | Deployment URL |
| `LOAD_ACCOUNTS` | | Accounts separated by `;` or newlines, each `name,token` or `token` |
| `LOAD_ACCOUNTS_FILE` | | Same format, one per line, `#` comments. Used when `LOAD_ACCOUNTS` is unset. |
| `LOAD_TA_TOKEN` | | TA of the students' class. Creates a fresh lab when `LOAD_LAB_ID` is unset. |
| `LOAD_LAB_ID` | | Reuse an existing lab instead. The report flags it in `labNotFresh` if it has submissions. |
| `LOAD_FIXTURE_DIR` | `fixtures/merge-sort` | `statement.md`, `constraints.txt`, `tests/NN.in`/`NN.out`, `solution.cpp` |
| `LOAD_SOURCE_FILE` | fixture `solution.cpp` | C++ source sent by every account |
| `LOAD_OBSERVER_TOKEN` | unset | Adds `serverSummary` from `GET /ops/api/labs/:id/summary`: model calls, cost against the cap, queue drain time |
| `LOAD_SPREAD_MS` | `10000` | All first submissions start evenly within this window |
| `LOAD_DEADLINE_MS` | `870000` | 14.5 minutes, so the report prints inside the 15-minute window |
| `LOAD_POLL_MS` | `2000` | Delay between status polls of one submission |

Keep the accounts file out of Git. The report contains account names and
submission IDs, never tokens or source code.

## What the runner does

1. Reads each account's history in the lab first. IDs that already exist are
   never counted as part of the run. A lab that was not fresh is listed in
   `labNotFresh`.
2. Sends `POST /student/labs/:id/submit` with `redirect: manual` and reads
   the ID from the 303 `Location` header.
3. On 429, waits for `Retry-After` and resubmits, because nothing was
   created. Any other 4xx is final and counted as lost.
4. On a 5xx or a lost response, reads the lab history before resending. A
   new ID there means the submission was stored. Resubmits only when the
   history shows nothing new.
5. Polls `GET /student/submissions/:id/status` one request at a time until
   `judged` or `error`.
6. After the run, reads every account's history again and reports any account
   with more than one new ID as a duplicate, whatever HTTP returned.

## Report fields for C4

| Plan metric | Field |
|---|---|
| Accepted by the server | `accepted` |
| Final judge result | `judged` (`error` is counted apart in `errored`) |
| Failures by state | `failedByStatus`, e.g. `rejected:403`, `pending`, `error` |
| Lost, duplicate, still waiting | `lost`, `duplicates`, `pending` |
| p50 and p95, submit to result | `latencyMs`, from the first submit request |
| Queue drain | `drainMs`, null while anything is pending; server view in `serverSummary.body.queueDrainedAt` |
| Send window | `firstRequestAt`, `lastFirstRequestAt`, `sendWindowMs` |
| Retries apart from real submissions | `requests.retries429`, `requests.retriesAfterReconcile`, `requests.submissionsBeyondFirst` |
| 5xx | `requests.http5xx` |
| Submissions that reached the model, cost | `serverSummary.body.distinctModelSubmissions`, `costUsd`, `costCapUsd` |

## Tests

Both run with `npm test`.

- `test/load/load-runner.test.js` runs the runner offline against a fake
  server with virtual time. It covers success, slow, judge error, 429, a stored
  5xx, a lost response, a duplicate, a refusal, a lab that was not fresh, abort
  and token redaction.
- `test/load/load-against-app.test.js` starts the in-memory web app. It
  creates a fresh lab through the TA form and submits from three demo
  students. This checks the multipart form, the 303 locations and the history
  markup the runner relies on.

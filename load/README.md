# PA5 C4 load runner

Submits one solution per student account to one lab, follows every submission
ID to a final result, and prints a reconciled report. It uses only the public
web contract in [docs/contract/pa5-web.md](../docs/contract/pa5-web.md). It has
no database access and no dependencies beyond Node.js 24.

## Run

```sh
LOAD_BASE_URL=https://<deployment> \
LOAD_LAB_ID=<fresh lab id> \
LOAD_ACCOUNTS_FILE=accounts.txt \
LOAD_SOURCE_FILE=solution.cpp \
LOAD_OBSERVER_TOKEN=<read-only ops token, optional> \
node load/run.js > report.json
```

The JSON report goes to stdout and a short summary to stderr. Ctrl+C stops the
run and still prints the report.

| Variable | Default | Meaning |
|---|---|---|
| `LOAD_BASE_URL` | required | Deployment URL |
| `LOAD_LAB_ID` | required | Lab to submit to. Use a new lab for every run. |
| `LOAD_ACCOUNTS_FILE` | required | One account per line: `name,token` or `token`. `#` starts a comment. |
| `LOAD_SOURCE_FILE` | required | C++ source sent by every account |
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

`test/load/load-runner.test.js` runs the runner offline against a fake server
with virtual time. It covers success, slow, judge error, 429, a stored 5xx, a
lost response, a duplicate, a refusal, a lab that was not fresh, abort and
token redaction. It runs with `npm test`.

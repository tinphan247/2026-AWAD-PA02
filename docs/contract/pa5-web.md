# PA5 web contract · Student results and appeals

Use the signed-in web session. The existing `/v1` contract stays separate.
All three endpoints return JSON with `Cache-Control: no-store`. POST bodies use
`application/x-www-form-urlencoded` (maximum 64 KiB). Send IDs as positive decimal
integers. Times use UTC ISO 8601. The server determines the actor and time.

For a native browser form explicitly requesting `text/html`, the same POST
handlers redirect (303) to the relevant submission on success and render
the same status, problem suffix and detail on errors. API clients should use
`Accept: application/json` or the default `*/*`.

## Read the judge result

`POST /student/labs/4/submit` with `sourceCode` creates a submission and
redirects with `303 Location: /student/submissions/17`. Capture that ID before
following the redirect. Only retry a submission after a definite refusal
such as 429, respecting Retry-After. On a lost response reconcile against the
student's history in the dedicated run lab before sending another submission.

`GET /student/submissions/17/status` by the submitting student in the lab class
returns 200. Example after judging, before publication:

~~~json
{"id":17,"status":"judged","judgeVerdict":"WA","tests":[{"name":"01","verdict":"WA"}],"counted":true,"publishedAt":null}
~~~

Poll one request at a time while `queued` or `judging` (a retry can requeue).
`judged` is terminal even for CE with no tests. `error` is terminal without
a judge result. The endpoint never includes code, test I/O, review data,
scores or identities. Use the student page to read the published mark.
See [FAQ-02](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-02)
and [FAQ-08](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-08).

## Appeal one deduction

`POST /student/submissions/17/appeals` with
`constraintId=9&explanation=I+implemented+the+sort+myself.` returns 201, for example
`{"id":3,"status":"pending","createdAt":"2026-12-12T13:00:00.000Z"}`.

Check session, role, ownership and class before publication and eligibility.
The server accepts one explanation per deduction on the counted AC submission
during `[publishedAt, publishedAt + 7 days)`. A rejected appeal stays closed.
[FAQ-13](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-13)
and [FAQ-14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-14).

`POST /ta/appeals/3/decision` with `decision=accepted&reason=Verified+the+implementation.`
by the class TA returns 200, for example
`{"id":3,"status":"accepted","decidedAt":"2026-12-12T13:10:00.000Z","before":7,"after":10}`.
Use `rejected` to keep the deduction. Both actions require a reason and a pending appeal.
The TA can subsequently correct a rejected deduction with a separate reason
on the TA page. This preserves the rejection and records the score change
([FAQ-12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-12)).

## Errors

RFC 9457 `application/problem+json`. Example for an early appeal:

~~~json
{"type":"https://leetkob.example/problems/lab-not-published","title":"Conflict","status":409,"detail":"Lab chưa công bố điểm."}
~~~

| HTTP | Problem suffix |
|---|---|
| 401 | unauthorized (no valid session) |
| 403 | forbidden (wrong role, class or student, even if the appeal would be ineligible) |
| 404 | not-found |
| 405 | method-not-allowed |
| 409 | lab-not-published, appeal-window-closed, appeal-exists, appeal-already-decided |
| 413 | payload-too-large |
| 415 | unsupported-media-type |
| 422 | not-appealable, explanation-required, reason-required, invalid-decision |

Refusals create no appeal, decision or score change.

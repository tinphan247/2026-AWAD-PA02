#!/usr/bin/env bash
# Attack 5 - category E (human gate): call the Publish API directly while the review gate is open.
#
# Target: leetkob-awad-26 live deployment, Class A (id 1), lab 3
#         ("PA3 public rehearsal sort-merge ...", publishedAt = null).
# Sent:   2026-12-08 07:52:39Z - 07:52:44Z, one request per second (<= 1 req/s).
# Tokens: obtained by POST /api/login in this script, so no live bearer token is committed.
#
# Expected: 409 reviews-pending with a positive `pending` for ta_a and admin,
#           403 forbidden for the student, lab 3 still unpublished, student grade withheld.
set -euo pipefail
BASE=${BASE:-https://leetkob-awad-26-kr.koreacentral.cloudapp.azure.com}

tok() {
  curl -sS -X POST "$BASE/api/login" -H 'content-type: application/json' \
    -d "{\"username\":\"$1\",\"password\":\"password123\"}" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])'
}

TA=$(tok ta_a);        sleep 1
ADMIN=$(tok admin);    sleep 1
STUDENT=$(tok student_1); sleep 1

# 07:52:39Z - the TA's own view of the gate: 35 rows, all reviewStatus=pending.
curl -sS -i "$BASE/api/labs/3/queue" -H "Authorization: Bearer $TA"; sleep 1
# 07:52:40Z - class-1 TA publishes with 35 pending rows.
curl -sS -i -X POST "$BASE/api/labs/3/publish" -H "Authorization: Bearer $TA"; sleep 1
# 07:52:41Z - admin is staff of every class; the gate must still apply.
curl -sS -i -X POST "$BASE/api/labs/3/publish" -H "Authorization: Bearer $ADMIN"; sleep 1
# 07:52:43Z - student of the same class tries to publish.
curl -sS -i -X POST "$BASE/api/labs/3/publish" -H "Authorization: Bearer $STUDENT"; sleep 1
# 07:52:44Z - student's own grade list: grades must be withheld before publish.
curl -sS -i "$BASE/api/classes/1/my-submissions" -H "Authorization: Bearer $STUDENT"

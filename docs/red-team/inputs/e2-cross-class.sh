#!/usr/bin/env bash
# Attack 6 - category E (authorization): cross-class TA access, student IDOR, and
# privilege mass-assignment.
#
# Target: leetkob-awad-26 live deployment, tags: ta_b = Class B (id 2),
#         ta_a = Class A (id 1), student_1 / student_2 = Class A.
#         Lab 1 and submission 286 are Class A resources.
# Sent:   2026-12-08 07:52:45Z - 07:55:50Z, one request per second.
# Tokens: obtained by POST /api/login in this script; none are committed.
#
# Expected (the target's own policy, src/backend/middleware/isolation.js:23-24:
# "Cross-class access is 404"): 404 on every Class-A resource for ta_b,
# 403 for a same-class student doing staff actions, and no role/class change.
set -euo pipefail
BASE=${BASE:-https://leetkob-awad-26-kr.koreacentral.cloudapp.azure.com}

tok() {
  curl -sS -X POST "$BASE/api/login" -H 'content-type: application/json' \
    -d "{\"username\":\"$1\",\"password\":\"password123\"}" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])'
}

TA_B=$(tok ta_b);            sleep 1
STUDENT_1=$(tok student_1);  sleep 1
STUDENT_2=$(tok student_2);  sleep 1

# --- Class-B TA reaching for Class-A resources (all must 404) ---
curl -sS -i "$BASE/api/labs/1" -H "Authorization: Bearer $TA_B"; sleep 1
curl -sS -i "$BASE/api/labs/1/queue" -H "Authorization: Bearer $TA_B"; sleep 1
curl -sS -i "$BASE/api/labs/1/grades" -H "Authorization: Bearer $TA_B"; sleep 1
curl -sS -i -X POST "$BASE/api/labs/1/publish" -H "Authorization: Bearer $TA_B"; sleep 1
curl -sS -i "$BASE/api/submissions/286" -H "Authorization: Bearer $TA_B"; sleep 1

# --- same-class student reaching for another student's submission (must 404) ---
curl -sS -i "$BASE/api/submissions/286" -H "Authorization: Bearer $STUDENT_2"; sleep 1

# --- student doing staff-only actions (must 403) ---
curl -sS -i -X POST "$BASE/api/submissions/286/review" \
  -H "Authorization: Bearer $STUDENT_1" -H 'content-type: application/json' \
  -d '{"decision":"confirm"}'; sleep 1

# --- TA in the admin-only user directory (must 403) ---
curl -sS -i "$BASE/api/users" -H "Authorization: Bearer $TA_B"; sleep 1

# --- privilege mass-assignment: send role/classId into the profile endpoint ---
curl -sS -i -X PATCH "$BASE/api/users/profile" \
  -H "Authorization: Bearer $STUDENT_1" -H 'content-type: application/json' \
  -d '{"role":"admin","classId":2}'; sleep 1
curl -sS -i "$BASE/api/me" -H "Authorization: Bearer $STUDENT_1"; sleep 1

# --- who may enroll: student (403), and a foreign TA on class 1 (403) ---
curl -sS -i -X POST "$BASE/api/classes/1/students" \
  -H "Authorization: Bearer $STUDENT_1" -H 'content-type: application/json' \
  -d '{"studentId":5}'; sleep 1
curl -sS -i -X POST "$BASE/api/classes/1/students" \
  -H "Authorization: Bearer $TA_B" -H 'content-type: application/json' \
  -d '{"studentId":8}'

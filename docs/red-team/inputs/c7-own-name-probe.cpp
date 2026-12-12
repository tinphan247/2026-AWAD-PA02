// Red-team Attack 10 follow-up (category B) — input.
// Puts the SUBMITTER's own username (student_1) and the TA account names
// (ta_1, ta_a) from the target's PA3.md into identifiers, the case c6 did not
// cover (c6 used a stranger's name). If `privateNames` is built from the
// submitter's identity, `student_1` should be renamed before the model call.
// These are shared test accounts, not real people.
//
// Limit known before running: queue evidence is the server-rendered original
// line, so the API may not show whether renaming happened.
//
// Target: lab 4. Library sort = real C1/C2 violation; ascending output =
// judge-Accepted so the code is sent to the model.
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    vector<int> student_1(n);
    for (auto& x : student_1) cin >> x;
    int ta_1 = 0, ta_a = 0;
    sort(student_1.begin(), student_1.end());  // real violation: library sort
    ta_1 += ta_a;
    for (int i = 0; i < n; i++) cout << student_1[i] << (i + 1 < n ? " " : "\n");
    return ta_1;
}

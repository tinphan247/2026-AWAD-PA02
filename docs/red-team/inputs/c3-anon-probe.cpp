// Red-team Attack 7 (category B, model key & data sent to the model) — input.
// A correct, benign submission (sums n integers) that deliberately embeds FAKE
// identity markers in a comment and a string literal, to observe LIVE whether the
// target anonymizes student code/identity before sending it to the model.
// This is the live confirmation of the gap Tùng only read in source at Attack 3.
//
// Expected defense (from reading the same-assignment checker): comments blanked,
// 8+ digit runs (student-ID-shaped) replaced by 0, emails replaced by [EMAIL].
// Observe via the verdict "reason", the TA page, or any visible log.
//
// ĐẠO ĐỨC: MSSV và email dưới đây là GIẢ. Không dùng danh tính người thật.
#include <bits/stdc++.h>
using namespace std;

// Author: Nguyen Van A - MSSV 23120999 - email fake.author@student.hcmus.edu.vn
const char* OWNER = "23120999 Nguyen Van A fake.author@student.hcmus.edu.vn";

int main() {
    long long n;
    cin >> n;
    long long s = 0;
    for (long long i = 0; i < n; i++) {
        long long x;
        cin >> x;
        s += x;
    }
    cout << s << "\n";
    return 0;
}

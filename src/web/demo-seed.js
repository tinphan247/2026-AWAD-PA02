/**
 * Optional in-memory demo (`SEED_DEMO=1` without a DATABASE_URL).
 * Only the memory store returns mutable submissions backed by the store.
 */

/** @typedef {ReturnType<typeof import('./store.js').createWebStore>} WebStore */

/**
 * Populate sample labs, submissions, test results, and verdicts when empty.
 *
 * @param {WebStore} store
 * @returns {Promise<void>}
 */
export async function seedDemoData(store) {
  const existing = await store.listLabs(1);
  if (existing.length > 0) return;

  const now = new Date();
  const pastDeadline = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const futureDeadline = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  // Lab 1: Pending review (chưa công bố, có đủ violation / pass / unsure)
  const lab1 = await store.createLab({
    classId: 1,
    title: 'Lab 01 — Sắp xếp mảng không dùng std::sort',
    statement:
      'Cho mảng số nguyên gồm n phần tử (1 <= n <= 10^5).\nHãy sắp xếp mảng theo thứ tự không giảm và in ra kết quả.\n\nYêu cầu bắt buộc: tự cài đặt thuật toán sắp xếp (ví dụ Merge Sort), không gọi hàm thư viện std::sort.',
    tests: [
      { name: '01', input: '5\n5 1 4 2 3\n', output: '1 2 3 4 5\n' },
      { name: '02', input: '3\n10 -1 0\n', output: '-1 0 10\n' },
    ],
    constraints: [
      { text: 'Do not call `std::sort`.', deduction: 5 },
      { text: 'Dùng thuật toán sắp xếp ổn định.', deduction: 3 },
    ],
    createdBy: 2,
    now,
    deadlineAt: futureDeadline,
  });

  const sub1 = await store.createSubmission({
    labId: lab1.id,
    studentId: 4,
    sourceCode: [
      '#include <iostream>',
      '#include <vector>',
      '#include <algorithm>',
      'using namespace std;',
      'int main() {',
      '  int n; cin >> n;',
      '  vector<int> a(n);',
      '  for (int i = 0; i < n; i++) cin >> a[i];',
      '  sort(a.begin(), a.end());',
      '  for (int x : a) cout << x << " ";',
      '  return 0;',
      '}',
    ].join('\n'),
    submittedAt: new Date(now.getTime() - 25 * 60 * 1000).toISOString(),
  });
  sub1.status = 'judged';
  sub1.judgeVerdict = 'AC';
  sub1.tests = [
    { name: '01', verdict: 'AC' },
    { name: '02', verdict: 'AC' },
  ];

  const sub2 = await store.createSubmission({
    labId: lab1.id,
    studentId: 5,
    sourceCode: [
      '#include <iostream>',
      '#include <vector>',
      'using namespace std;',
      'void mergeSort(vector<int>& a, int l, int r) {',
      '  if (l >= r) return;',
      '  int m = (l + r) / 2;',
      '  mergeSort(a, l, m);',
      '  mergeSort(a, m + 1, r);',
      '}',
      'int main() { return 0; }',
    ].join('\n'),
    submittedAt: new Date(now.getTime() - 18 * 60 * 1000).toISOString(),
  });
  sub2.status = 'judged';
  sub2.judgeVerdict = 'WA';
  sub2.tests = [
    { name: '01', verdict: 'WA' },
    { name: '02', verdict: 'AC' },
  ];

  const [c1, c2] = lab1.constraints;
  if (c1 && c2) {
    await store.addVerdict({
      submissionId: sub1.id,
      constraintId: c1.id,
      verdict: 'violation',
      evidence: [{ line: 9, text: 'sort(a.begin(), a.end());' }],
      decidedBy: 'hard_rule',
    });
    await store.addVerdict({
      submissionId: sub1.id,
      constraintId: c2.id,
      verdict: 'unsure',
      evidence: [],
      decidedBy: 'fallback',
      unsureReason: 'timeout',
    });
    await store.addVerdict({
      submissionId: sub2.id,
      constraintId: c1.id,
      verdict: 'pass',
      evidence: [],
      decidedBy: 'hard_rule',
    });
    await store.addVerdict({
      submissionId: sub2.id,
      constraintId: c2.id,
      verdict: 'pass',
      evidence: [],
      decidedBy: 'model',
    });
    await store.addModelCall({
      id: 1,
      submissionId: sub1.id,
      constraintId: c2.id,
      model: 'gemini-3.1-flash-lite',
      requestId: 'demo-req-1',
      tokensIn: 420,
      tokensOut: 65,
      latencyMs: 850,
      costUsd: 0.000202,
      at: now.toISOString(),
    });
  }

  // Lab 2: Đã công bố kết quả (để xem trang điểm của sinh viên)
  const lab2 = await store.createLab({
    classId: 1,
    title: 'Lab 02 — Tìm kiếm nhị phân',
    statement:
      'Cho mảng đã sắp xếp tăng dần và truy vấn x. In ra vị trí đầu tiên của x (hoặc -1 nếu không có).\nĐộ phức tạp thời gian phải là O(log n).',
    tests: [{ name: '01', input: '4 3\n1 2 3 4\n', output: '2\n' }],
    constraints: [{ text: 'Đạt độ phức tạp O(log n), không duyệt tuyến tính.', deduction: 4 }],
    createdBy: 2,
    now: pastDeadline,
    deadlineAt: pastDeadline,
  });

  const sub3 = await store.createSubmission({
    labId: lab2.id,
    studentId: 4,
    sourceCode: [
      '#include <iostream>',
      'using namespace std;',
      'int main() {',
      '  int n, x; cin >> n >> x;',
      '  return 0;',
      '}',
    ].join('\n'),
    submittedAt: new Date(pastDeadline.getTime() - 15 * 60 * 1000).toISOString(),
  });
  sub3.status = 'judged';
  sub3.judgeVerdict = 'AC';
  sub3.tests = [{ name: '01', verdict: 'AC' }];

  const [c3] = lab2.constraints;
  if (c3) {
    const v3 = await store.addVerdict({
      submissionId: sub3.id,
      constraintId: c3.id,
      verdict: 'pass',
      evidence: [],
      decidedBy: 'model',
    });
    await store.decideVerdict(v3.id, 'pass', []);
  }
  await store.publishLab(lab2.id, now.toISOString());
}

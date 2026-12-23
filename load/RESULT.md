# C4 · Kết quả chạy tải 80 bài

Người chạy: Tuệ. Giờ ghi theo UTC, kèm UTC+7 trong ngoặc. Báo cáo JSON đầy đủ
nằm trong [results/](results/) và không chứa token hay mã nguồn.

## Tóm tắt

| Lần | Thời điểm | Bản | Tiếp nhận | Chấm xong | p50 / p95 | Hết hàng đợi | Chi phí model |
|---|---|---|---:|---:|---|---|---:|
| 1 · chẩn đoán | 23/12 13:31Z (20:31) | `f5a6244`, web không có DB | 80/80 | **0/80** | — | không | $0 / $1 |
| 2 · sau sửa | _chờ_ | _chờ_ | | | | | |

## Lần 1 · Chẩn đoán trên URL public

- **URL:** https://two026-awad-pa02.onrender.com
- **SHA:** `f5a6244f622ecaacca4f798d560c816b87000f94`, đọc từ footer
  **LeeTKOB · Build** và `webBuildSha` trong `/ops/api/slo`.
- **Lab:** lab mới số 4, do runner tạo bằng TA lớp tải. Không tài khoản nào có
  bài nộp từ trước (`labNotFresh: []`).
- **Lệnh:** Docker Desktop không chạy trên máy này, nên lần này chạy runner
  trực tiếp bằng Node 24. Code và biến môi trường giống hệt bản container
  trong [README](README.md#run-in-a-container). Token chỉ nằm trong biến môi
  trường, không xuất hiện trên dòng lệnh.

  ```sh
  node load/run.js > report.json   # LOAD_BASE_URL, LOAD_TA_TOKEN, LOAD_ACCOUNTS, LOAD_OBSERVER_TOKEN
  ```

- **Output:**
  [stderr](results/2026-12-23-run1-public-no-db.stderr.txt) ·
  [report.json](results/2026-12-23-run1-public-no-db.json)

```text
Created fresh lab 4 ("Load run 2026-12-23T13:31:02Z")
first request 2026-12-23T13:31:18.906Z, last first request after 10003 ms
accepted 80/80, judged 0, error 0, pending 80, lost 0, duplicates 0
latency p50 null ms, p95 null ms, drained in null ms
5xx 0, network errors 32, 429 retries 0
```

| Chỉ số C4 | Giá trị | Nguồn |
|---|---|---|
| Server tiếp nhận | 80/80. Runner và server cùng đếm 80 (`receivedCount`) | `accepted`, `serverSummary.body.receivedCount` |
| Cửa sổ gửi | 10 003 ms (13:31:18.906Z → 13:31:28.909Z) | `sendWindowMs` |
| Thời gian từ lúc gửi đến khi nhận 303 | p50 123 ms, p95 1 990 ms, max 4 994 ms | `perAccount[].acceptedAt − firstRequestAt` |
| Chấm xong / lỗi | 0 / 0 | `judged`, `errored` |
| Còn chờ sau 14,5 phút | 80, cả 80 ở `queued`, 0 ở `judging` | `failedByStatus`, `serverSummary.body.queuedCount` |
| Mất / trùng | 0 / 0. Server đếm đúng 80 bài cho 80 ID khác nhau, từ 9 đến 88 | `lost`, `duplicates` |
| 5xx / thử lại 429 | 0 / 0 | `requests` |
| Lỗi mạng | 32, tất cả khi hỏi trạng thái bài. Một tài khoản (`load77`) không đọc lại được lịch sử ở bước đối soát cuối. Bài của nó vẫn nằm trong 80 bài server đếm | `requests.networkErrors`, `historyUnchecked` |
| Bài đến model / chi phí | 0 / $0 so với trần $1 | `serverSummary.body` |

### Thành phần nghẽn đầu tiên: web không nối với hàng đợi của worker

Web nhận đủ 80 bài, nhưng không bài nào rời trạng thái `queued`. Có ba bằng
chứng:

1. `/ops/api/slo` lúc 13:30Z trả `"heartbeats": []`: không có worker nào ghi
   heartbeat vào store mà web đang dùng. Ngày 18/12, khi web còn dùng Neon,
   cùng endpoint này hiện `web-1` và `azure-1`
   ([AI-LOG](../AI-LOG.md#2026-12-18--tùng--antigravity--pa5-worker-deployment-live-trace-model-cost--slo-alert-drill)).
2. ID bắt đầu lại từ đầu: lab 3 và 4, bài 4–88. Trên Neon ngày 18/12 đã có
   lab #7 và bài #23. Như vậy web đang chạy store trong bộ nhớ, tức là Render
   không có `DATABASE_URL`. `ACCESS.md` của bản bàn giao cũng ghi bài mới "ở
   trạng thái chờ, vì worker không kết nối với hàng đợi của bản demo".
3. Lần chạy thử 5 tài khoản lúc 13:25Z (lab 3) cũng dừng ở `queued: 5`,
   `judging: 0` sau 5 phút.

Vì không bài nào tới model, lần này không đo được p50/p95, thời gian hết hàng
đợi hay chi phí. Kết quả chỉ chứng minh phía web: nhận 80 bài trong 10 giây,
không mất, không trùng, không 5xx.

### Sửa

Đặt `DATABASE_URL` (Neon) và `MARKING_ACCOUNTS` cho Render Web Service theo
[PA5.md § C1](../PA5.md#c1--xem-phiên-bản-và-triển-khai), deploy lại đúng
SHA, rồi kiểm heartbeat `azure-1` cùng SHA trên `/ops/dashboard`. Việc này là
sửa cấu hình, không sửa code: không tắt sandbox, không bỏ qua model, giữ trần
chi phí.

## Lần 2 · Sau sửa

_Chờ Render nối Neon. Lần này cần chạy đủ 80 bài, chụp `/ops/dashboard` trong
lúc chạy và ghi lại số bài chấm xong, p50/p95, `drainMs` /
`queueDrainedAt`, `distinctModelSubmissions`, `costUsd` so với `costCapUsd`._

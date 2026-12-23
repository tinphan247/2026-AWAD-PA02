# C4 · Kết quả chạy tải 80 bài

Người chạy: Tuệ. Giờ ghi theo UTC, kèm UTC+7 trong ngoặc. Báo cáo JSON đầy đủ
nằm trong [results/](results/) và không chứa token hay mã nguồn.

## Tóm tắt

| Lần | Thời điểm | Bản | Tiếp nhận | Chấm xong | p50 / p95 | Hết hàng đợi | Chi phí model |
|---|---|---|---:|---:|---|---|---:|
| 1 · chẩn đoán | 23/12 13:31Z (20:31) | `f5a6244`, web không có DB | 80/80 | **0/80** | — | không | $0 / $1 |
| 2 · sau sửa | 23/12 14:07Z (21:07) | `f5a6244`, web nối Supabase, worker `azure-1` | 80/80 | **80/80 AC** | 158,6 s / 281,3 s | 301 s | $0,0358 / $1 |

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

Đặt `DATABASE_URL` (Postgres) và `MARKING_ACCOUNTS` cho Render Web Service theo
[PA5.md § C1](../PA5.md#c1--xem-phiên-bản-và-triển-khai), deploy lại đúng
SHA, rồi kiểm heartbeat `azure-1` cùng SHA trên `/ops/dashboard`. Việc này là
sửa cấu hình, không sửa code: không tắt sandbox, không bỏ qua model, giữ trần
chi phí.

## Lần 2 · Sau khi nối DB

- **URL:** https://two026-awad-pa02.onrender.com
- **SHA:** `f5a6244`. Heartbeat `web-1` và `azure-1` cùng SHA. Worker chạy
  provider `fit-ai,gemini` (Qwen-27B), `concurrency: 1`.
- **Sửa so với lần 1:** Tín đặt `DATABASE_URL` cho Render. Lab #1 của DB mới
  tên "Verify Supabase + Azure worker". Không sửa code: sandbox và trần chi phí
  vẫn bật.
- **Lab:** lab mới số 2. Không tài khoản nào có bài nộp từ trước.
- **Lệnh:** đúng lệnh container trong [PA5.md § C4](../PA5.md#c4--chạy-tải),
  token truyền qua `-e NAME`:

  ```sh
  docker build -t leetkob-load load
  docker run --rm -e LOAD_BASE_URL -e LOAD_TA_TOKEN -e LOAD_ACCOUNTS \
    -e LOAD_OBSERVER_TOKEN leetkob-load > report.json
  ```

- **Output:**
  [stderr](results/2026-12-23-run2-public-supabase.stderr.txt) ·
  [report.json](results/2026-12-23-run2-public-supabase.json)

```text
Created fresh lab 2 ("Load run 2026-12-23T14:07:30Z")
first request 2026-12-23T14:07:49.939Z, last first request after 9996 ms
accepted 80/80, judged 80, error 0, pending 0, lost 0, duplicates 0
latency p50 158627 ms, p95 281259 ms, drained in 300987 ms
5xx 0, network errors 10, 429 retries 0
```

| Chỉ số C4 | Giá trị | Nguồn |
|---|---|---|
| Server tiếp nhận | 80/80. Server đếm `receivedCount` = 80 | `accepted`, `serverSummary.body.receivedCount` |
| Cửa sổ gửi | 9 996 ms (14:07:49.939Z → 14:07:59.935Z) | `sendWindowMs` |
| Có kết quả judge cuối | **80/80, cả 80 bài AC**. 0 `error` | `judged`, `verdicts`, `serverSummary.body.judgedCount` |
| Thất bại theo trạng thái / mất / trùng / còn chờ | không có / 0 / 0 / 0 | `failedByStatus`, `lost`, `duplicates`, `pending` |
| p50 / p95 từ lúc gửi đến khi có kết quả | Runner đo 158 627 / 281 259 ms (max 292 535). Server đo 157 094 / 273 814 ms | `latencyMs`, `serverSummary.body.e2eLatencyMs` |
| Thời gian hết hàng đợi | 301 s tính từ request đầu. Server ghi `queueDrainedAt` 14:12:50.548Z | `drainMs`, `serverSummary.body.queueDrainedAt` |
| Bài đến model / lời gọi | 80 bài, 80 lời gọi, 80 có trả lời, 0 lỗi, 0 timeout, 0 `unsure` | `serverSummary.body` |
| Chi phí model | **$0,03584** so với trần $1 (3,6%). Trần không chặn bài nào | `costUsd`, `costCapUsd` |
| 5xx / thử lại 429 | 0 / 0 | `requests` |
| Request thử lại tách khỏi bài thật | 81 request nộp cho 80 bài. Một phản hồi bị mất, runner đọc lịch sử thấy chưa có bài mới rồi mới nộp lại một lần (`retriesAfterReconcile: 1`). Server vẫn đếm đúng 80 bài, nên không có bài trùng | `requests.submissionsBeyondFirst`, `retriesAfterReconcile` |
| Lỗi mạng | 10, khi hỏi trạng thái bài. `load69` không đọc lại được lịch sử ở bước đối soát cuối, nhưng bài của nó nằm trong 80 bài server đã chấm | `requests.networkErrors`, `historyUnchecked` |

### Ảnh dashboard trong lúc chạy

Ảnh chụp `/ops/dashboard` bằng tài khoản observer (chỉ đọc) qua Chrome headless:

| Thời điểm | Ảnh | Thấy gì |
|---|---|---|
| 14:09:09Z | ![dashboard 1](results/2026-12-23-run2-dashboard-1.png) | 66 bài chờ, 1 đang chấm, 0 lỗi. Bài chờ lâu nhất 69 s. Judge p50/p95 2,6 / 9,5 s. Cảnh báo SLO `firing` từ 14:08:52Z. `web-1` và `azure-1` cùng `f5a6244f622e` |
| 14:12:30Z | ![dashboard 2](results/2026-12-23-run2-dashboard-2.png) | Còn 8 bài chờ, 1 đang chấm. Bài chờ lâu nhất 263 s. 72 lời gọi model, 0 lỗi. Lab 2 chi $0,0318 (3,2% trần) |
| 14:15:44Z | ![dashboard 3](results/2026-12-23-run2-dashboard-3.png) | Hàng đợi 0/0/0. Lab 2: 80 bài, 80 bài gọi model, $0,035840 / $1 (3,6%). E2E p50/p95 157 094 / 273 814 ms, khớp với runner. SLO 13,6% (11/81), cảnh báo vẫn `firing` |

### Thành phần nghẽn thứ hai: worker chấm từng bài một

Mục tiêu C4 đạt: 80/80 có kết quả trong 15 phút, 0 trùng, 0 5xx. SLO 60 giây
thì không đạt: e2e p50 là 159 s.

- Riêng phần chấm chỉ mất 2,6 s (p50) đến 9,5 s (p95), trong đó lời gọi
  model p95 khoảng 5,1 s. Các con số này lấy từ dashboard 1.
- Thời gian còn lại là thời gian bài nằm chờ trong hàng đợi. Worker
  `azure-1` khai báo `concurrency: 1` trong heartbeat, nên 80 bài được chấm
  nối tiếp nhau, khoảng 3,8 s mỗi bài (301 s / 80).
- Cảnh báo SLO `judge_e2e_60s_95pct_15m` bắn lúc 14:08:52Z, sau khi gửi
  khoảng 60 s. Như vậy cảnh báo C3 phát hiện đúng tình trạng này.

**Hướng cải thiện:** đặt `WORKER_CONCURRENCY` (tối đa 8, các worker lấy việc
bằng `FOR UPDATE SKIP LOCKED`, xem
[docs/worker-ops.md](../docs/worker-ops.md)) trong `/etc/leetkob/worker.env`
rồi khởi động lại worker. Đây là thay đổi cấu hình, không có commit code. Nếu
chạy lần 3 sau khi đổi, kết quả sẽ được ghi thêm ở đây.

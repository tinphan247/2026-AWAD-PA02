# PA6 · Phiếu ôn vấn đáp 2 phút (Tùng)

Khung ôn tập bám theo 4 kiểu câu hỏi trong [PA6_SPEC.md](../../PA6_SPEC.md#7-ôn-vấn-đáp-và-tập-chéo). Mục tiêu khi bị hỏi: mở đúng file trong vài giây, trả lời ngắn gọn theo đúng cấu trúc **Entry point → Logic/Quyết định → Bằng chứng**, và tắt trợ lý AI khi đến lượt.

## 1. Đọc code (Entry point → Input/Output → Điều kiện dừng)

- **F3 · Queue & Worker:** mở [claim.js](../../src/queue/claim.js) (`enqueueJob`, `claimJob`) và [worker.js](../../src/queue/worker.js) (`processNextJob`).
  - *Điểm chốt:* `enqueueJob` chống trùng theo `submission_id`; `claimJob` dùng lease (`lease_until`) để nhiều worker không claim cùng một job. Nếu bỏ lease, worker chết giữa chừng sẽ làm job kẹt ở `judging`; nếu bỏ giới hạn `attempts`, job lỗi liên tục sẽ lặp vô hạn.
- **F4 · Sandbox:** mở [run.js](../../src/sandbox/run.js) (`resolveLimits`, `buildDockerArgs`).
  - *Điểm chốt:* biên dịch và chạy đều nằm trong container (`--network=none`, `--read-only`, `--user=1000:1000`, `--cap-drop=ALL`, `--memory-swap=${memoryMb}m`, `--pids-limit`). Nếu biên dịch ngoài host, bài nộp có thể dùng `#include` để đọc file/secret trên máy worker.
- **F11 · Observability:** mở [trace.js](../../src/obs/trace.js), [slo.js](../../src/obs/slo.js), [redact.js](../../src/obs/redact.js).
  - *Điểm chốt:* `redactFields` / `redactString` che key, token, email và mật khẩu trong DB URL trước khi ghi log; SLO đánh giá cửa sổ 15 phút (ngưỡng 95% bài quan sát đủ 60s đạt `judged` trong 60s) và tự resolve khi tỷ lệ phục hồi.

## 2. Giải thích quyết định & đánh đổi

- **Polling thay WebSocket ([status-client.js](../../src/web/status-client.js)):** chọn polling có backoff + `AbortController` để ổn định qua Render và tự dừng khi có kết quả cuối, khi chọn bài khác hoặc rời trang; đánh đổi là độ trễ cập nhật theo nhịp poll thay vì push tức thì.
- **Worker `concurrency: 1` (PA5 Run 2):** ưu tiên an toàn tài nguyên VM 1 vCPU và kiểm soát cost/rate limit; đánh đổi là khi 80 bài nộp dồn trong 10s, queue drain mất 301s (`p95 = 281.3s`) và làm kích hoạt SLO alert 60s.

## 3. Đưa bằng chứng & giới hạn của bằng chứng

- **F3:** [exactly-once.test.js](../../test/queue/exactly-once.test.js) chứng minh chỉ một bộ verdict được lưu khi worker phục hồi và worker mất lease bị từ chối nếu ghi kết quả muộn. *Giới hạn:* test cục bộ dùng PGlite + `countingJudge` giả lập; luồng thật được kiểm chứng qua `/ops/traces/:id` trên Render + Azure VM.
- **F4:** [attacks.test.js](../../test/sandbox/attacks.test.js) + CI job `sandbox`. *Giới hạn:* `npm test` mặc định skip 12 test Docker để chạy offline; chỉ `npm run test:sandbox` trên môi trường có Docker mới chạy 9 ca tấn công thật.
- **W3:** chuỗi [8c5cad5](https://github.com/tinphan247/2026-AWAD-PA02/commit/8c5cad5) (PR #1) → [6b13da4](https://github.com/tinphan247/2026-AWAD-PA02/commit/6b13da4) (`AGENTS.md`) → các đợt thêm dependency [827bc6a](https://github.com/tinphan247/2026-AWAD-PA02/commit/827bc6a) và [e42cc84](https://github.com/tinphan247/2026-AWAD-PA02/commit/e42cc84) đều kiểm `npm audit: 0`; ca luật thật sự ngăn trợ lý là [PR #36](https://github.com/tinphan247/2026-AWAD-PA02/pull/36), khi trợ lý bỏ ý định retry HTTP 500 vì phải sửa test có sẵn. *Giới hạn:* luật giữ nguyên test có từ `f49add2`, trước sự cố của `6b13da4`; hai đợt dependency chỉ cho thấy luật được tuân thủ. Ở bước CI, `Format check` chặn PR #68 trước khi sửa ở [c0fceb3](https://github.com/tinphan247/2026-AWAD-PA02/commit/c0fceb3).

## 4. Dự đoán một input của giám khảo

Khi nhận đề + 2 constraint (`ban_list` và `semantic`) + code C++ từ giám khảo:

1. **Sandbox verdict (`AC`/`WA`/`TLE`/`MLE`/`RE`/`CE`):** theo FAQ-04, worker production bật `acceptedOnly: true` nên bài không `AC` nhận **0** điểm và **bỏ qua cả hard rule lẫn model** (`verdicts: []`).
2. **Hard rule ([ban-list.js](../../src/checker/hard-rules/ban-list.js)):** với bài `AC`, constraint đọc được thành ban list luôn do hard rule quyết định và **không gọi model**, dù kết quả là `pass`, `violation` hay `unsure`.
3. **Model & Guardrails ([pipeline.js](../../src/judge/pipeline.js)):** nếu gọi model, kiểm tra schema verdict, dòng evidence khớp source gốc, cost cap và timeout; vi phạm guardrail sẽ fallback về `unsure`.
4. **Review queue & TA:** `violation`, `unsure` và mẫu 10% `pass` vào hàng đợi để TA quyết định điểm cuối.

## 5. Phần đồng đội cần nắm để trả lời chéo

- **Human gate (Tín — F8/F9):** Publish trả `400` trước hạn, `409` khi còn bài được tính chưa `judged` (`queued`, `judging` hoặc `error`) hoặc còn mục chưa duyệt; model không tự trừ điểm, chỉ TA quyết định mức trừ và lý do khiếu nại.
- **Model semantic & Guardrails (Tuệ — F6/F7):** xóa comment và ẩn danh code trước khi gửi model; vượt cap/timeout hoặc sai schema trả `unsure` đẩy cho TA xử lý.

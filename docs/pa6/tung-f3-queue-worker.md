# PA6 F3 · Nộp bài và chấm trực tiếp (Tùng)

Tùng phụ trách đối chứng luồng **nộp bài → hàng đợi Postgres → Azure worker → cập nhật trạng thái real-time** và bằng chứng **exactly-once** khi worker phục hồi. Dùng chung kịch bản trong [PA6_SPEC.md](../../PA6_SPEC.md).

## 1. Kiểm chứng trên deployment thật trong slot

1. Trong phiên SV1 hoặc SV2, nộp bài C++ cho lab vừa tạo (`POST /student/labs/:labId/submit` → `303` về `/student/submissions/:id`).
2. **Không tải lại trang (no reload):** quan sát UI tự chuyển `queued` → `judging` → `judged` nhờ polling trong [status-client.js](../../src/web/status-client.js) (`GET /student/submissions/:id/status`). *(Lưu ý: khi worker rảnh, nhịp poll giãn tối đa 30 giây theo `WORKER_MAX_IDLE_MS=30000` trong `deploy/worker.env.example`, nên bài đầu tiên trong demo có thể nằm ở `queued` gần 30 giây bình thường chứ không phải lỗi.)*
3. Đối chiếu worker đang hoạt động trên `/ops/dashboard`: heartbeat `azure-1` khớp `BUILD_SHA` của web và có span chấm bài mới.

## 2. Cơ chế và code cần mở khi vấn đáp

| Thành phần | Đường dẫn | Điểm giải thích chính |
| --- | --- | --- |
| Enqueue & lease | [claim.js](../../src/queue/claim.js) | `enqueueJob` chống trùng job theo `submission_id`; `claimJob` dùng lease (`lease_until`) để nhiều worker không claim trùng 1 job. |
| Worker loop | [worker.js](../../src/queue/worker.js) | `processNextJob` chạy judge pipeline, `completeJob` lưu verdict và cập nhật `submissions.status = 'judged'`. |
| Entrypoint Azure VM | [worker/index.js](../../worker/index.js) | Chạy qua systemd `leetkob-worker.service`, giữ `MODEL_API_KEY` tách khỏi web Render. |
| Polling phía client | [status-client.js](../../src/web/status-client.js) | Backoff polling, hủy request cũ bằng `AbortController` khi rời preview, dừng hẳn khi có kết quả cuối hoặc lỗi terminal. |

## 3. Bằng chứng exactly-once và polling cục bộ

Chạy kiểm tra nhanh bằng Node test runner:

```powershell
node --test test/queue/exactly-once.test.js test/queue/worker-concurrency.test.js test/web/status-client.test.js
```

- [exactly-once.test.js](../../test/queue/exactly-once.test.js): chứng minh bài nộp khi worker dừng sẽ chờ ở `queued`, chỉ một bộ verdict được lưu khi worker khởi động lại, hai worker cùng poll không claim trùng một job, và worker mất lease bị từ chối nếu ghi kết quả muộn. *Giới hạn:* PGlite chỉ có một kết nối, nên test kiểm điều kiện SQL chứ chưa tái hiện hai phiên Postgres tranh cùng một khóa dòng.
- [worker-concurrency.test.js](../../test/queue/worker-concurrency.test.js): chứng minh một worker chạy `concurrency: 3` chấm 8 job, mỗi job đúng một lần, và các luồng song song không vượt cost cap của lab.
- [status-client.test.js](../../test/web/status-client.test.js): chứng minh polling tự cập nhật theo retry/CE và dừng đúng lúc.

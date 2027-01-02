# PA6 F11 · Observability: Logs, Traces, Metrics & SLO (Tùng)

Tùng phụ trách chứng minh khả năng quan sát hệ thống ngay trong slot demo bằng **ID bài nộp vừa tạo**, kết hợp bằng chứng lịch sử từ PA5.

## 1. Thao tác trực tiếp trong slot demo (phiên Observer)

Dùng token `Observer chỉ đọc` trong `ACCESS.md` (hoặc tài khoản observer của bản demo PA6):

1. Lấy `SUBMISSION_ID` của bài SV vừa nộp trong slot.
2. **Logs:** mở `/ops/logs?submissionId=SUBMISSION_ID` — chứng minh log có cấu trúc (`ts`, `level`, `service`, `event`, `traceId`, `submissionId`), không chứa secret, danh tính SV, source code hay prompt.
3. **Trace:** mở `/ops/traces/SUBMISSION_ID` — chỉ đủ chuỗi span xuyên từ HTTP request → queue → sandbox → hard rules / model call (hiển thị model, token, cost) → verdict. *(Lưu ý: để trace có đủ cả bước hard rule và model, cần dùng bài `AC` ở lab có cả `ban_list` và ràng buộc `semantic`.)*
4. **Dashboard & SLO:** mở `/ops/dashboard` và `/ops/api/slo`:
   - Kiểm request rate & errors, queue depth & oldest job age, judge time, model calls (count, latency, errors/timeouts), `unsure` share, model spend vs cap.
   - Kiểm heartbeat `web-1` và `azure-1` cùng SHA với footer web.
   - Đối chiếu SLO (95% bài hoàn tất trong 60s trên cửa sổ 15 phút) và lịch sử alert đã từng kích hoạt khớp timestamp trong `ops_logs`.

## 2. Nguồn code và test bằng chứng

- [ops-routes.js](../../src/web/ops-routes.js), [dashboard-queries.js](../../src/obs/dashboard-queries.js), [trace.js](../../src/obs/trace.js), [slo.js](../../src/obs/slo.js), [redact.js](../../src/obs/redact.js).
- [PR #67](https://github.com/tinphan247/2026-AWAD-PA02/pull/67): bằng chứng trace `#22` (`fit-ai / Qwen-27B`, `$0.000448`) và SLO alert drill (`slo_alerts` khớp `ops_logs`).
- Chạy test observability cục bộ:

```powershell
node --test test/obs/trace-e2e.test.js test/obs/slo-alert.test.js test/obs/dashboard.test.js test/obs/ops-logs.test.js test/obs/redact.test.js
```

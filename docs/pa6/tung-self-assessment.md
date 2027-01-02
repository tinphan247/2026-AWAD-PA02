# Self-assessment — PA#6 — Phần của Tùng

Bản nháp ngày 30/12/2026 để ghép vào `SELF_ASSESSMENT_REPORT.pdf` của nhóm. Giữ tên và trọng số các dòng theo mẫu CQ2023/3. Tùng phụ trách **19 điểm Build** (`F3`, `F4`, `F11`) và **6 điểm Workflow** (`W3`). Điểm `W3` dưới đây là đề xuất để nhóm duyệt. Điểm Build cập nhật sau diễn tập live trên SHA demo đã chốt sau cửa sổ chấm PA5.

## 1. Who did what

| Student ID | Full name | Share (%) | What this member did (commits, files, log entries) |
| --- | --- | --- | --- |
| 23120399 | Nguyễn Sơn Tùng | Chờ nhóm thống nhất | Chuẩn bị runbook & phiếu ôn vấn đáp cho F3, F4, F11, W3 trong [PR #75](https://github.com/tinphan247/2026-AWAD-PA02/pull/75); triển khai observability/SLO trong [PR #60](https://github.com/tinphan247/2026-AWAD-PA02/pull/60)–[#63](https://github.com/tinphan247/2026-AWAD-PA02/pull/63) và bằng chứng live trong [PR #67](https://github.com/tinphan247/2026-AWAD-PA02/pull/67); phối hợp vận hành Azure VM worker (`azure-1`) và chốt hạ tầng demo PA6. |

## 2. The final build — 60

| # | Feature | Max | Points |
| --- | --- | --- | --- |
| F3 | Submit and live judging | 7 | Chờ live |
| F4 | Sandbox isolation (9 minimums) | 8 | Chờ live |
| F11 | Observability: logs, traces, metrics & SLO | 4 | Chờ live |
| | **Subtotal — phần Tùng** | **19** | **Chưa chốt** |

Các kiểm chứng cục bộ cho F3, F4 và F11 đã chạy đạt **50/50 test** trên Node 24 (xem [PR #75](https://github.com/tinphan247/2026-AWAD-PA02/pull/75)), cùng job CI `sandbox` chạy đủ 9 ca tấn công trên Docker. Bảng dưới phân biệt bằng chứng đã có với thao tác cần trình diễn trực tiếp trên SHA demo PA6.

| # | Bằng chứng đã có | Còn phải trình diễn |
| --- | --- | --- |
| F3 | [Runbook F3](https://github.com/tinphan247/2026-AWAD-PA02/blob/12e8258/docs/pa6/tung-f3-queue-worker.md). `enqueueJob` chống trùng theo `submission_id`; `claimJob` dùng `lease_until` tránh 2 worker claim trùng; `completeJob` từ chối worker mất lease ghi kết quả muộn. [Claim & lease](../../src/queue/claim.js) · [Worker](../../src/queue/worker.js) · [Polling](../../src/web/status-client.js) · [Test exactly-once](../../test/queue/exactly-once.test.js) · [Test concurrency](../../test/queue/worker-concurrency.test.js) · [Test polling](../../test/web/status-client.test.js). | Nộp bài mới qua `POST /student/labs/:labId/submit` trên deployment PA6. Quan sát trạng thái SV tự chuyển `queued` → `judging` → `judged` **không reload**. Đối chiếu worker heartbeat `azure-1` cùng SHA trên `/ops/dashboard`. |
| F4 | [Runbook F4](https://github.com/tinphan247/2026-AWAD-PA02/blob/12e8258/docs/pa6/tung-f4-sandbox.md). Đủ 9 yêu cầu sandbox trong `buildDockerArgs` và `resolveLimits` (`--network=none`, CPU/wall/host kill, `--memory`/`--memory-swap`, `--pids-limit`, output limit, `--user=1000:1000` + `--cap-drop=ALL`, `--read-only` + không mount host/Docker socket, biên dịch trong container không truyền env secret). [Sandbox runner](../../src/sandbox/run.js) · [9 attack tests](../../test/sandbox/attacks.test.js) · [CI job sandbox](../../.github/workflows/ci.yml). | Mở cấu hình runtime `src/sandbox/run.js` và kết quả CI job `sandbox` của đúng SHA demo PA6. Nếu giám khảo yêu cầu, chạy đúng `npm run test:sandbox` trong phạm vi repo trên máy có Docker. |
| F11 | [Runbook F11](https://github.com/tinphan247/2026-AWAD-PA02/blob/12e8258/docs/pa6/tung-f11-observability.md). Log có cấu trúc kèm redaction; trace xuyên HTTP → queue → sandbox → rules/model → verdict; dashboard đủ 5 nhóm metric và SLO alert 95% trong 60s. Bằng chứng lịch sử PA5 trong [PR #67](https://github.com/tinphan247/2026-AWAD-PA02/pull/67) và Run 2 trong [load/RESULT.md](../../load/RESULT.md). [Trace e2e](../../test/obs/trace-e2e.test.js) · [SLO alert](../../test/obs/slo-alert.test.js) · [Dashboard](../../test/obs/dashboard.test.js) · [Ops logs](../../test/obs/ops-logs.test.js). | Đăng nhập phiên Observer chỉ đọc. Lấy `SUBMISSION_ID` **vừa tạo trong slot**, mở `/ops/logs?submissionId=SUBMISSION_ID`, `/ops/traces/SUBMISSION_ID`, `/ops/dashboard` và `/ops/api/slo` (kiểm SHA `web-1`/`azure-1` khớp footer web và lịch sử alert). |

## 3. Our LLM workflow — 40

### W3. Rules for the assistant — 6

[Hồ sơ W3 (bản đã sửa ở PR #75)](https://github.com/tinphan247/2026-AWAD-PA02/blob/12e8258/docs/pa6/tung-w3-rules.md), [AGENTS.md](../../AGENTS.md) và [CLAUDE.md](../../CLAUDE.md).

| # | What we show | Max | Points |
| --- | --- | --- | --- |
| W3.1 | The rule files (`AGENTS.md` / `CLAUDE.md`) in the repo and how assistants load them | 2 | 2 đề xuất |
| W3.2 | One rule added or changed after a real incident, linked to the incident | 2 | 2 đề xuất |
| W3.3 | A later turn where that rule or check prevented an error, with log or diff | 2 | 2 đề xuất |
| | **Subtotal — W3** | **6** | **6 đề xuất** |

- **W3.1.** Mở [CLAUDE.md](../../CLAUDE.md) (`@AGENTS.md`) và [AGENTS.md](../../AGENTS.md) nêu rõ 4 kiểm tra bắt buộc, mục *Ask first* và mục *Never*.
- **W3.2.** Sau sự cố đề xuất nâng ESLint 10 (dính 4 lỗ hổng moderate của `minimatch`) và unused import trong `src/app.js` ở [`8c5cad5`](https://github.com/tinphan247/2026-AWAD-PA02/commit/8c5cad5) / [PR #1](https://github.com/tinphan247/2026-AWAD-PA02/pull/1), commit [`6b13da4`](https://github.com/tinphan247/2026-AWAD-PA02/commit/6b13da4) bổ sung trực tiếp hai quy tắc cấm vào `# Never` của `AGENTS.md` (dẫn chiếu [AI-LOG.md · ESLint 10](../../AI-LOG.md#eslint-10-upgrade) và [Unused import](../../AI-LOG.md#unused-import-in-the-http-app)). Ngoài ra [`3c59e39`](https://github.com/tinphan247/2026-AWAD-PA02/commit/3c59e39) cập nhật ngoại lệ log prompt đã ẩn danh cho PA#3.
- **W3.3.** Trên [PR #36](https://github.com/tinphan247/2026-AWAD-PA02/pull/36) (commit [`8fa453c`](https://github.com/tinphan247/2026-AWAD-PA02/commit/8fa453c)), khi sửa phần retry của checker, trợ lý định retry cả HTTP 500 nhưng một test có sẵn ([model-semantic-rate-limit.test.js](../../test/checker/model-semantic-rate-limit.test.js#L131)) quy định 500 không được retry; dẫn quy tắc giữ nguyên test trong `AGENTS.md`, trợ lý đã bỏ phương án retry HTTP 500 trước khi viết code (mục _Rejected (by the assistant, before writing code)_ trong [AI-LOG.md](../../AI-LOG.md); giới hạn: quy tắc không sửa test để qua kiểm tra có từ bản đầu [`f49add2`](https://github.com/tinphan247/2026-AWAD-PA02/commit/f49add2)). Các đợt thêm dependency ở [`827bc6a`](https://github.com/tinphan247/2026-AWAD-PA02/commit/827bc6a) (`pg`, `@electric-sql/pglite` với dải `^`) và [`e42cc84`](https://github.com/tinphan247/2026-AWAD-PA02/commit/e42cc84) (`web-tree-sitter@0.27.2`, `tree-sitter-cpp@0.23.4`) đều qua kiểm tra `npm audit: 0` (bằng chứng tuân thủ, chưa phải một lần luật chặn lỗi). Ở bước kiểm tra CI, `Format check` chặn **PR #68** ([CI run 51354305721](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/51354305721/job/158657729639)) trước khi sửa ở [`c0fceb3`](https://github.com/tinphan247/2026-AWAD-PA02/commit/c0fceb3).

## 4. What does not work yet

- **Diễn tập live trên SHA demo PA6 (F3, F4, F11):** chưa chốt và kiểm tra trên bản deploy mới vì cửa sổ chấm PA5 kéo dài đến 22:00 ngày 30/12/2026. Sau mốc này, Tùng và Tín sẽ đồng bộ `BUILD_SHA` giữa web Render và Azure VM worker (`azure-1`), kiểm tra bài nộp mới, trace `/ops/traces/:id` và tài khoản `TA lớp 2`.
- **Worker `concurrency: 1`:** trên Azure VM 1 vCPU, số liệu lịch sử PA5 Run 2 cho thấy burst 80 bài nộp mất 301s để xả hết hàng đợi (`p95 = 281.3s`), làm kích hoạt SLO alert 60s. Thời gian chấm thực tế trên SHA demo PA6 hiện **chờ đo khi diễn tập**.
- **Tỷ lệ đóng góp & ghép PDF:** cột `Share (%)` và tổng điểm toàn nhóm sẽ được thống nhất và ghép vào `SELF_ASSESSMENT_REPORT.pdf` cùng phần của Tín và Tuệ trước hạn 05/01/2027.

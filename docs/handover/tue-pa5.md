# Bàn giao PA5 · Tuệ (C4, C5, video C2)

Cập nhật 15/12/2026 (UTC+7). Hạn nộp 22:00 ngày 16/12, nhóm đặt mục tiêu nộp lúc 18:00. Phạm vi công việc theo [PA5_PLAN.md](../../PA5_PLAN.md) mục 5 và 7.

## Tóm tắt

| Mã | Việc | Trạng thái |
|---|---|---|
| U1 | 80 tài khoản, lab mới mỗi lần chạy, `load/Dockerfile`, bài C++ mẫu | **Xong ở phía code**. Còn chờ Tín đưa token vào `MARKING_ACCOUNTS` trên bản deploy |
| U2 | Script gửi 80 bài, theo dõi ID, xử lý 429, báo cáo | **Xong** |
| U3 | Chạy trên deployment, ảnh dashboard, tìm nút thắt, `load/RESULT.md` | Chưa bắt đầu, chờ URL deploy và token |
| U4 | Post-mortem 7 mục, tổng hợp tự chấm, video 6 bước | Chưa bắt đầu |

Theo lịch ở mục 6 của plan, lần chạy 80 bài đầu tiên lẽ ra đã xong lúc 16:00 ngày 14/12. Hiện chậm khoảng một mốc.

Mọi thay đổi nằm trên nhánh `tue/pa5-load`, [PR #65](https://github.com/tinphan247/2026-AWAD-PA02/pull/65) vào `main`. Người review là Tùng, riêng commit seed do Tín review. Các quyết định Claude Code đã tự chọn và cần Tuệ xem lại nằm trong [tue-pa5-review.md](tue-pa5-review.md).

## U2 · Script chạy tải

- [load/lib.js](../../load/lib.js) chứa logic chạy tải, [load/run.js](../../load/run.js) là CLI. Cách chạy và bảng đối chiếu chỉ số C4 nằm trong [load/README.md](../../load/README.md).
- Script chỉ dùng contract web PA5 ([docs/contract/pa5-web.md](../contract/pa5-web.md)), không truy cập DB, không thêm dependency.
- Trước khi gửi, đọc lịch sử bài nộp để lấy mốc. Bài cũ không bao giờ được tính vào lần chạy.
- Gặp 429 thì chờ `Retry-After` rồi nộp lại. Gặp 5xx hoặc mất phản hồi thì đối soát lịch sử trước, chỉ nộp lại khi chưa có bài mới.
- Kết thúc thì đối soát theo từng tài khoản để phát hiện bài trùng. Mặc định dừng sau 14,5 phút và vẫn in báo cáo.
- Có `LOAD_OBSERVER_TOKEN` thì báo cáo lấy thêm số bài đến model, chi phí và thời điểm queue xử lý hết từ `/ops/api/labs/:id/summary`.
- Đo thời gian bằng đồng hồ đơn điệu, vì đồng hồ hệ thống trong Docker Desktop từng nhảy 7 giờ giữa lúc chạy.

## U1 · Container, lab mới, 80 tài khoản

- [load/lab.js](../../load/lab.js): token TA tạo lab mới qua form `POST /ta/labs` cho mỗi lần chạy.
- [load/fixtures/merge-sort](../../load/fixtures/merge-sort): đề, 2 constraint có mức trừ, 4 test và bài AC dùng merge sort. Đã biên dịch bằng g++ và chạy đạt cả 4 test.
- [load/Dockerfile](../../load/Dockerfile): image chỉ chứa runner và fixture, chạy bằng user `node`, mọi giá trị nhận qua `-e NAME`. Không mount, không truy cập DB.
- [src/web/store.js](../../src/web/store.js): thêm lớp 3 `Lớp kiểm thử tải`, gồm `load-ta-token` và `load01-token` … `load80-token`. Lớp 1 dùng quay video C2 không bị lẫn bài tải. **Đây là vùng code của Tín, cần Tín review.**
- [load/make-tokens.js](../../load/make-tokens.js): sinh token riêng cho 81 alias theo định dạng `MARKING_ACCOUNTS`, kèm sẵn giá trị `LOAD_TA_TOKEN` và `LOAD_ACCOUNTS`. File output `load-tokens.json` đã nằm trong `.gitignore`.

## Đã kiểm tra

- `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` đều đạt (503 pass, 0 fail, 12 test Docker được bỏ qua).
- Test với app thật chạy trong bộ nhớ: TA lớp tải tạo lab, 80 tài khoản nộp bài, không mất, không trùng. Tài khoản tải bị từ chối 403 khi nộp vào lab của lớp 1.
- `docker run` với 80 tài khoản trên server local: gửi trong cửa sổ 9.997 ms, 80/80 được nhận, server đếm `receivedCount` = 80, không có 5xx, báo cáo không chứa token.

## Giới hạn và rủi ro

- Server local không chạy worker, nên chưa có bài nào được chấm xong. p50/p95 và thời gian queue xử lý hết chỉ đo được trên deployment ở U3.
- Với Postgres, web seed thêm 81 user, tức khoảng 160 câu lệnh mỗi lần khởi động. Trên Neon có thể làm khởi động chậm vài giây. Tín nên kiểm health check khi deploy.
- Bản lưu trong bộ nhớ của `/ops/api/labs/:id/summary` bỏ qua tham số `from`. Lab mới cho mỗi lần chạy đã tránh được vấn đề này.
- Script dựa vào thuộc tính `data-sub-id` trên trang lab của sinh viên để đối soát. Nếu Tín đổi HTML này, phải sửa `historyIdsFrom` trong `load/lib.js`. Test với app thật sẽ báo lỗi nếu điều này xảy ra.

## Cần từ người khác

| Từ | Cần gì | Dùng cho |
|---|---|---|
| Tín | Review thay đổi seed trong `src/web/store.js` | 80 tài khoản |
| Tín | Gộp `markingAccounts` từ `load-tokens.json` vào `MARKING_ACCOUNTS` trên bản deploy. Tuệ gửi file qua kênh riêng | 80 tài khoản trên bản public |
| Tín | URL HTTPS của bản deploy và SHA đang chạy | U3, video |
| Tín | Xác nhận bản public khớp tag `pa5` trước khi quay | Video C2 |
| Tùng | Token observer chỉ đọc, gửi qua kênh riêng | Model và chi phí trong báo cáo, ảnh dashboard |
| Tùng | Log và bằng chứng phát hiện sự cố | Post-mortem |
| Tùng | Review PR `tue/pa5-load` | Merge U1, U2 |

## Việc tiếp theo, theo thứ tự

1. Đọc [tue-pa5-review.md](tue-pa5-review.md), xác nhận các quyết định, nhắc Tùng và Tín review PR.
2. Chạy `node load/make-tokens.js > load-tokens.json` rồi gửi file cho Tín qua kênh riêng.
3. **U3**
   - Khi có URL và token: chạy thử 5 tài khoản, sau đó chạy đủ 80.
   - Trong lúc chạy, chụp ảnh dashboard và mở trace.
   - Tìm thành phần nghẽn đầu tiên và phối hợp Tùng sửa. Không tắt sandbox, không bỏ qua model.
   - Chạy lại sau khi sửa, rồi viết `load/RESULT.md` gồm: ngày giờ, URL, SHA, lệnh, output, ảnh, link commit cải thiện, ảnh hưởng của cost cap.
4. **U4**
   - Viết `docs/postmortem/<YYYY-MM-DD>-<slug>.md` đủ 7 mục.
   - Đề tài gợi ý: CI tại `2c356ca` cho hai kết quả khác nhau. Cần đối chiếu log trước khi kết luận. Không suy ra hết quota chỉ từ `model_error`.
   - Tổng hợp `SELF_ASSESSMENT_REPORT.md` của 3 người.
   - Tập quay video 6 bước theo mục 7 của plan.
5. **C6**: kiểm tra AI-LOG có đủ mục về deployment, dashboard, alert, load script và post-mortem.

## Mốc còn lại

| Thời điểm | Việc |
|---|---|
| 15/12, 20:00 | Chạy lại 80 bài, chốt `RESULT.md` và post-mortem, tập quay |
| 16/12, trước 12:00 | Kiểm lệnh chạy tải từ môi trường sạch, gửi bản tự chấm |
| 16/12, trước 16:00 | Quay video trên bản đã gắn tag, kiểm link bằng cửa sổ ẩn danh, gửi Tín |
| 16/12, trước 18:00 | Xác nhận link video trong bản nộp mở được |
| 17–23/12 | Theo dõi kết quả chạy tải và khả năng truy cập bằng chứng |

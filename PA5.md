# LeeTKOB · PA5

**Tình trạng ngày 16/12/2026.** Mã PA5 và công cụ chạy tải đã tích hợp vào
`main` qua [PR #64](https://github.com/tinphan247/2026-AWAD-PA02/pull/64) và
[PR #65](https://github.com/tinphan247/2026-AWAD-PA02/pull/65). Xác nhận
SHA phát hành và quyền truy cập trên [URL HTTPS của nhóm](https://two026-awad-pa02.onrender.com/)
theo các bước bên dưới trước khi quay và đóng gói.

## C1 · Xem phiên bản và triển khai

Mở trang đăng nhập trong cửa sổ riêng tư. Dòng **LeeTKOB · Build** cuối trang hiển thị commit của web. So với `git rev-parse 'pa5^{commit}'` và SHA của worker đang hoạt động trên dashboard. Giá trị `dev` nghĩa là thiếu SHA hợp lệ. [Health check](https://two026-awad-pa02.onrender.com/healthz) chỉ kiểm HTTP. Kiểm worker bằng một bài mới có kết quả và trace.

| Môi trường | Nơi cấu hình và cách khởi động |
|---|---|
| Local | Node 24, `npm ci` rồi `npm run dev`. `.env` ở máy cá nhân. Chỉ dùng `SEED_DEMO=1` khi không cấu hình DB. Bộ nhớ phục vụ thử UI, không chạy hàng đợi Postgres. |
| Web | Render Web Service từ [Dockerfile](Dockerfile) ở root. Trong Environment đặt `NODE_ENV=production`, `DATABASE_URL` (Supabase Postgres) và `MARKING_ACCOUNTS`. Render cấp `PORT` và `RENDER_GIT_COMMIT`. Nếu host thiếu metadata, đặt `BUILD_SHA` đúng SHA của bản đang deploy. |
| Database | Supabase Postgres. Web áp dụng [migrations](db/migrations/) khi khởi động. Kiểm danh sách trong `schema_migrations` trước khi bật worker mới. 008 thêm bảng khiếu nại, quyết định và lịch sử duyệt. |
| Worker | VM Azure, Node 24, Docker, [systemd unit](deploy/leetkob-worker.service). Cấu hình trong `/etc/leetkob/worker.env` gồm DB cùng môi trường, model, hạn mức, `SANDBOX_IMAGE` và `BUILD_SHA`. Chỉ worker giữ key model. Xem [hướng dẫn VM](docs/azure-vm.md). |

**Tài khoản chấm.** Đặt `MARKING_ACCOUNTS` tại Render dưới dạng JSON object ánh xạ bí danh của web store sang giá trị đăng nhập riêng. Cấu hình `admin-token`, `ta1-token`, `sv1-token`, `sv2-token`, `observer-token`, TA lớp tải và 80 sinh viên tải. Mỗi giá trị dài 24–128 ký tự, dùng chữ, số, dấu gạch ngang hoặc gạch dưới và khác mọi giá trị còn lại. Lớp tải và quy ước bí danh có trong [hướng dẫn runner](load/README.md#accounts). Nếu bỏ biến này, web dùng tài khoản demo. Đặt thông tin truy cập riêng trong `ACCESS.md` của ZIP, không đưa vào Git, ảnh hoặc video.

### Triển khai một bản

1. Ghi lại SHA, cấu hình và image đang chạy để rollback. Chọn commit tích hợp có CI đạt trên main. Với bản nộp, push tag `pa5` trên commit đó và giữ repository public.
2. Tạm dừng tiếp nhận việc mới trong đợt chuyển bản, đợi hàng đợi xử lý hết và dừng dịch vụ worker. Chọn **Manual Deploy → Deploy a specific commit** trên Render, chọn đúng commit đã chốt. Kiểm log khởi động, migration, HTTPS và SHA trên trang đăng nhập.
3. Trong checkout sạch trên Azure, fetch tag, checkout đúng commit và chạy `npm ci`. Build sandbox từ thư mục `sandbox/` với tag theo SHA. Đặt `SANDBOX_IMAGE` trùng chính xác image vừa build, cập nhật `BUILD_SHA`. Khởi động lại `leetkob-worker.service` và kiểm tra trạng thái dịch vụ. Giữ sandbox và trần chi phí bật.
4. Dùng phiên mới cho từng vai trò. Kiểm một lượt nộp, chấm và tra cứu. Đối chiếu SHA web và worker, thời điểm heartbeat cùng ID bài vừa chấm. Khi phát hành chính thức, giữ nguyên bản đã gắn tag tới 22:00 ngày 23/12/2026 UTC+7.

### Quay lui

Dừng worker mới. Kiểm khả năng đọc dữ liệu và giữ nguyên hiệu lực các khoản đã gỡ trên bản cũ trước khi mở lại. Nếu bản cũ không hiểu dữ liệu khiếu nại, giữ dừng ghi và khôi phục bản tương thích. Không xóa lịch sử chấm hoặc tự động hạ schema. Trên Render chọn lại SHA hoạt động trước đó. Trên Azure dùng lại checkout, dependencies, image và cấu hình cùng phiên bản đó, sau đó khởi động worker. Kiểm lại SHA, quyền truy cập, một bài chấm và điểm đã công bố. Không di chuyển tag đã nộp.

## C2 · Kịch bản nghiệm thu

[Contract HTTP](docs/contract/pa5-web.md) mô tả mã lỗi và payload. Dùng ba phiên riêng cho TA, SV1 và SV2. Giờ nhập trên form là UTC+7.

1. TA tạo lab có bộ test và hạn đủ gần để Publish trong lúc quay. Đặt một luật cứng trừ 3 và một ràng buộc semantic trừ 4. Ví dụ trong [test walkthrough](test/web/postgres-store.test.js).
2. SV1 và SV2 lần lượt nộp bài qua test, SV2 có vi phạm. Trang tự cập nhật trạng thái và kết quả. Ghi ID hai bài. Trước Publish, SV2 mở **Bài nộp → Khiếu nại theo mã bài nộp**, chọn ràng buộc và giải thích. Hệ thống trả `409 lab-not-published`.
3. TA mở review, xem bằng chứng, ghi quyết định. Hết hạn và hết mục chờ mới Publish được. Bấm lại giữ nguyên thời điểm công bố.
4. Mỗi SV mở bài của mình hoặc chọn **Cập nhật điểm và phản hồi**. Hai khoản trừ 3 và 4 trên bài AC cho kết quả 3/10. Điểm SV1 là 10/10 nếu không có khoản trừ.
5. SV2 gửi đơn cho khoản 3. TA vào danh sách khiếu nại của lab, mở đơn và bác kèm lý do. SV2 xem lý do. Dùng khoản 4 độc lập để thử Accept nếu có. Điểm mới là 7/10. Mỗi quyết định lưu TA, thời gian, lý do và hai mức điểm. TA có thể gỡ khoản đã bác bằng một lần sửa điểm riêng có lý do. Đơn cũ vẫn được lưu.
6. SV1 nhập ID bài SV2 trong **Khiếu nại theo mã bài nộp**. Hệ thống trả `403 forbidden` và không ghi đơn.

### Căn cứ từ Product Owners

- [FAQ-01](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-01), [FAQ-02](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-02), [FAQ-03](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-03) quy định phạm vi lớp, quyền chủ bài và lần nộp cuối trước hạn.
- [FAQ-04](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-04), [FAQ-11](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-11) quy định bài không AC nhận 0, bài AC trừ một lần mỗi ràng buộc và tối thiểu 0.
- [FAQ-06](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-06), [FAQ-08](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-08) phân biệt ràng buộc của đề với kết quả soát chưa công bố.
- [FAQ-09](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-09), [FAQ-10](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-10), [FAQ-12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-12) quy định TA duyệt, lấy mẫu, Publish và lịch sử đổi điểm.
- [FAQ-13](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-13), [FAQ-14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-14) cho phép gửi một lần mỗi khoản trong 7 ngày tính từ Publish. SV không được mở lại đơn đã bác.

**Video nghiệm thu.** [Xem video C2 (6 bước trên URL HTTPS)](https://youtu.be/96WXk4runl4).
Lưu ý minh bạch: trong bản quay này, ở bước duyệt bài của TA có thao tác nhầm
chọn Pass cho bài có vi phạm; các bước còn lại (nộp bài, khiếu nại sớm `409`,
Publish, xem điểm, khiếu nại và chặn truy cập chéo `403`) thực hiện đúng kịch
bản trong [docs/video-c2-pa5.md](docs/video-c2-pa5.md).

## C3 · Quan sát hệ thống

Dùng tài khoản observer trong `ACCESS.md` để mở
[logs](https://two026-awad-pa02.onrender.com/ops/logs),
[dashboard](https://two026-awad-pa02.onrender.com/ops/dashboard) và
[SLO](https://two026-awad-pa02.onrender.com/ops/api/slo). Tra theo ID bài nộp
và mở trace tại `/ops/traces/<submissionId>`. Đối chiếu SHA worker trong
dashboard với footer web.

Trong cửa sổ 15 phút, SLO yêu cầu ít nhất 95% bài đã quan sát đủ 60 giây
đạt `judged` trong 60 giây. Khi tỷ lệ thấp hơn 95%, worker ghi sự kiện
cảnh báo và dashboard hiển thị thời điểm cảnh báo. Cần đối chiếu một lần
cảnh báo thực tế với log trên deployment để hoàn tất bằng chứng C3.

## C4 · Chạy tải

Từ root repo, đặt bốn biến dưới đây trong phiên shell theo thông tin cấp
riêng trong `ACCESS.md`. Runner tạo lab mới bằng TA lớp tải và ghi báo cáo
JSON vào `report.json`.

```sh
docker build -t leetkob-load load
docker run --rm -e LOAD_BASE_URL -e LOAD_TA_TOKEN -e LOAD_ACCOUNTS \
  -e LOAD_OBSERVER_TOKEN leetkob-load > report.json
```

Xem [hướng dẫn và trường dữ liệu](load/README.md). Kết quả các lần chạy trên
URL public, thành phần nghẽn và ảnh dashboard nằm trong
[load/RESULT.md](load/RESULT.md).

## C5–C6 · Báo cáo và bằng chứng

Post-mortem C5:
[Eval gate trên tag `pa4` thất bại vì Gemini trả 503](docs/postmortem/2026-12-02-pa4-tag-eval-503.md).
Cả nhóm đối chiếu
[AI-LOG.md](AI-LOG.md), model thực chạy và chi phí đo trên một lab.
Dùng [báo cáo tự chấm PA5](SELF_ASSESSMENT_REPORT.md) để tổng hợp bằng chứng
và chốt điểm trước khi làm ZIP theo [checklist](PA5_TIN_SPEC.md#t4).

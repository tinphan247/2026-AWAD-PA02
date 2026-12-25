# PA6 F9 · Xem điểm và xử lý khiếu nại

Tín xử lý khiếu nại bằng TA lớp 1. Tuệ giữ hai phiên sinh viên của lớp 1. Dùng lab và bài nộp mới từ [F2](tin-f2-lab.md) và [F8](tin-f8-review-publish.md). Ghi SHA triển khai, ID lab, ID hai bài và ID từng khoản trừ cần kiểm.

## Trước và sau Publish

| Thời điểm                     | Thao tác                                                                                                                         | Kết quả mong đợi                                                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Trước Publish                 | Trong phiên chủ bài, mở chi tiết bài đã chấm và gửi yêu cầu khiếu nại sớm tới `POST /student/submissions/SUBMISSION_ID/appeals`. | Có kết quả test, điểm constraint vẫn chờ công bố, evidence constraint chưa xuất hiện. Yêu cầu trả `409 lab-not-published` và không tạo đơn. |
| Ngay sau Publish              | Hai sinh viên lần lượt mở bài của mình. Đối chiếu kết quả test, điểm constraint, mức trừ và evidence do TA xác nhận.             | Bài AC không có khoản trừ là **10/10**. Nếu bài AC còn hai khoản trừ 3 và 4 điểm thì điểm constraint là **3/10**.                           |
| Sau Publish, phiên SV còn lại | Mở trực tiếp chi tiết bài của người kia, rồi thử gửi khiếu nại vào cùng bài đó.                                                  | Cả GET chi tiết và POST khiếu nại trả `403`. Điểm, evidence và lịch sử của chủ bài giữ nguyên.                                              |

Khi cần gửi yêu cầu trực tiếp, dùng form **Khiếu nại theo mã bài nộp** trên trang lab của sinh viên hoặc gửi các trường `constraintId` và `explanation` từ phiên đang kiểm. Dùng ID constraint thực tế của khoản trừ, lấy từ form hoặc tab Network của phiên có quyền. Để nhận phản hồi JSON, gửi `Accept: application/json` với body `application/x-www-form-urlencoded` theo [hợp đồng API khiếu nại](../contract/pa5-web.md#appeal-one-deduction). Form HTML thành công chuyển về trang bài nộp qua `303`.

## Xử lý hai đơn riêng

1. Trong phiên chủ bài, chọn đúng khoản trừ và gửi giải thích. Tải lại để xác nhận **Chờ phản hồi** và điểm chưa đổi. Hệ thống nhận một đơn cho mỗi khoản trừ trên bài AC được tính, trong vòng bảy ngày kể từ lúc công bố.
2. Tín mở đơn ở trang chi tiết bài của TA, đối chiếu constraint và evidence rồi chọn **Bác đơn** với lý do cụ thể. Sinh viên tải lại, thấy **Đã bác**, lý do và điểm giữ nguyên. Với mẫu hai khoản trừ, bác đơn cho khoản 3 điểm giữ **3/10**.
3. Dùng **khoản trừ khác** để kiểm chấp nhận. Tín ghi lý do và bấm **Chấp nhận**. Nếu gỡ khoản 4 điểm trong mẫu trên, sinh viên thấy **7/10** và lý do mới. Đơn bị bác ở bước trước vẫn giữ lịch sử. Nếu trong slot chỉ có một khoản trừ, trình bày nhánh tương ứng rồi dùng test tích hợp để chỉ nhánh còn lại.
4. Mở lại trang sinh viên và màn hình TA. Đối chiếu điểm sau tải lại, lý do từng quyết định và nhật ký phía TA gồm người quyết định, thời điểm, điểm trước và sau. Ghi ID kỹ thuật vào bảng bằng chứng. Che định danh sinh viên khi lưu ảnh.

## Kiểm chứng cục bộ

[Test tích hợp C2 trên Postgres cục bộ](../../test/web/postgres-store.test.js) dùng hai phiên sinh viên và phán quyết giả lập có kiểm soát. Test xác nhận điểm và evidence chỉ hiện cho chủ bài sau Publish, hai lần từ chối sai thời điểm hoặc sai chủ, điểm **3 → 3 → 7** và nhật ký hai đơn với TA, thời điểm và lý do. [Test khiếu nại](../../test/web/appeals.test.js) kiểm thêm hạn bảy ngày, đơn trùng và quyền của TA lớp khác.

```powershell
node --test --test-name-pattern 'C2 walkthrough' test/web/postgres-store.test.js
node --test test/web/appeals.test.js test/web/human-gate.test.js
```

Kết quả cục bộ xác nhận luồng web và dữ liệu lưu trong Postgres. Còn cần chạy ca F9 với bài nộp mới trên deployment demo PA6 trước khi tự chấm.

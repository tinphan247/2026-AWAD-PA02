# PA6 F2 · Tạo lab và kiểm dữ liệu sau tải lại

Tín tạo lab bằng phiên TA lớp 1. Tuệ mở trang của sinh viên cùng lớp để đối chiếu đề và mức trừ. Dùng [checklist F1](tin-f1-roles.md) để nhận đúng phiên trước khi thao tác.

## Chuẩn bị lab

- **Tiêu đề.** `PA6 · Sắp xếp mảng`. Khi tập, thêm chữ `Tập` và dùng lab riêng. Trong slot chấm, tạo lab mới trước giám khảo.
- **Đề bài.** Cho số nguyên `n` và `n` số nguyên. In dãy đã sắp xếp theo thứ tự không giảm trên một dòng, mỗi số cách nhau một dấu cách. Tự cài đặt thuật toán sắp xếp ổn định, không gọi `std::sort`.
- **Hạn nộp.** Chọn ngày giờ Việt Nam đủ để hai sinh viên mở lab và nộp bài. Khi tập, đo thời gian thao tác để đặt hạn vừa kịp bước Publish trong [kịch bản PA6](../../PA6_SPEC.md).
- **Bộ test.** Chọn đủ tám file `01.in`, `01.out` đến `04.in`, `04.out` trong [fixture sắp xếp](../../load/fixtures/merge-sort/tests). Đếm được bốn cặp hoàn chỉnh.

Nhập hai dòng vào ô ràng buộc. Dòng đầu là luật cứng, dòng sau là ràng buộc ngữ nghĩa.

```text
Do not call `std::sort`. | 3
Dùng thuật toán sắp xếp ổn định. | 4
```

## Thao tác và bằng chứng

1. Mở `/ta/labs/new`, điền dữ liệu trên và bấm **Tạo lab** một lần. Yêu cầu `POST /ta/labs` phải trả `303` tới `/ta/labs/LAB_ID/review`.
2. Trong phiên TA, kiểm cùng ID, tiêu đề, lớp, hạn nộp và **4** bộ test. Tải lại trang review. Yêu cầu `GET` phải trả `200` và các giá trị vẫn giữ nguyên.
3. Trong phiên sinh viên cùng lớp, mở `/student/labs/LAB_ID` và tải lại. Kiểm đề bài, **4 test**, hai dòng ràng buộc và mức trừ **3** và **4** điểm. Đối chiếu cùng ID với phiên TA.
4. Ghi SHA trên footer, ID lab, hạn nộp, số cặp test, kết quả trước và sau tải lại. Dùng ảnh trang review và trang sinh viên nếu cần đính kèm bằng chứng. Lúc chia sẻ màn hình, tránh mở vùng có cookie hoặc thông tin đăng nhập.

Nếu gặp lỗi thiếu cặp `.in`/`.out`, đối chiếu tên file và chọn lại danh sách đầy đủ. Nếu mất phản hồi sau khi gửi, mở danh sách lab của TA để tìm lab vừa tạo trước khi gửi lại.

## Kiểm chứng cục bộ

[Test tích hợp F2](../../test/web/postgres-store.test.js) tạo một lab qua chính form HTTP bằng tài khoản TA và dùng PGlite để chạy schema Postgres cục bộ. Hai yêu cầu GET liên tiếp theo từng vai trò xác nhận dữ liệu hiển thị sau tải lại. Test cũng đọc từ store để đối chiếu chính xác nội dung hai cặp test, lớp, người tạo, hạn nộp theo UTC và `ban_list`/`semantic` với đúng mức trừ.

```powershell
node --test --test-name-pattern 'retains its statement' test/web/postgres-store.test.js
```

Kết quả cục bộ xác nhận luồng tạo và tải lại. F2 trên deployment demo vẫn chờ diễn tập trực tiếp trên SHA nhóm chọn.

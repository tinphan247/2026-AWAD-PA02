# PA6 F1 · Kiểm vai trò và quyền lớp

Tín thao tác Admin và TA. Tuệ mở phiên sinh viên. Tùng kiểm lại kết quả từ phiên TA lớp 2 hoặc máy dự phòng. Dùng [kịch bản PA6](../../PA6_SPEC.md) để đồng bộ thời điểm kiểm với lượt tạo lab.

## Chuẩn bị

- Ghi SHA dự kiến demo và đối chiếu footer đăng nhập. Trong cửa sổ chấm PA5, giữ nguyên bản public tại tag `pa5` và chuẩn bị các phiên bằng môi trường tập riêng.
- Mở riêng Admin, TA lớp 1, TA lớp 2, SV1 và SV2. Dùng profile hoặc trình duyệt tách cookie. Kiểm tài khoản đang hiển thị trước mỗi bước.
- Nhận thông tin đăng nhập qua kênh riêng. Xác nhận `MARKING_ACCOUNTS` của bản demo có ánh xạ cho TA lớp 2, bên cạnh các vai đã dùng ở PA5. Repo có bí danh TA lớp 2 sẵn trong store nhưng cấu hình tài khoản chấm có thể chỉ chứa một phần số bí danh. Nếu thiếu, ghi blocker và chờ Tín duyệt cấu hình trước khi sửa Render.
- Khi tập, dùng lab riêng của lớp 1 và ghi ID. Trong slot chấm, lấy ID từ lab vừa tạo trực tiếp. Mở DevTools → Network để đọc mã HTTP. Chỉ trình chiếu dòng yêu cầu và mã trả về, tránh mở Cookie, Headers hoặc payload đăng nhập.

## Thao tác và kết quả mong đợi

| Phiên            | Thao tác                                                                                                                         | Kết quả                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Admin            | Đăng nhập, vào `/ta`, mở `/ta/labs/LAB_ID/review` của lớp 1. Mở `/ta/labs/new`.                                                  | `/ta` và review trả `200`. Trang tạo lab trả `403` vì thao tác tạo lab dành cho TA.  |
| TA lớp 1         | Đăng nhập, vào `/ta`, mở `/ta/labs/LAB_ID/review` rồi tải lại trang.                                                             | Danh sách có lab vừa tạo. Cả hai lần mở review trả `200`.                            |
| TA lớp 2         | Đăng nhập, vào `/ta`, dán cùng đường dẫn `/ta/labs/LAB_ID/review`. Nếu đã có bài thử, kiểm thêm `/ta/submissions/SUBMISSION_ID`. | Danh sách của TA lớp 2 không có lab lớp 1. Hai đường dẫn tài nguyên lớp 1 trả `403`. |
| SV1 và SV2 lớp 1 | Từng người đăng nhập và mở `/student/labs/LAB_ID`. Dùng một phiên SV mở `/ta/labs/LAB_ID/review`.                                | Trang lab của mỗi SV trả `200`. Đường dẫn review trả `403`.                          |

Nếu thấy `404`, quay lại phiên TA lớp 1 xác nhận lab tồn tại và đang dùng cùng host, cùng ID. Nếu bị chuyển về đăng nhập, kiểm lại phiên. Ghi lại từng kết quả sau khi đã xác nhận đúng tài khoản.

## Ghi bằng chứng F1

Ghi ngày giờ, SHA từ footer, ID lab thử, vai trò, đường dẫn, mã HTTP mong đợi và thực tế. Dùng ảnh đã che tên tài khoản nếu cần. Đánh dấu từng hàng đạt, lỗi hoặc chưa chạy. Chỉ cập nhật điểm F1 sau khi đối chiếu các hàng trên deployment dùng để demo.

**Hiện trạng.** Đã đối chiếu route và test local tại bản nền hiện tại. Còn cần kiểm phiên TA lớp 2, mã `200`/`403` và SHA thực tế trên deployment demo. Test tài khoản chấm hiện dùng bốn bí danh giả lập. Test luồng web kiểm `403` cho TA lớp khác khi mở review, còn test human gate kiểm `403` cho TA lớp khác và sinh viên khi yêu cầu Publish.

- [Web routes và kiểm quyền lớp](../../src/web/routes.js)
- [Ánh xạ tài khoản chấm](../../src/web/marking.js)
- [Test luồng web và đăng nhập](../../test/web/flow.test.js)
- [Test quyền Publish](../../test/web/human-gate.test.js)

# PA6 F8 · Hàng đợi review và công bố kết quả

Tín thao tác bằng TA lớp 1. Tuệ giữ phiên sinh viên và hỗ trợ thao tác ở phiên khác vai trò. Tùng xác nhận worker đã chấm xong các bài được tính. Dùng lab vừa tạo ở [F2](tin-f2-lab.md) và các phiên đã kiểm ở [F1](tin-f1-roles.md).

## Hàng đợi review

1. Mở `/ta/labs/LAB_ID/review` ở phiên TA đúng lớp. So sánh tab **Review queue** và **Tất cả verdict**. Hàng đợi gồm mọi `violation`, mọi `unsure` và mẫu `pass` do server chọn. Số verdict `pass` trong mẫu là 10% số verdict `pass` được xét, làm tròn lên.
2. Tải lại tab **Review queue** và đối chiếu các dòng đã chọn. Ở tab **Tất cả verdict**, chỉ ra một dòng có nhãn **không vào mẫu review 10%** nếu có. Nếu lượt demo không sinh `unsure`, ghi rõ tình huống này và mở test cục bộ minh họa nhánh đó khi được hỏi.
3. Giữ ít nhất một mục chưa có quyết định để kiểm thử từ chối Publish. Chờ hết hạn nộp và kiểm các bài được tính đều đã chấm xong. Khi hạn nộp hoặc khâu chấm còn chặn, mã trả về chưa chứng minh được điều kiện hàng đợi.

## Kiểm Publish và tải lại

| Phiên                           | Thao tác trên cùng lab sau hạn nộp                                                                        | Kết quả mong đợi                                                                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| SV hoặc TA lớp khác             | Gửi trực tiếp `POST /ta/labs/LAB_ID/publish` từ phiên đó. Kiểm cả hai phiên khi diễn tập.                 | HTTP `403`. Khi TA đúng lớp tải lại trang review, lab vẫn chưa công bố.                                                                       |
| TA đúng lớp, còn mục chưa duyệt | Bấm **Công bố kết quả**.                                                                                  | HTTP `409` với thông báo còn mục chưa được trợ giảng quyết định. Tải lại trang review, đếm lại mục chờ và xác nhận lab chưa công bố.          |
| TA đúng lớp, đã xử lý hàng đợi  | Duyệt từng mục, đọc constraint và đối chiếu evidence trước khi chọn. Bấm **Công bố kết quả** rồi tải lại. | `303` về trang review. Trạng thái **Đã công bố** và thời điểm công bố vẫn hiển thị khi tải lại. Các `pass` ngoài mẫu không cần quyết định TA. |

Nếu phiên bị từ chối không có nút Publish, thực hiện yêu cầu từ DevTools Console đang mở trên đúng website và đúng phiên. Thay `LAB_ID` bằng ID lab vừa tạo trong đường dẫn. Console chỉ cần in mã HTTP.

```js
const response = await fetch('/ta/labs/LAB_ID/publish', { method: 'POST', redirect: 'manual' });
console.log(response.status);
```

Trong trình duyệt, yêu cầu thành công với `redirect: 'manual'` có thể hiện `0` trong Console. Dùng tab Network để đọc `303` hoặc dùng nút Publish của TA và kiểm trang đích. Ghi SHA, ID lab, hạn nộp, số dòng trong hàng đợi, mã HTTP và trạng thái trước/sau. Ảnh bằng chứng chỉ cần phần verdict, trạng thái hoặc dòng yêu cầu, sau khi che định danh sinh viên.

## Kiểm chứng cục bộ

[Test chọn mẫu](../../test/unit/review-queue.test.js) kiểm tỷ lệ và tính ổn định. [Test human gate](../../test/web/human-gate.test.js) dựng hai bài đã chấm ở store cục bộ với một `violation`, một `unsure` và hai `pass`. Nó kiểm hàng đợi còn ba mục sau khi Publish bị từ chối, một `pass` trong mẫu vẫn chặn Publish, và `pass` ngoài mẫu có thể giữ nguyên khi Publish thành công. Test quyền xác nhận yêu cầu của sinh viên và TA lớp khác không đổi trạng thái công bố.

```powershell
node --test test/web/human-gate.test.js test/unit/review-queue.test.js test/web/flow.test.js
```

Kết quả này kiểm hành vi route với dữ liệu cục bộ. F8 còn chờ chạy trực tiếp trên deployment demo PA6 với lab mới.

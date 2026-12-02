# PA#4 — LeeTKOB

Nhóm: Phan Trung Tín (23120372), Nguyễn Sơn Tùng (23120399), Minh Tuệ (23120398).

Repo: <https://github.com/tinphan247/2026-AWAD-PA02>

> Mọi mục dưới đây có bằng chứng trong repo; chỗ chưa có bằng chứng thì ghi rõ
> là chưa có.

## Guardrails (tiêu chí 3)

Năm guardrail nằm trong `src/model/judge.js` (hàm `judgeConstraint`, dùng chung
cho worker và `bin/check.mjs`) và `src/domain/scoring.js`. Khi một guardrail
chặn, cặp (bài nộp, constraint) thành `unsure` kèm lý do để TA quyết định; không
guardrail nào tự đưa ra `pass` hay `violation`. Mỗi guardrail là **một commit**
chứa cả test và code, test dùng model giả nên không gọi mạng.

| # | Guardrail | Khi chặn | Test (số test) | Commit |
|---|---|---|---|---|
| 1 | Schema | Reply của model phải là đúng một tài liệu JSON hợp lệ. Code fence markdown, chữ trước hoặc sau JSON, nhiều verdict hoặc nhiều JSON trong một reply, verdict lạ, thiếu hoặc sai kiểu trường → `unsure` (`schema_invalid`) | `test/unit/guardrail-schema.test.js` (9) | `cfbdf52` |
| 2 | Evidence | Mọi dòng evidence phải có trong code model được xem. Dòng chỉ là comment (rỗng sau khi ẩn danh) bị loại → `unsure` (`evidence_mismatch`); dòng code thật nằm sau comment vẫn được nhận và trả đúng text và số dòng gốc | `test/unit/guardrail-evidence.test.js` (9) | `f8bbdf0` |
| 3 | Timeout | `judgeConstraint` tự đặt hạn chót cho lời gọi model. Client bỏ qua `timeoutMs` hoặc treo vẫn không làm kẹt worker → `unsure` (`timeout`) | `test/unit/guardrail-timeout.test.js` (7) | `92752be` |
| 4 | Cost cap mỗi lab | Chỉ khi chi phí đã tiêu **nhỏ hơn hẳn** trần thì mới gọi model; trần hoặc chi phí không phải số (NaN), trần 0 hoặc âm đều không gọi → `unsure` (`cost_cap`) | `test/unit/guardrail-cost-cap.test.js` (10, gồm hai test chạy cả pipeline) | `0340779` |
| 5 | Model không đổi điểm | Điểm trừ chỉ đến từ constraint mà TA quyết `violation` (`totalDeduction()`); verdict của model chỉ vào hàng chờ TA | `test/unit/guardrail-no-model-marks.test.js` (7) | `03f3e4f` |

Chi tiết từng guardrail:

1. **Schema.** Trước PA#4, `parseModelJson` gỡ code fence nên reply có fence vẫn
   được nhận; nay không còn gỡ. Hai test cũ trong `test/unit/model-judge.test.js`
   từng coi reply có fence là hợp lệ nên đã được sửa (xem mục "Quyết định review"
   trong `AI-LOG.md`): test log lời gọi đổi sang reply JSON trần với assertion giữ
   nguyên; test `parseModelJson` bỏ khẳng định "fence được nhận" (điều ngược lại
   nay được khẳng định trong `guardrail-schema.test.js`). Không test nào bị xóa.
   Mỗi lời gọi chỉ hỏi một constraint, nên "thiếu hoặc trùng constraint" được kiểm
   bằng cách từ chối reply chứa nhiều verdict.
2. **Evidence.** Việc kiểm evidence đã có từ PA#3; PA#4 thêm kiểm dòng comment. Comment
   bị xóa khỏi code trước khi gửi model nhưng số dòng giữ nguyên, nên model không
   thể thấy nội dung của dòng comment; trích dẫn dòng đó nghĩa là evidence không
   đọc từ code được cho.
3. **Timeout.** Trước PA#4, hạn chót chỉ dựa vào việc client tôn trọng `timeoutMs`.
   Nay `withDeadline` tự đặt hạn chót; `callGemini` cũng báo request bị hủy là
   `TIMEOUT`. Mặc định là 20 giây (`MODEL_TIMEOUT_MS`); worker trên deployment đặt
   `MODEL_TIMEOUT_MS=30000` (xem `PA3.md`).
4. **Cost cap.** Cost cap đã có từ PA#3 nhưng so sánh `spent >= cap` cho kết quả sai
   khi một vế là NaN nên model vẫn được gọi; nay so sánh theo kiểu fail closed.
   Chi phí là **giá niêm yết** (free tier thực tế tính 0 đồng); model không có
   trong bảng giá dùng giá mặc định của `gemini-2.5-flash` nên chi phí không bao
   giờ bằng 0. Cap tính theo lab trong đường worker; `bin/check.mjs` (chạy dataset)
   đặt cap vô hạn. Lý do `cost_cap` được lưu vào hàng verdict (test pipeline kiểm
   điều này) và trang review của TA hiển thị `unsure: <lý do>`; chúng tôi chưa có
   test HTML riêng cho riêng lý do này.
5. **Model không đổi điểm.** `totalDeduction()` là hàm thuần: mỗi constraint tính
   một lần, chỉ khi TA quyết `violation`, tổng không dưới 0, khoản trừ sai (âm,
   NaN) bị bỏ. Test còn kiểm: trường `score` hoặc `deduction` trong reply của
   model không vào kết quả (`JudgeResult` chỉ có `verdict`, `evidence`,
   `decidedBy`, `unsureReason`, `call`) và prompt gửi model không chứa mức trừ của
   constraint. Việc hiển thị điểm cho sinh viên thuộc phần human gate (tiêu chí 4).

### Bằng chứng: gỡ guardrail thì test đỏ

Mỗi guardrail được thử bằng cách phá nó rồi chạy file test của nó (kết quả đo
ngày 2026-12-01; code được khôi phục sau mỗi lần thử):

| # | Cách phá | Kết quả |
|---|---|---|
| 1 | `parseModelJson` gỡ code fence như trước | 2 test đỏ, 7 xanh |
| 2 | Bỏ dòng loại evidence rỗng sau khi ẩn danh | 3 test đỏ, 6 xanh |
| 3 | `withDeadline` không đặt hạn chót | chạy test không kết thúc đúng cách (client giả treo mãi), runner báo file test là thất bại |
| 4 | Bỏ hẳn điều kiện cost cap | 8 test đỏ, 2 xanh |
| 5 | `totalDeduction` đếm theo `verdict` của model thay vì quyết định của TA | 3 test đỏ, 4 xanh |

Với guardrail 4, hai test chạy cả pipeline khóa hành vi đã đúng từ trước nên xanh cả
trước và sau khi sửa; các test ở mức `judgeConstraint` đỏ khi gỡ điều kiện (và hai
trường hợp NaN đỏ trên code cũ). Với guardrail 3, client giả không bao giờ trả lời nên
không có con số "đỏ/xanh" gọn: khi không có hạn chót, bài test không kết thúc.

Tự tái hiện: phá đoạn code tương ứng trong `src/model/judge.js` hoặc
`src/domain/scoring.js`, rồi `node --test test/unit/guardrail-<tên>.test.js`.

### Chạy test

`npm test` chạy 344 test: 332 đạt, 0 lỗi, 12 bị bỏ qua (đo trên `main` sau khi
merge #31 và #33). 12 test bị bỏ qua là các test tấn công sandbox cần Docker;
chúng chạy bằng `npm run test:sandbox` (job CI `sandbox`). `npm test` không cần
mạng, Docker hay database; đo ngày 2026-12-02 mất khoảng 56 giây.

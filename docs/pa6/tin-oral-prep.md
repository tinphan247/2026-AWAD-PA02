# PA6 · Phiếu ôn vấn đáp của Tín

Tập trả lời trong khoảng hai phút. Mỗi câu nói theo thứ tự **hành vi → chỗ quyết định trong code → bằng chứng → giới hạn đã kiểm**. Các câu dưới đây là bộ câu hỏi để luyện, mỗi lượt chọn một câu chính và một câu hỏi tiếp. Tắt trợ lý AI khi đến lượt vấn đáp.

**Mở sẵn trước buổi tập.** [Runbook F1–F9 và CI của #76](https://github.com/tinphan247/2026-AWAD-PA02/pull/76), [hồ sơ W1](https://github.com/tinphan247/2026-AWAD-PA02/blob/97f194c/docs/pa6/tin-w1-faq04.md) và [bản tự chấm của Tín](https://github.com/tinphan247/2026-AWAD-PA02/blob/7396991/docs/pa6/tin-self-assessment.md). Trước slot, đối chiếu SHA demo và ghi lại ID của lab hoặc bài vừa tạo. Các kết quả test dưới đây là bằng chứng cục bộ. F1, F2, F8 và F9 còn phải đối chiếu với lượt demo live.

## F1 · Vai trò và phạm vi lớp

**Hỏi — TA lớp 2 dán thẳng URL review của lab lớp 1. Server quyết định ở đâu?**

**Đáp —** Session được đọc từ cookie và ánh xạ thành user. Route review nạp lab theo ID rồi gọi `canAccessLab`. TA phải cùng lớp với lab, nên TA lớp 2 nhận `403` kể cả khi biết URL. Admin có quyền xem review khác lớp theo hàm này. Tạo lab là quyền riêng của TA có lớp, được kiểm ở route tạo lab. [Kiểm session và lớp](../../src/web/routes.js#L130) · [Route review](../../src/web/routes.js#L1125) · [Test TA lớp khác](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/flow.test.js#L137)

**Hỏi tiếp — Test đăng nhập đã đủ chứng minh TA lớp 2 vào được Render chưa?**

**Đáp —** Test dùng cấu hình giả lập để chứng minh luồng đăng nhập và kiểm quyền server. Trên SHA demo, em sẽ mở hai phiên TA riêng, xác nhận cả hai đăng nhập được, thử cùng URL review và đọc `200` ở TA lớp 1, `403` ở TA lớp 2. [Test cấu hình đăng nhập](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/flow.test.js#L268) · [Checklist live F1](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/docs/pa6/tin-f1-roles.md)

## F2 · Tạo lab và đọc lại dữ liệu

**Hỏi — Form gửi gì, vì sao reload vẫn thấy đề và test?**

**Đáp —** `POST /ta/labs` đọc form có tiêu đề, đề, hạn, các dòng `constraint | mức trừ` và file test. Router lấy lớp và người tạo từ session TA. Route ghép các cặp `.in`/`.out`, chuẩn hóa hạn nộp sang UTC và gọi Postgres store ghi lab cùng constraints. Sau `303`, lần GET trang review hoặc trang SV lấy dữ liệu theo ID lab. Test F2 tải lại ở cả hai vai và đọc trực tiếp store để so nội dung từng cặp, hai loại constraint và mức trừ. [Route tạo lab](../../src/web/routes.js#L1068) · [Postgres store](../../src/web/postgres-store.js#L240) · [Test tạo và reload](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/postgres-store.test.js#L107)

**Hỏi tiếp — Chỉ chọn `01.in` sẽ ra sao?**

**Đáp —** File lẻ không tạo được cặp. Khi không có cặp đầy đủ, server trả `400` trước khi ghi lab. Nếu đã có ít nhất một cặp hợp lệ thì file lẻ bị bỏ qua. Bởi vậy lúc demo em kiểm số cặp sau upload và đối chiếu lại sau reload. [Ghép cặp test](../../src/domain/labs.js#L107) · [Test cặp đầy đủ](../../test/unit/review-queue.test.js#L44)

## F8 · Review queue và Publish

**Hỏi — Có 11 `pass`, một `violation`, một `unsure`. Hàng đợi có mấy mục và vì sao tải lại vẫn giống?**

**Đáp —** Có bốn mục. Hai mục bắt buộc cộng `ceil(11 × 10%) = 2` pass. Server dùng seed của lab và ID verdict để xếp hạng mẫu. Cùng tập verdict và cùng seed cho cùng kết quả qua reload. Pass được chọn phải chờ TA quyết định. Pass ngoài mẫu có thể còn chưa duyệt khi Publish. [Chọn mẫu](../../src/domain/review.js#L45) · [Kiểm tỷ lệ và tính ổn định](../../test/unit/review-queue.test.js#L60)

**Hỏi tiếp — Tại sao hai lần thử Publish đều có thể trả `409`?**

**Đáp —** Sau khi kiểm quyền, Publish kiểm hạn nộp trước (`400` nếu chưa đến hạn), rồi kiểm mọi bài được tính đã `judged` (`409` nếu còn bài chưa `judged`). Tiếp đó, nếu hàng đợi còn verdict chưa được TA quyết định thì cũng `409`, nhưng thông báo khác. Em chờ chấm xong để chứng minh đúng cổng review, tải lại để xem lab chưa công bố, xử lý hết queue rồi Publish thành công với `303`. Gọi lại sau khi đã Publish giữ nguyên mốc công bố. [Route Publish](../../src/web/routes.js#L1165) · [Test quyền và cổng Publish](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/human-gate.test.js#L193)

## F9 · Điểm sau Publish và khiếu nại

**Hỏi — So sánh một khiếu nại sớm của chủ bài và một khiếu nại chéo trước Publish.**

**Đáp —** API kiểm role, lớp và chủ bài trước trạng thái Publish. Chủ bài gửi sớm nhận `409 lab-not-published`; sinh viên khác nhận `403`. Sau Publish, đơn hợp lệ phải nhắm tới một khoản TA đã trừ trên bài AC được tính. Mỗi khoản có tối đa một đơn. Tại đúng `publishedAt + 7 ngày`, API đã từ chối đơn mới. [Thứ tự kiểm tra](../../src/web/results-api.js#L50) · [Test chủ bài và hạn bảy ngày](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/appeals.test.js#L125)

**Hỏi tiếp — Đang trừ 8 và 4 điểm, vì sao chấp nhận đơn cho khoản 4 chỉ đưa điểm lên 2?**

**Đáp —** Ban đầu `max(0, 10 − 12) = 0`. Khi chấp nhận, hệ thống bỏ khoản 4 rồi tính lại từ tổng trừ còn hiệu lực, nên `max(0, 10 − 8) = 2`. Bác giữ nguyên điểm. Postgres tuần tự hóa các quyết định trên cùng submission và lưu người quyết định, thời điểm, lý do, điểm trước và sau. Trong ca C2 riêng, hai khoản 3 và 4 cho chuỗi **3 → 3 → 7** qua bác đơn rồi chấp nhận đơn khác. [Cách tính điểm](../../src/domain/appeals.js#L19) · [Giao dịch Postgres](../../src/web/postgres-appeals.js#L80) · [Bằng chứng C2](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/postgres-store.test.js#L520)

## W1 · Giải thích một thay đổi có trợ lý

**Hỏi — Team giao gì, đã giữ hoặc bỏ lựa chọn nào, và chứng minh bằng gì?**

**Đáp —** Brief của Tín yêu cầu áp dụng FAQ-04 trên production và web, giữ test CE cũ và thêm test mới. Từ parent `2b271a3` đến `c574551`, worker bật `acceptedOnly: true` nên bài không AC bỏ hard rule/model; web hiển thị 0/10 sau Publish cho verdict không AC đã có giá trị. Cổng để mặc định tắt cho caller chẩn đoán để test CE cũ vẫn đúng. Tùng approve hướng này ở #64 và lưu ý riêng ca `error` có verdict `null`. [Diff](https://github.com/tinphan247/2026-AWAD-PA02/compare/2b271a3...c574551) · [Review của Tùng](https://github.com/tinphan247/2026-AWAD-PA02/pull/64#pullrequestreview-6326004378) · [Changed / Rejected](https://github.com/tinphan247/2026-AWAD-PA02/blob/97f194c/AI-LOG.md#L2027)

**Hỏi tiếp — Bằng chứng nào chỉ đúng commit và điều gì còn cần làm rõ?**

**Đáp —** 3/3 test được chạy lại trên mã nguồn `c574551`: test CE cũ, test worker bỏ soát cho verdict không AC và test HTTP đọc điểm WA. CI của #64 chạy trên head tích hợp khác SHA. W1.1 còn chờ nhóm xác nhận brief đã thể hiện đủ giới hạn file. Danh sách file chạm vào lấy từ diff; ca `error` với verdict `null` là lưu ý ngoài ba test này. [Brief và lệnh test](https://github.com/tinphan247/2026-AWAD-PA02/blob/97f194c/docs/pa6/tin-w1-faq04.md) · [CI lịch sử #64](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/49481315912)

## Dự đoán input và tập chéo

**Tình huống — Bài sắp xếp đạt AC, có lời gọi `std::sort`, đề cấm hàm này và có constraint về tính ổn định.** Hard rule kiểm lời gọi cho constraint cấm hàm và lấy dòng gọi làm evidence. Constraint ngữ nghĩa được xử lý riêng theo pipeline. Khi model trả evidence sai dòng, dự đoán guardrail trả `unsure`; nếu chưa có phản hồi model, chỉ nói các nhánh có thể xảy ra. `violation` và `unsure` vào review queue; TA xem dòng evidence và quyết định trước Publish. Nếu bài thực tế là WA thay vì AC, worker production trả kết quả sandbox và bỏ bước soát constraint. [Đường production](../../worker/index.js#L66) · [Pipeline và cổng AC](../../src/judge/pipeline.js#L245) · [Hard rule cấm lời gọi](../../src/checker/hard-rules/ban-list.js)

**Tập phần của Tùng — Worker chết khi đang chấm.** Job đã claim có `lease_until`. Worker khác chờ lease hết rồi mới được claim lại nếu còn lượt thử. Khi worker cũ ghi kết quả muộn, `completeJob` từ chối nếu worker không còn giữ claim. Nêu bằng chứng về một bộ verdict được lưu trong ca test dùng judge giả. Trên demo, mở `/ops/traces/SUBMISSION_ID` với ID bài mới để lần từ HTTP tới queue, sandbox và kết quả. [Claim](../../src/queue/claim.js#L68) · [Ghi kết quả](../../src/queue/claim.js#L161) · [Test hồi phục](../../test/queue/exactly-once.test.js#L88)

**Nối luồng nộp bài với phần của Tín — Vì sao trang SV đổi trạng thái mà không reload?** Form nộp bài trả `303` về trang submission. Client polling API status theo ID; API chỉ cho chủ bài cùng lớp xem trạng thái chấm và kết quả test. Client dừng ở `judged` hoặc `error`. Lượt Publish thuộc luồng riêng của TA, sau đó SV tải lại để xem điểm và evidence. [API status](../../src/web/results-api.js#L128) · [Polling phía client](../../src/web/status-client.js#L37) · [Test polling](../../test/web/status-client.test.js)

**Tập phần của Tuệ — Vì sao model sai định dạng hoặc hết thời gian chưa thành điểm trừ?** Pipeline có kiểm schema, evidence, timeout và giới hạn chi phí. Evidence được kiểm trên code đã khử định danh mà model thấy, sau đó ánh xạ lại dòng gốc cho TA. Kết quả `unsure` cần TA xem lại trước Publish. Mở test pipeline, rồi chỉ bước dev-set gate trong CI. Own cases hiện chạy thủ công và chỉ báo cáo trong cấu hình đã đọc. [Kiểm evidence](../../src/model/judge.js#L103) · [Test pipeline](../../test/judge/pipeline.test.js) · [Cấu hình CI](../../.github/workflows/ci.yml)

**Tập hai phút.** Dành 20 giây nói hành vi, 40 giây mở đúng code, 40 giây chỉ assertion hoặc review, 20 giây nêu giới hạn. Tập một lượt mở repo từ đầu và một lượt đổi người chia sẻ màn hình. Dùng một bài của phiên demo để thực hành tra ID mà không đưa source hoặc thông tin đăng nhập vào bản ghi.

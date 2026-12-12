# PA5 · Spec và theo dõi công việc của Tín

**Tín phụ trách C2 (20 điểm) và C1 (10 điểm), đóng gói bài nộp và ghi phần C6 của mình.** Tuệ review T1–T4 và quay video. Tùng phụ trách worker và quan sát hệ thống. Điểm là của cả nhóm. [Kế hoạch chung](PA5_PLAN.md) dành 17 giờ triển khai và 3 giờ cho review, tích hợp, bằng chứng.

## Bảng công việc ngày 12/12/2026

**Đã xong ở local.** [Test HTTP và queue](test/web/postgres-store.test.js) dùng hai SV, một TA và judge giả. [Test khiếu nại](test/web/appeals.test.js) kiểm quyền, lỗi, thời hạn và tính điểm. [Test polling](test/web/status-client.test.js) kiểm phản hồi đến muộn và mất mạng. Chi tiết trong [AI-LOG](AI-LOG.md).

**Tiếp theo** — Tuệ review và thử luồng trên public. Khi tích hợp #60–#63, giữ cả 004–008 ở các test migration, giữ `acceptedOnly: true` cùng trace và kiểm lại ánh xạ tài khoản quan sát. Chưa gắn tag, quay chính thức hoặc nộp ZIP.

| Việc | Trạng thái | Mốc nội bộ (UTC+7) | Điều kiện để Tuệ xác nhận xong |
|---|---|---|---|
| [T1 · 4 giờ](#t1) | [API](docs/contract/pa5-web.md) và polling đã qua test local | 12/12 chốt đề xuất, 13/12 20:00 chạy được | Một bài thật có ID, tự hiện kết quả, script đọc cùng kết quả |
| [T2 · 5 giờ](#t2) | Đã có migration 008, cả hai store qua test | 13/12 20:00 có luồng cơ bản | Hai store cùng hành vi, đúng quyền, đúng điểm và có lịch sử |
| [T3 · 4 giờ](#t3) | Đã chạy 6 bước bằng HTTP với judge giả | 14/12 16:00 thử đủ 6 bước, 15/12 20:00 tập quay | Tuệ chạy được cả hai ca từ chối, Reject và Accept trên bản public |
| [T4 · 4 giờ](#t4) | Có [runbook](PA5.md) và SHA web, chờ tích hợp | 16/12 12:00 chốt SHA, 16:00 nhận video, 18:00 mục tiêu nộp | Web, worker, tag khớp nhau, kiểm ZIP sau giải nén và lưu xác nhận nộp |

Mỗi lần có PR, cập nhật trạng thái và gắn link PR, CI hoặc kết quả thử ngay cạnh ô tương ứng. Chỉ đánh dấu cả gói trong [kế hoạch nhóm](PA5_PLAN.md) sau khi Tuệ nghiệm thu. Ghi ngày, SHA, môi trường và kết quả thực tế khi thử trên public. Không ghi tài khoản, source hay dữ liệu sinh viên vào đây.

### Đã kiểm tra trên [main tại 7068ae3](https://github.com/tinphan247/2026-AWAD-PA02/tree/7068ae3)

- [x] [#58](https://github.com/tinphan247/2026-AWAD-PA02/pull/58) đã gộp. Có trang lab, lịch sử tải theo yêu cầu, trang bài riêng, TA review và Publish. Mở bài cũ bằng `fetch` trong [html.js](src/web/html.js) chưa tự theo dõi trạng thái chấm.
- [x] 23/23 test nền đạt trên Node 24.24.0 ngày 12/12, gồm luồng web, giới hạn Publish, Postgres qua PGlite và quy tắc tính khoản trừ. Lệnh kiểm tra ở cuối file. Các test này chưa chứng minh PA5 hoạt động trên production.
- [x] Đã rà soát [#60](https://github.com/tinphan247/2026-AWAD-PA02/pull/60), [#61](https://github.com/tinphan247/2026-AWAD-PA02/pull/61), [#62](https://github.com/tinphan247/2026-AWAD-PA02/pull/62), [#63](https://github.com/tinphan247/2026-AWAD-PA02/pull/63). Tín đã chuyển nhận xét cho Tùng. Cả bốn PR còn mở tại lần kiểm tra này.
- [ ] Kiểm lại thay đổi của Tùng khi có bản mới, nhất là số liệu fallback, thời điểm hết hàng đợi, giới hạn chi phí khi xử lý song song và cảnh báo job đầu tiên bị kẹt. Chuyển cho Tuệ SHA đã kiểm trước lần chạy C4 lấy bằng chứng.

<a id="faq"></a>
## Quy tắc cần đưa vào PA5.md

Đối chiếu ngày 12/12 với [bản FAQ của Product Owners](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md). Khi chốt bản nộp, kiểm tra lại các mục đã trích dẫn nếu FAQ thay đổi.

| Căn cứ | Hành vi cần kiểm |
|---|---|
| [FAQ-01](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-01), [02](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-02), [03](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-03) | SV chỉ xem bài mình trong lớp. TA chỉ thao tác lớp phụ trách. Tính bài cuối nhận trước hạn theo giờ server, kể cả khi chấm xong sau hạn. Hiện verdict tổng và từng test, ẩn input/output. |
| [FAQ-04](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-04), [11](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-11) | Bài AC tính `max(0, 10 − tổng khoản trừ còn hiệu lực)`, mỗi constraint một lần. Bài không AC mặc định 0, không soát ràng buộc. Điểm tay cho bài không AC là tùy chọn. |
| [FAQ-06](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-06), [08](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-08) | Đề cho biết ràng buộc và mức trừ. Trước Publish chỉ hiện kết quả test của bài. Sau Publish mỗi khoản trừ có ràng buộc, mức trừ, dòng bằng chứng và lý do. Luôn ẩn đề xuất bị bác, `unsure` và thông tin lấy mẫu. |
| [FAQ-09](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-09), [10](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-10), [12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-12) | TA xử lý violation, unsure và mẫu pass làm tròn lên. Giữ lịch sử thay đổi verdict. Publish một lần sau hạn khi đủ điều kiện, lặp lại giữ nguyên mốc. Mọi sửa điểm sau đó phải có lý do, lưu điểm cũ và cho SV thấy kết quả mới. |
| [FAQ-13](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-13), [14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-14) | Trong 7 ngày kể từ Publish, SV giải thích bằng ít nhất một câu cho từng khoản trừ của mình. Mỗi khoản một lần. TA ghi lý do khi chấp nhận hoặc bác. SV không được mở lại. TA vẫn có thể sửa điểm riêng. Không nhận khiếu nại điểm tay hay kết quả test. |

<a id="t1"></a>
## T1 · Chốt contract và trạng thái chấm trực tiếp

**Đường nộp đang có.** [routes.js](src/web/routes.js) nhận `POST /student/labs/:id/submit` với phiên SV và trường `sourceCode`. [Postgres store](src/web/postgres-store.js) tạo submission và job trong cùng giao dịch. Phản hồi `303` có `Location: /student/submissions/<id>`. Tuệ đọc ID từ Location trước khi tự theo redirect. Giữ riêng contract `/v1` của PA2. Một job duy nhất trên mỗi submission chưa bảo đảm hai POST chỉ tạo một submission.

### Contract đã duyệt ngày 12/12

Tín đã duyệt ba API và migration 008. Xem [contract triển khai](docs/contract/pa5-web.md) để biết body, mã lỗi và cách gửi bằng form.

| Thao tác | Đầu vào | Kết quả mong đợi |
|---|---|---|
| `GET /student/submissions/:id/status` | Phiên đúng chủ bài | `200` có `id, status, judgeVerdict, tests, counted, publishedAt`. Chỉ trả tên và verdict từng test, không gửi source, điểm hoặc dữ liệu soát trong payload này. |
| `POST /student/submissions/:id/appeals` | `constraintId, explanation` | `201` với `id, status=pending, createdAt` sau khi kiểm quyền, thời hạn và khoản trừ trên server. |
| `POST /ta/appeals/:id/decision` | `decision=accepted\|rejected` và `reason` | `200` với quyết định, thời gian và điểm trước/sau. Lấy TA từ phiên hiện tại. |
| Xem lịch sử | Trang bài SV và trang TA đúng lớp | Hiện phản hồi, thời gian và điểm hiện tại. Giữ danh tính người xử lý trong lịch sử dành cho người có quyền. |

- [ ] **Tín + Tuệ** chốt ví dụ `303 → GET status → judged`, quy ước `429` và cách đối soát theo ID nếu mất phản hồi. Không tự gửi lại POST khi chưa rõ server đã nhận chưa. Dùng một lab mới, ghi ID và thời điểm cho Tùng tìm trace.
- [ ] **Tín + Tùng** chốt ánh xạ `submissions.judge_verdict` do [worker ghi](src/queue/claim.js) vào hai web store. Phân biệt `judged` với `AC` và `error`. CE có thể không có dòng test. [Pipeline](src/judge/pipeline.js) và [test CE](test/judge/pipeline.test.js) hiện vẫn xử lý ràng buộc khi CE. Đối chiếu FAQ-04 với yêu cầu cũ trước khi sửa chung, giữ nguyên các kiểm thử hiện hành.
- [x] **Tín** dùng chung logic trên trang bài riêng và phần xem trước ở lab. Hỏi lại sau 2 giây, chỉ một request đang chờ mỗi lần. Cập nhật trạng thái và kết quả đúng ID, giữ nguyên code đang soạn. Hủy khi đổi bài hoặc rời trang, dừng khi `judged` hoặc `error`. Lỗi mạng thì giãn nhịp và báo đang thử lại. Khi đọc điểm sau Publish hoặc TA trả lời, làm mới phần kết quả độc lập với vòng theo dõi judge đã dừng.
- [ ] **Nghiệm thu** với đồng hồ giả và hai tab SV. Bao phủ `queued → judging → judged`, job xong nhanh, retry về `queued`, `error`, CE, mất mạng, hết phiên và phản hồi cũ về muộn. Không reload, không lẫn bài, không lộ verdict soát trong HTML hoặc JSON trước Publish. Kiểm thêm một bài trên bản web nối worker thật với Tuệ.

<a id="t2"></a>
## T2 · Khiếu nại, tính điểm và lịch sử

- [x] **Dữ liệu.** [Migration 008](db/migrations/008_appeals.sql) dành 004–007 cho nhánh Tùng. Mỗi cặp bài và constraint có tối đa một đơn. Quyết định và sửa điểm được lưu bằng các sự kiện riêng, có người xử lý, thời gian, lý do và hai mức điểm.
- [x] **Quyền và vòng đời.** Áp dụng cùng quy tắc trên [store bộ nhớ](src/web/store.js) và [Postgres](src/web/postgres-store.js). Kiểm chủ bài và lớp trước khi kiểm trạng thái Publish. Dùng đồng hồ server và `publishedAt` gốc. Hạn 7 ngày áp dụng cho lúc gửi. Chỉ cho TA của lớp quyết định từ `pending` sang `accepted` hoặc `rejected`.
- [x] **Tính điểm.** Dùng chung [scoring.js](src/domain/scoring.js) cho cả hai màn hình. Accept loại đúng khoản trừ đã được TA xác nhận và tính lại từ đầu. Reject giữ điểm. Ví dụ tổng trừ 12 gồm 8 và 4, điểm đang là 0. Gỡ khoản 4 thì điểm mới là 2. Cộng thẳng 4 vào điểm cũ sẽ sai. Giữ nguyên verdict gốc và lịch sử đã công bố.
- [x] **Nhất quán.** Ghi quyết định, hiệu lực khoản trừ và lịch sử trong một giao dịch. Hai TA xử lý cùng lúc chỉ có một quyết định thắng. Lỗi giữa chừng phải giữ nguyên điểm và trạng thái cũ. Đọc lại sau khi khởi động lại với Postgres.
- [x] **Sửa sau Publish.** Kiểm tra cả `POST /ta/verdicts/:id` hiện có. Tránh đổi điểm qua form cũ mà thiếu tác giả, mốc giờ, lý do hoặc điểm cũ. Nếu TA tự sửa sau khi bác đơn, giữ nguyên quyết định đã bác và ghi một sự kiện sửa điểm riêng theo [FAQ-12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-12).

### Ma trận kiểm thử cho cả hai store

Đã chốt mốc 7 ngày và mã lỗi cùng T1. Mọi ca từ chối phải giữ nguyên dữ liệu.

| Ca kiểm tra | Kết quả |
|---|---|
| SV2 gửi cho bài mình trước Publish, kể cả khi chưa có khoản trừ | `409 lab-not-published`. Không xác nhận có vi phạm hay không. |
| SV1 gửi cho bài SV2, TA ngoài lớp quyết định | `403 forbidden` kể cả khi khoản trừ đã được xử lý |
| Bài cũ, khoản không bị trừ, điểm tay, kết quả test | `422 not-appealable` |
| Bài cuối WA sau một bài AC, hoặc CE với danh sách test rỗng | Sau Publish hiện 0 điểm nếu không có chỉnh tay. Không hiện 10 điểm do danh sách khoản trừ rỗng. Không có khoản được khiếu nại. |
| Thiếu giải thích hoặc lý do của TA, chỉ có khoảng trắng | `422 explanation-required` hoặc `422 reason-required` |
| Ngay trước mốc 7 ngày và đúng mốc 7 ngày | Nhận trước mốc, từ đúng mốc trả `409 appeal-window-closed`. Publish lặp không gia hạn. |
| Gửi hai lần, kể cả sau Reject, hoặc quyết định lại | `409 appeal-exists` hoặc `409 appeal-already-decided`. Một quyết định, một lần tính lại. |
| Hai khoản khác nhau của cùng bài | Hai đơn độc lập. Thứ tự xử lý không làm thay đổi điểm cuối. |

<a id="t3"></a>
## T3 · UI và 6 bước bàn giao cho Tuệ

- [x] **SV** xem điểm, lý do và bằng chứng nhất quán tại `/student/labs/:id` và `/student/submissions/:id`. Hiện hạn, trạng thái và phản hồi từng khoản. Trước Publish có cách thử gửi bằng ID bài và constraint công khai mà không tiết lộ khoản trừ.
- [x] **TA** có danh sách theo lab, mở được bài và bằng chứng, thấy giải thích, nhập lý do, xem điểm dự kiến rồi quyết định. Khi mở lại trang vẫn thấy người xử lý, giờ, lý do và điểm trước/sau. Xử lý phản hồi trùng rõ ràng.
- [ ] **Tín bàn giao** URL, lab mẫu, thời hạn ngắn đủ nộp hai bài, cách thử hai lỗi bằng phiên SV, kết quả mong đợi và SHA cho Tuệ. Dùng form thử hoặc hướng dẫn gọi contract bằng phiên hiện tại, không để token xuất hiện trong video.

| Bước | Tuệ thực hiện trên bản public | Tín đối chiếu |
|---|---|---|
| 1 | TA tạo lab có test, luật cứng A trừ 3 và constraint semantic B trừ 4 | Cả hai ràng buộc và mức trừ hiện trên đề. |
| 2 | SV1 nộp bài AC đúng, SV2 nộp bài AC có hai vi phạm để TA xem xét. SV2 thử khiếu nại sớm. | Cả hai trang tự hiện kết quả test. Trước Publish chỉ thấy kết quả test, lỗi sớm khớp contract. |
| 3 | TA xử lý đủ queue, kiểm bằng chứng A và B, đợi qua hạn rồi Publish | Không phụ thuộc model tự quyết định điểm. Nếu đủ bằng chứng, TA xác nhận hai khoản trên bài SV2. |
| 4 | Hai SV đọc điểm trong hai phiên riêng | Với hai khoản đã xác nhận, SV1 được 10 và SV2 được 3. Mức trừ, dòng và lý do khớp. |
| 5 | SV2 gửi A, TA bác có lý do. SV2 đọc phản hồi. Gửi đơn riêng cho B, TA chấp nhận có lý do. | Bác A giữ 3, không gửi lại được. Gỡ B còn trừ 3 nên điểm lên 7. Cả hai quyết định còn trong lịch sử. |
| 6 | SV1 thử gửi cho bài SV2 | Đúng lỗi sai chủ bài kể cả khi đơn đã đóng. Không tạo bản ghi và không đổi điểm. |

Đây là dữ liệu thử đề xuất của nhóm. Nếu bài chỉ có một khoản trừ, dùng bài hợp lệ khác để thử Accept. Không yêu cầu người chấm tạo hai vi phạm. **Tuệ quay video** sau khi Tín xác nhận tag, một lần liên tục tối đa 10 phút.

<a id="t4"></a>
## T4 · Bản public, tài liệu và ZIP

### Chuẩn bị sớm và tích hợp ngày 14–15/12

- [x] Đã bỏ qua `ACCESS.md` trong [.gitignore](.gitignore). `git check-ignore -v ACCESS.md` khớp, `git ls-files -- ACCESS.md` và `git log --all -- ACCESS.md` đều rỗng.
- [ ] Cấu hình tài khoản chấm riêng trên Render sau khi tích hợp. Ghi vào `ACCESS.md` của bản ZIP, bao gồm Admin, TA, SV1, SV2, tài khoản quan sát chỉ đọc và hướng dẫn chạy tải.
- [ ] Kiểm lại [hạ tầng cũ](docs/deploy.md) và [URL PA4](PA4.md). Chuẩn bị `PA5.md` tại root với HTTPS, cách đọc SHA, từng bước deploy, nơi đặt cấu hình từng môi trường và rollback cả web lẫn worker. Ghi cách quay lại bản trước tương thích DB và chạy thử một bài sau rollback. Giữ bí mật ngoài tài liệu.
- [ ] Phối hợp #63 để dùng chung nguồn SHA. Đề xuất hiện SHA tại footer công khai, ghi rõ vị trí trong `PA5.md`. So sánh với SHA tag, nếu rút gọn phải khớp đúng tiền tố và xác minh được commit. Kiểm cả worker đang nhận job, tránh dựa vào heartbeat cũ.
- [ ] Nhận link logs, trace, dashboard, SLO và bằng chứng alert của Tùng. Thử quyền đọc với ID bài mới. Hỗ trợ Tuệ đối chiếu 80 bài, lỗi web và tác động điểm trong sự cố. Nhận lệnh chạy container, `load/RESULT.md` và đường dẫn post-mortem có thật. Đưa các link cùng FAQ vào `PA5.md`.
- [ ] Chuyển Tuệ bằng chứng tự chấm C1, C2, C6 và phần chưa hoàn thành. Ghi công cụ, model, Changed, Rejected và kiểm chứng thực tế cho deployment trong [AI-LOG.md](AI-LOG.md). Kiểm nhóm có lỗi AI bị test bắt, model production và chi phí đo từ một lab.

### Phát hành ngày 16/12 và duy trì đến 23/12

- [ ] **Trước 12:00** kiểm PR đã merge, CI đạt, repo public. Chốt link video ổn định với Tuệ trước tag nếu có thể. Gắn và push `pa5` trên commit chốt, deploy đúng SHA. So `git rev-parse 'pa5^{commit}'` với web và worker. Mở HTTPS từ phiên mới, thử từng vai trò, một bài chấm và trang quan sát. Gửi Tuệ xác nhận để quay.
- [ ] **Trước 16:00** nhận video từ Tuệ, kiểm quyền xem thử bằng cửa sổ riêng tư. Nếu link chỉ có sau khi quay, bổ sung vào `PA5.md` trong bản đóng gói và ghi rõ phần tài liệu khác tag. Giữ nguyên tag và mã chạy.
- [ ] **Trước 18:00** kiểm tên `23120372-23120398-23120399_<tổng>.zip` khớp tổng 6 dòng của `SELF_ASSESSMENT_REPORT.md`. Giải nén thử, kiểm `.git`, tag, `ACCESS.md`, `PA5.md`, báo cáo, AI-LOG, `load/`, ảnh và post-mortem. Loại file môi trường chứa bí mật, `marking.env`, key và mật khẩu cá nhân. Kiểm lại link và hướng dẫn từ bản giải nén.
- [ ] **Hạn 22:00 ngày 16/12** một thành viên nộp bằng tài khoản sinh viên và lưu xác nhận. **17–23/12 đến 22:00** Tín kiểm HTTPS và SHA, Tùng kiểm worker, Tuệ kiểm các link. Ghi thời điểm, thời gian phản hồi và lỗi nếu có. Người chấm thử hai ngày khác nhau, mỗi lần đợi tối đa 60 giây khi khởi động nguội.

## Kiểm chứng trước khi đóng từng PR

Lệnh đo hiện trạng đã chạy ngày 12/12 trên Node 24, không gọi model thật.

~~~sh
node --test test/web/flow.test.js test/web/human-gate.test.js test/web/postgres-store.test.js test/unit/guardrail-no-model-marks.test.js
~~~

Mỗi PR triển khai cần chạy thêm test hành vi mới nêu trong spec, `npm run lint`, `npm run format:check`, `npm run typecheck` và `npm test`. Gắn kết quả, số test bỏ qua và bằng chứng thử thực tế vào PR. Tuân thủ [AGENTS.md](AGENTS.md) trước khi thay đổi contract, schema hoặc cấu hình vận hành.

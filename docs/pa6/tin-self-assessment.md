# Self-assessment — PA#6 — Phần của Tín

Bản nháp ngày 25/12/2026 để ghép vào `SELF_ASSESSMENT_REPORT.pdf` của nhóm. Giữ tên và trọng số các dòng theo mẫu CQ2023/3. Tín phụ trách **18 điểm Build** và **16 điểm W1**. Điểm W1 dưới đây là đề xuất để nhóm duyệt. Điểm Build cập nhật sau diễn tập live trên SHA đã chốt.

## 1. Who did what

| Student ID        | Full name      | Share (%)           | What this member did (commits, files, log entries)                                                                                                                                                  |
| ----------------- | -------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Điền khi ghép PDF | Phan Trung Tín | Chờ nhóm thống nhất | Chuẩn bị và kiểm chứng F1, F2, F8, F9 trong [PR #76](https://github.com/tinphan247/2026-AWAD-PA02/pull/76). Chuẩn bị hồ sơ W1 trong [PR #77](https://github.com/tinphan247/2026-AWAD-PA02/pull/77). |

## 2. The final build — 60

| #   | Feature                          | Max    | Points        |
| --- | -------------------------------- | ------ | ------------- |
| F1  | Accounts, roles and classes      | 4      | Chờ live      |
| F2  | A lab with tests and constraints | 4      | Chờ live      |
| F8  | The review queue and Publish     | 6      | Chờ live      |
| F9  | Published marks and appeals      | 4      | Chờ live      |
|     | **Subtotal — phần Tín**          | **18** | **Chưa chốt** |

[CI của PR #76 tại `8dd8711`](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/51754384398) đạt cả bốn job. Bốn hàng dưới đây phân biệt kết quả đã có với thao tác cần chứng minh trực tiếp. Khi chốt điểm, đối chiếu vai trò, phản hồi server và dữ liệu còn sau reload theo quy tắc Full, Partial hoặc None của mẫu.

| #   | Bằng chứng đã có                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Còn phải trình diễn                                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | [`a52bf69` · Checklist](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/docs/pa6/tin-f1-roles.md). Test luồng web xác nhận TA lớp khác mở review bị `403`. Test đăng nhập dùng tài khoản cấu hình giả lập. [Test quyền lớp](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/flow.test.js#L137) · [Test đăng nhập](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/flow.test.js#L268).                                                                                                                                            | Mở riêng Admin, TA đúng lớp, TA lớp 2 và hai phiên SV trên SHA demo. Xác nhận TA lớp 2 đăng nhập được nhưng truy cập thẳng review của lớp khác nhận `403`; phiên đúng lớp mở được trước và sau reload.                                       |
| F2  | [`25aeba6` · Checklist](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/docs/pa6/tin-f2-lab.md). Test HTTP/Postgres cục bộ tạo lab bằng TA, tải lại ở TA và SV, đối chiếu nội dung hai cặp test, hạn nộp, lớp, `ban_list`/`semantic` và mức trừ 3/4 điểm. [Test tích hợp](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/postgres-store.test.js#L107).                                                                                                                                                                                             | Tạo lab mới trong slot. Tải lên đủ bốn cặp fixture demo, rồi reload trang TA và SV để đối chiếu đề, số test, hai constraint, mức trừ và cùng ID lab.                                                                                         |
| F8  | [`506d3d7` · Checklist](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/docs/pa6/tin-f8-review-publish.md). Test HTTP xác nhận mẫu `pass`, `403` sai quyền, `409` còn mục chờ duyệt và không đổi trạng thái sau từ chối. Khi xử lý hết hàng đợi, Publish trả `303` dù còn `pass` ngoài mẫu. [Test quyền Publish](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/human-gate.test.js#L193) · [Test hàng đợi](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/human-gate.test.js#L231).                                            | Trên lab vừa tạo, mở queue và tab tất cả verdict. Chờ hết hạn và chấm xong trước ca `409` vì còn mục chờ. Thử `403` từ phiên sai quyền, reload để xác nhận lab còn chưa công bố, duyệt đủ rồi Publish. Ghi rõ nếu lần live chưa có `unsure`. |
| F9  | [`727f892` · Checklist](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/docs/pa6/tin-f9-scores-appeals.md). Test HTTP/Postgres kiểm khiếu nại sớm `409`, xem hoặc khiếu nại chéo `403`, điểm và evidence của chủ bài, bác giữ 3/10 và chấp nhận khoản trừ khác lên 7/10. Nhật ký lưu người xử lý, thời gian, lý do và điểm trước/sau. [Walkthrough C2](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/postgres-store.test.js#L520) · [Test hạn và quyền](https://github.com/tinphan247/2026-AWAD-PA02/blob/8dd8711/test/web/appeals.test.js#L125). | Kiểm hai phiên SV trước và sau Publish trên bài mới. Gửi khiếu nại sớm và khiếu nại chéo để đọc mã trả về. Trình diễn quyết định TA, lý do và điểm sau reload. Dùng hai khoản trừ riêng nếu cần trình diễn cả bác và chấp nhận.              |

## 3. Our LLM workflow — 40

### W1. One real change, through the whole workflow — 16

**The change we present.** FAQ-04 trên worker production và web, [diff `2b271a3 → c574551`](https://github.com/tinphan247/2026-AWAD-PA02/compare/2b271a33b0db166781f1e7ee5e02c08d991cfb95...c5745510e275c2dda4812bfc09fe1ddf986e6cef). [Hồ sơ W1 tại `97f194c`](https://github.com/tinphan247/2026-AWAD-PA02/blob/97f194c/docs/pa6/tin-w1-faq04.md) và [CI của PR #77](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/51754953798).

| #    | What we show                                                                                                             | Max    | Points                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------ | ------ | --------------------------- |
| W1.1 | The brief we gave the assistant: goal, constraints (files it may touch, tests it must not edit), how we knew it was done | 4      | Chờ duyệt brief             |
| W1.2 | The commit before the handoff, so `git diff` isolates what the assistant changed                                         | 2      | 2 đề xuất                   |
| W1.3 | The check that ran after the assistant's change (tests, CI, script) and its result                                       | 4      | 4 đề xuất                   |
| W1.4 | What we changed or rejected in the assistant's code, and why                                                             | 4      | 4 đề xuất                   |
| W1.5 | The `AI-LOG.md` entry for this change (_Changed / Rejected_), matching the commits                                       | 2      | 2 đề xuất                   |
|      | **Subtotal — W1**                                                                                                        | **16** | **12 đề xuất, 4 chờ duyệt** |

- **W1.1.** Mở [brief, câu duyệt của Tín và tiêu chí nghiệm thu](https://github.com/tinphan247/2026-AWAD-PA02/blob/97f194c/docs/pa6/tin-w1-faq04.md#L5). Nguồn gốc xác định phạm vi production/web và yêu cầu giữ nguyên test CE cũ. Danh sách bảy file được đối chiếu từ diff. Chốt dòng này với nhóm sau khi xác nhận brief trình bày đủ phần giới hạn file và cách nghiệm thu.
- **W1.2.** [`2b271a3`](https://github.com/tinphan247/2026-AWAD-PA02/commit/2b271a33b0db166781f1e7ee5e02c08d991cfb95) là parent trực tiếp. Mở diff và chỉ `acceptedOnly` được bật ở worker cùng phần điểm trên web.
- **W1.3.** Chạy lại **3/3 đạt** trên đúng `c574551` và xác minh [CI lịch sử của PR #64 đạt 4/4](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/49481315912). [Lệnh và giới hạn của test](https://github.com/tinphan247/2026-AWAD-PA02/blob/97f194c/docs/pa6/tin-w1-faq04.md#L29).
- **W1.4.** Tín giữ luồng CE chẩn đoán và chọn bật cổng riêng cho worker production. [Review của Tùng](https://github.com/tinphan247/2026-AWAD-PA02/pull/64#pullrequestreview-6326004378) xác nhận hướng đó và nêu ca `error` với verdict `null`, ngoài các ca đã kiểm.
- **W1.5.** Mở [Changed / Rejected trong AI log](https://github.com/tinphan247/2026-AWAD-PA02/blob/97f194c/AI-LOG.md#L2027) cùng commit để chỉ ra thay đổi và quyết định tương ứng.

## 4. What does not work yet

- F1, F2, F8 và F9 còn chờ diễn tập trên deployment PA6. Khi chạy, ghi SHA demo, thời điểm, vai trò, ID lab/bài/đơn, mã HTTP và kết quả sau reload. Với F1, xác nhận phiên TA lớp 2 sớm trong buổi tập. Với F8 và F9, ghi rõ nhánh nào đã thực hiện trong slot.
- W1 cần tổng duyệt cách mở brief, diff, test và review trong phần workflow. W1.1 còn chờ nhóm duyệt mức bằng chứng về phạm vi file của brief. Ca `error` có verdict `null` được giữ như giới hạn của hồ sơ FAQ-04.
- Phần điểm nhóm, tỷ lệ đóng góp và các dòng do Tùng, Tuệ phụ trách sẽ ghép vào bản PDF sau khi cả nhóm đối chiếu bằng chứng.

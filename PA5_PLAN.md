# PA5 — Đặc tả công việc và phân công nhóm LeeTKOB

**Hạn nộp 22:00 thứ Tư 16/12/2026 (UTC+7).** Nhóm đặt mục tiêu nộp lúc 18:00. Duy trì URL công khai chạy đúng commit gắn tag `pa5` từ 17/12 đến 22:00 ngày 23/12/2026.

Đây là kế hoạch thực hiện, chưa phải báo cáo đã hoàn thành. Dùng rubric PA#5 *Final build, running and observed* (trang 1–7), brief LeeTKOB và [FAQ của Product Owners](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md) khi chốt hành vi. Các giờ công, mốc nội bộ, cách triển khai và SLO dưới đây là đề xuất của nhóm.

## 1. Ai làm gì?

Mỗi người dự kiến **20 giờ**, gồm 17 giờ cho các gói việc đã tính cả test và tài liệu, 1 giờ review chéo, 1 giờ chạy tích hợp cùng nhóm và 1 giờ hoàn thiện AI-LOG, bằng chứng, tự chấm. Điểm rubric tính cho cả nhóm. Không cộng điểm rubric theo đầu người.

| Người phụ trách | Sản phẩm bàn giao chính | Giờ dự kiến | Người review |
|---|---|---:|---|
| **Tín** | C2 luồng sinh viên và TA, C1 phát hành web, đóng gói ZIP | 4 + 5 + 4 + 4 + 3 = 20 | Tuệ |
| **Tùng** | C3 log, trace, dashboard, cảnh báo, C1 vận hành worker | 4 + 5 + 5 + 3 + 3 = 20 | Tín |
| **Tuệ** | C4 công cụ và kết quả tải, C5 báo cáo sự cố, video walkthrough C2 | 4 + 5 + 4 + 4 + 3 = 20 | Tùng |

**Bắt đầu ngày 12/12.** Tín chốt FAQ và bản nháp contract, Tùng đưa ví dụ một trace và số liệu một lab, Tuệ dựng kịch bản 80 tài khoản với dữ liệu giả. Ba người có thể làm đồng thời. Nếu một gói dự kiến vượt 2 giờ so với bảng, chuyển phần test hoặc tài liệu có thể tách cho người còn thời gian ở lần đồng bộ gần nhất.

### Theo dõi tiến độ

Đánh dấu khi người review đã kiểm tra điều kiện nghiệm thu ở mục 3–5. Gắn link PR hoặc bằng chứng ngay trên dòng tương ứng.

- [ ] T1 · Tín · FAQ, contract và trạng thái chấm tự cập nhật
- [ ] T2 · Tín · Xử lý khiếu nại, lịch sử và tính lại điểm
- [ ] T3 · Tín · Giao diện hai vai trò và sáu bước nghiệm thu
- [ ] T4 · Tín · Phiên bản web, triển khai và đóng gói ZIP
- [ ] G1 · Tùng · Log tra được theo ID, quyền chỉ đọc
- [ ] G2 · Tùng · Trace từ HTTP đến verdict đã lưu
- [ ] G3 · Tùng · Dashboard và chi phí lab
- [ ] G4 · Tùng · SLO, cảnh báo đã kích hoạt và vận hành worker
- [ ] U1 · Tuệ · Tài khoản, lab và container độc lập
- [ ] U2 · Tuệ · Script gửi bài, theo dõi, đối soát và báo cáo
- [ ] U3 · Tuệ · Kết quả chạy 80 bài, ảnh và commit cải thiện
- [ ] U4 · Tuệ · Post-mortem, tổng hợp tự chấm và video walkthrough

### Trách nhiệm theo rubric

| Tiêu chí | Điểm | Người chốt | Người hỗ trợ và đầu ra |
|---|---:|---|---|
| C1. Deployment | 10 | Tín | Tùng kiểm worker và rollback, Tuệ kiểm tài khoản trước khi quay |
| C2. Publish, khiếu nại, kết quả trực tiếp | 20 | Tín | Tuệ chuẩn bị kịch bản, quay đủ 6 bước và bàn giao link video |
| C3. Logs, metrics, traces | 20 | Tùng | Tín kết nối web, Tuệ kiểm quyền chỉ đọc và ảnh dashboard |
| C4. 80 bài đồng thời | 20 | Tuệ | Tùng đo tài nguyên và điều chỉnh worker theo số liệu, Tín xử lý lỗi web nếu có |
| C5. Báo cáo sự cố | 20 | Tuệ | Tùng cung cấp log và bằng chứng phát hiện, Tín đối chiếu commit và tác động lên điểm |
| C6. AI-LOG | 10 | Cả ba | Mỗi người viết phần mình trong PR tương ứng, Tuệ kiểm đủ mục trước khi đóng gói |

## 2. Việc cần thống nhất trước khi code

- [x] **Tín** đã [đối chiếu FAQ ngày 12/12](PA5_TIN_SPEC.md#faq). Theo [FAQ-13](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-13) và [FAQ-14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-14), sinh viên có 7 ngày từ Publish, mỗi khoản trừ được khiếu nại một lần. Sau khi bác, TA có thể sửa điểm riêng kèm lý do.
- [x] **Tín** đã thêm `ACCESS.md` vào `.gitignore` ở commit `45a351e` và kiểm tra lịch sử Git. Cấu hình tài khoản chấm riêng nằm trong [checklist phát hành](PA5_TIN_SPEC.md#t4).
- [ ] **Tín + Tuệ** thống nhất đường nộp bài trên bản public, cách nhận ID, đọc trạng thái và nhận biết bài trùng. Kiểm tra bằng một bài thực sự vào queue và được worker xử lý. Không giả định endpoint PA2 và luồng web có cùng hành vi.
- [ ] **Tín + Tùng** thống nhất cách nối HTTP với worker qua queue. Dùng ID của bài nộp để tra cứu, phân biệt với ID sinh viên. Thống nhất đơn vị thời gian, vị trí tạo trace và cách liên kết các lần thử lại.
- [ ] **Tùng + Tuệ** thống nhất cách đọc số bài có gọi model, chi phí, số bản ghi và thời điểm queue hết việc của riêng lần chạy. Dùng lab riêng mỗi lần, không cần quyền DB trong container của giảng viên.
- [ ] Cả nhóm duyệt contract trước khi triển khai. Ghi trường dữ liệu, quyền, trạng thái, lỗi và ví dụ trong `docs/contract/` sau khi thống nhất. API lỗi theo RFC 9457. Các thay đổi contract, schema, dependency, script hoặc CI tuân theo [AGENTS.md](AGENTS.md).

## 3. Tín — Web, khiếu nại và phát hành

Theo dõi từng đầu việc, các quyết định cần duyệt và bằng chứng nghiệm thu trong [spec T1–T4 của Tín](PA5_TIN_SPEC.md).

Phạm vi chính gồm `src/web/`, `src/domain/scoring.js`, `test/web/` và phần web của tài liệu phát hành. Nếu cần migration, thống nhất trước với Tùng để không trùng số.

| Mã | Giờ | Việc cần hoàn thành | Cách nghiệm thu |
|---|---:|---|---|
| T1 | 4 | Chốt FAQ, contract và luồng cập nhật trạng thái. Đề xuất polling có khoảng nghỉ, dừng khi có kết quả cuối hoặc rời trang. | Trang tự chuyển từ `queued` qua quá trình chấm đến kết quả, không reload. Lỗi xử lý được hiển thị rõ. Không lộ verdict trước Publish. Tuệ có cách lấy ID và đọc kết quả để viết script. |
| T2 | 5 | Tạo khiếu nại gắn với khoản trừ đã công bố. Lưu quyết định TA và lịch sử trong cả store bộ nhớ và Postgres. | Kiểm thử đúng chủ bài, đúng lớp, đã Publish, có khoản trừ. Quyết định lưu người xử lý, thời gian, lý do. Accept cập nhật điểm và lịch sử nhất quán, gửi lặp không hoàn điểm hai lần. |
| T3 | 4 | Làm màn hình sinh viên gửi và xem phản hồi, TA xem danh sách, chấp nhận hoặc từ chối kèm lý do. Tách thao tác sửa điểm của TA khỏi khiếu nại đã đóng. | Hai màn hình xem kết quả hiển thị cùng điểm. TA từ chối thì sinh viên đọc được lý do. Kiểm thử hợp đồng cho khiếu nại sớm và sai chủ bài. Chạy đủ 6 bước ở mục 7. |
| T4 | 4 | Hiển thị SHA bản build ở endpoint hoặc footer. Chuẩn bị tài khoản Admin, TA, SV1, SV2. Ghi URL HTTPS, cách deploy, nơi đặt cấu hình và rollback web. Phát hành và đóng gói ZIP. | Commit đang chạy khớp tag. Tài khoản hoạt động qua phiên đăng nhập mới. ZIP đúng tên, chứa `.git`, `ACCESS.md` và tài liệu có link video do Tuệ gửi. |

**Bàn giao** cho Tuệ URL và hướng dẫn đăng nhập để tập quay. Khi triển khai xong, Tín xác nhận SHA với Tuệ để bắt đầu quay chính thức. Tín gửi Tùng vị trí nhận request và tạo submission, tổng hợp `PA5.md` và kiểm tra link Tuệ gửi trước khi đóng gói.

## 4. Tùng — Theo dõi hệ thống và vận hành worker

Phạm vi chính gồm `src/server.js`, `src/queue/`, `src/judge/`, `worker/index.js` và cấu hình giám sát. Phối hợp Tín nếu cần sửa chung hàm tạo submission trong web store.

| Mã | Giờ | Việc cần hoàn thành | Cách nghiệm thu |
|---|---:|---|---|
| G1 | 4 | Log có cấu trúc gồm thời gian, mức độ, dịch vụ, ID. Liên kết log web và worker. Thiết lập quyền chỉ đọc. | Với ID một bài mới, người chấm tìm được toàn bộ log liên quan. Không ghi key, token, danh tính, source hay prompt vào log vận hành. |
| G2 | 5 | Nối trace từ request qua queue, worker, sandbox, hard rules, từng lần gọi model đến lúc lưu verdict. | Mở được một trace xuyên queue, có thời lượng từng bước. Mỗi lần gọi có tên model và token hoặc chi phí. Nhìn thấy lỗi, timeout, retry và nhánh bỏ qua khi có. |
| G3 | 5 | Dựng dashboard, bộ lọc theo thời gian và lab. Đối chiếu số liệu model với `model_calls` và các lần gọi thất bại. | Đủ chỉ số bên dưới. Tuệ đọc được số bài có dùng model, chi phí thật theo dữ liệu đo và ảnh đúng khoảng chạy. Kiểm bằng tài khoản chỉ đọc. |
| G4 | 3 | Chốt SLO và cảnh báo, lưu ít nhất một lần kích hoạt. Kiểm tra cấu hình, release và rollback worker. Hỗ trợ xử lý nút thắt đã đo. | Thời gian cảnh báo trùng log. Worker chấm được bài trên bản phát hành. Có hướng dẫn đối chiếu phiên bản và quay lui, không đưa bí mật vào repo. |

**Dashboard bắt buộc**

- [ ] Tốc độ request và tỷ lệ lỗi HTTP.
- [ ] Số job chờ và thời gian chờ của job cũ nhất.
- [ ] Thời gian judge và thời gian từ khi nhận bài đến khi có kết quả.
- [ ] Số lần gọi model, độ trễ, lỗi, timeout. Ghi nhận cả lần gọi không trả về kết quả thành công.
- [ ] Tỷ lệ `unsure`, số bài khác nhau đã đến model, chi phí từng lab so với trần.

**SLO đề xuất để nhóm duyệt.** Trong cửa sổ 15 phút, ít nhất 95% bài đã nhận có kết quả chấm trong 60 giây. Chỉ tính các bài đã có đủ 60 giây theo dõi, tính bài quá hạn hoặc lỗi là không đạt. Khi không có bài đủ điều kiện thì hiển thị thiếu dữ liệu. Cảnh báo khi tỷ lệ dưới 95%. Lưu thời điểm, giá trị đo và lịch sử thông báo. Nếu thử bằng diễn tập, ghi rõ bối cảnh.

**Bàn giao** cho Tín liên kết log, trace, dashboard, SLO, cảnh báo và hướng dẫn worker. Chuyển thông tin truy cập chỉ đọc cho người đóng gói qua kênh riêng. Gửi Tuệ bằng chứng có thời gian và số liệu chi phí một lab cho C4–C6.

## 5. Tuệ — Kiểm thử tải, sự cố và video walkthrough

Phạm vi chính gồm `load/`, `docs/postmortem/`, hồ sơ tự chấm và video C2. Công cụ phải chạy được từ bên ngoài hệ thống, không phụ thuộc máy của nhóm.

| Mã | Giờ | Việc cần hoàn thành | Cách nghiệm thu |
|---|---:|---|---|
| U1 | 4 | Chuẩn bị 80 tài khoản sinh viên riêng cùng lớp và cách tạo lab mới cho từng lần chạy. Dựng `load/Dockerfile` và dữ liệu C++ mẫu của nhóm. | Container chỉ nhận URL và thông tin truy cập cần thiết, không mount, không truy cập DB trực tiếp. Chạy lại được với lab mới, không dùng dữ liệu cũ. |
| U2 | 5 | Gửi song song 80 bài trong 10 giây, theo dõi từng ID, xử lý 429 không tạo trùng, in báo cáo kể cả khi gần hết 15 phút. | Test offline với phản hồi giả cho thành công, chậm, lỗi, trùng và từ chối. Ghi thời điểm phát yêu cầu đầu và cuối. Tách số request thử lại khỏi số bài thật. |
| U3 | 4 | Chạy thử nhỏ, sau đó chạy đủ trên deployment. Chụp dashboard khi tải đang diễn ra. Xác định nút thắt, phối hợp sửa, chạy lại và viết `load/RESULT.md`. | Có ngày giờ, URL, SHA, lệnh, output, ảnh, bằng chứng thành phần nghẽn đầu tiên, link commit cải thiện và kết quả sau sửa. Ghi rõ ảnh hưởng cost cap nếu có. |
| U4 | 4 | Viết báo cáo sự cố 7 mục, tổng hợp tự chấm của 3 người, tập và quay video theo mục 7. | Từng mốc sự cố có nguồn, có sửa và kiểm chứng, follow-up có người phụ trách. Video quay sau khi gắn tag trên URL công khai, liên tục tối đa 10 phút, đủ 6 bước. Tuệ kiểm quyền xem và gửi link cho Tín. |

**Chỉ số C4.** Báo riêng số được server tiếp nhận, số có kết quả judge cuối, số thất bại theo trạng thái, số mất, trùng, còn chờ, p50 và p95 từ gửi đến có kết quả, thời gian queue xử lý hết, số bài đến model và tổng chi phí. Đối soát theo 80 tài khoản và ID đã tạo, không suy ra “không trùng” chỉ từ 80 phản hồi HTTP. Bài bị từ chối chưa vào queue tính là mất nếu không nộp lại thành công. Trạng thái xử lý `error` không tính là chấm thành công.

**Mục tiêu C4.** 80 tài khoản, mỗi tài khoản một bài cùng lab, gửi trong 10 giây, 80/80 có kết quả trong 15 phút, 0 trùng, 0 lỗi 5xx. Sandbox và trần chi phí luôn bật. Giảng viên sẽ chạy lại từ container chỉ có mạng. Ghi chính xác lệnh build và chạy trong `PA5.md` với biến thay cho giá trị bí mật.

**Đề tài C5 đề xuất.** Hai lần CI tại `2c356ca` có kết quả khác nhau, [main đạt](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46899305659) và [tag pa4 thất bại](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46907924720). Đối chiếu log trước khi kết luận nguyên nhân. Không suy ra hết quota chỉ từ `model_error`. Nếu thiếu bằng chứng nguyên nhân hoặc bản sửa, chọn sự cố khác có đủ dữ liệu, kể cả diễn tập được ghi rõ ngay dòng đầu.

Trong `docs/postmortem/<YYYY-MM-DD>-<slug>.md` cần đủ

1. **Summary** tóm tắt trong 2–3 câu.
2. **Impact** nêu ai bị ảnh hưởng, số lượng, thời lượng và có sai điểm hay không.
3. **Timeline** từ dấu hiệu đầu đến lúc giải quyết, có múi giờ và link bằng chứng từng mốc.
4. **Detection** nêu cách phát hiện, độ trễ và cảnh báo C3 có phát hiện được hôm nay không.
5. **Root cause** giải thích cơ chế dựa trên bằng chứng.
6. **Fix** liên kết PR hoặc commit và lần kiểm chứng sau sửa.
7. **Follow-up** ghi chủ việc và trạng thái, ít nhất một việc đã hoàn tất có link và một việc cải thiện phát hiện qua metric, alert hoặc test.

## 6. Lịch tích hợp và bàn giao (UTC+7)

| Mốc nội bộ | Tín | Tùng | Tuệ |
|---|---|---|---|
| 12/12 cuối ngày | Đề xuất FAQ, contract và trạng thái | Đề xuất log, trace, số liệu lab | Dựng container và kịch bản giả |
| 13/12, 20:00 | Có luồng nộp, tự cập nhật và khiếu nại cơ bản | Tra được một bài xuyên web và worker | Chạy được script với số ít tài khoản |
| 14/12, 16:00 | Luồng 6 bước sẵn sàng thử | Dashboard và cảnh báo hoạt động | Chạy 80 bài lần đầu, lưu bằng chứng |
| 15/12, 20:00 | Sửa lỗi, gửi URL và hướng dẫn đăng nhập | Kiểm lại sau sửa, lưu alert và số liệu | Chạy lại 80 bài, chốt RESULT và sự cố, tập quay |
| 16/12 trước 12:00 | Chốt bản phát hành, gắn tag, deploy và xác nhận SHA với Tuệ | Kiểm worker, dashboard, quyền đọc | Kiểm lệnh từ môi trường sạch, gửi bản tự chấm |
| 16/12 trước 16:00 | Chuẩn bị ZIP và kiểm tài khoản | Kiểm tra độc lập URL và cảnh báo | Quay video trên bản đã gắn tag, kiểm quyền xem và gửi link cho Tín |
| 16/12 trước 18:00 | Đưa link vào `PA5.md`, kiểm ZIP và bàn giao cho người nộp | Kiểm lại phiên bản chạy | Xác nhận link video trong bản nộp mở được |

Nếu dashboard chưa sẵn sàng, lần chạy sớm chỉ dùng để chẩn đoán. Chạy lại đủ 80 bài khi có thể thu ảnh, trace và số liệu. Nếu phát hiện nghẽn, sửa thành phần có bằng chứng trước, không tắt sandbox hay bỏ qua model để đạt thời gian.

## 7. Kiểm thử nghiệm thu và phát hành

**Tuệ phụ trách toàn bộ video C2, từ tập thử đến quay trên URL thật và bàn giao link.**

1. [ ] TA tạo lab có test, một hard rule và một constraint semantic, mỗi constraint có mức trừ.
2. [ ] SV1 nộp bài đúng, SV2 nộp bài vi phạm. Cả hai thấy kết quả tự cập nhật. SV2 khiếu nại sớm bị từ chối đúng contract.
3. [ ] TA xử lý hết queue, đợi đủ điều kiện rồi Publish. Giữ nguyên human gate của PA4.
4. [ ] Hai sinh viên đối chiếu điểm và khoản trừ của mình.
5. [ ] SV2 khiếu nại khoản A, TA bác kèm lý do. SV2 đọc phản hồi và không thể gửi lại khoản A theo [FAQ-14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-14). Dùng khoản B riêng để kiểm tra Accept, điểm mới và lịch sử quyết định.
6. [ ] SV1 thử khiếu nại bài SV2, hệ thống từ chối đúng contract.

**Mỗi PR và C6**

- [ ] Dùng Node.js 24, chạy `npm run lint`, `npm run format:check`, `npm run typecheck` và `npm test`. Giữ các check CI bắt buộc. Không gọi model thật trong unit test, không chạy mã sinh viên ngoài sandbox.
- [ ] Mỗi người cập nhật [AI-LOG.md](AI-LOG.md) theo việc mình làm, ghi công cụ, model, Changed / Rejected và cách kiểm tra. Cả nhóm lưu ít nhất một đề xuất AI sai thực sự và log hoặc test bắt lỗi đó.
- [ ] Tùng ghi model thực chạy và chi phí đo được của một lab, kèm thời gian và nguồn metrics. Tuệ kiểm C6 có cả deployment, dashboard, alert, load script và post-mortem.
- [ ] Mỗi người tự chấm phần mình bằng link file, dòng log, PR, run hoặc dashboard. Tuệ tổng hợp một dòng cho mỗi tiêu chí, tổng điểm và phần chưa làm được trong `SELF_ASSESSMENT_REPORT.md` theo mẫu Classroom.

**Chốt bản nộp**

- [ ] Tín chuẩn bị `PA5.md` tại root với URL, cách xem SHA, deploy, cấu hình, rollback, FAQ, observability, SLO, alert, lệnh chạy tải, link kết quả và post-mortem. Tuệ gửi trước đường dẫn video ổn định nếu có thể.
- [ ] Tín kiểm tra mọi PR cần thiết đã merge, tag và push `pa5` trên commit đã chốt. Deploy đúng SHA và giữ repo public. Tùng kiểm tra web và worker cùng phiên bản.
- [ ] Tuệ quay sau khi Tín xác nhận bản public khớp tag, tối đa 10 phút liên tục. Không để lộ thông tin đăng nhập. Nếu còn thời gian, mở trace và dashboard để có bằng chứng dự phòng. Tuệ kiểm tra link bằng cửa sổ riêng tư và gửi Tín trước 16:00 ngày 16/12.
- [ ] Tín kiểm tra link trong `PA5.md`. Nếu chỉ có URL sau khi quay, bổ sung link vào tài liệu bản ZIP, ghi rõ khác biệt tài liệu và giữ nguyên tag cùng mã chạy.
- [ ] Tín kiểm tra `ACCESS.md` được Git bỏ qua và chưa từng commit. File này trong ZIP cần có tài khoản chấm riêng theo vai trò, hai sinh viên, quyền quan sát chỉ đọc và hướng dẫn xác thực chạy tải. Không đóng gói `.env`, `marking.env`, API key hay mật khẩu cá nhân.
- [ ] Tín kiểm tra ZIP có `.git`, đúng tag, đủ tài liệu và `ACCESS.md`. Tên `23120372-23120398-23120399_<tổng>.zip` phải khớp tổng tự chấm. Một thành viên nộp bằng tài khoản sinh viên và lưu xác nhận trước 22:00 ngày 16/12.
- [ ] Từ 17 đến 23/12, Tín theo dõi URL và phiên bản, Tùng theo dõi worker và cảnh báo, Tuệ theo dõi kết quả chạy tải và khả năng truy cập bằng chứng. Giữ bản đã nộp đến 22:00 ngày 23/12. Bản sửa triển khai sau hạn không được tính điểm.

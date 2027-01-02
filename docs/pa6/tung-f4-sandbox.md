# PA6 F4 · Chín yêu cầu Sandbox (Tùng)

Tùng phụ trách trình bày cấu hình runtime sandbox và bằng chứng CI cho đủ **9 yêu cầu tối thiểu** của đề bài. Không tự chạy tấn công lên deployment public nếu không được giám khảo yêu cầu; chỉ dùng test sandbox có sẵn trong repo.

## 1. Bảng đối chiếu 9 yêu cầu sandbox

| # | Yêu cầu | Cấu hình trong [run.js](../../src/sandbox/run.js) (`buildDockerArgs` / `resolveLimits`) | Test kiểm chứng trong [attacks.test.js](../../test/sandbox/attacks.test.js) |
| --- | --- | --- | --- |
| 1 | Không mạng | `--network=none` | `sandbox minimum 1: no network` (`01-network.cpp`) |
| 2 | Giới hạn CPU | `cpuSec` (1–5s, mặc định 1s) truyền vào container | `sandbox minimum 2: CPU time limit ends a busy loop as TLE` (`02-cpu.cpp`) |
| 3 | Giới hạn wall-clock | `wallSec = cpuSec * 3` + host kill toàn container khi quá `hostTimeoutMs` | `sandbox minimum 3: wall-clock limit...` & `worker kills the whole container` (`03-wall.cpp`) |
| 4 | Giới hạn bộ nhớ & swap | `--memory=${memoryMb}m`, `--memory-swap=${memoryMb}m` (64–512 MB, mặc định 256 MB) | `sandbox minimum 4: memory and swap limit stop a 1 GiB allocation` (`04-memory.cpp`) |
| 5 | Giới hạn tiến trình | `--pids-limit=${pids}` (mặc định `16`) | `sandbox minimum 5: process limit caps a fork storm` (`05-processes.cpp`) |
| 6 | Giới hạn output | `outputBytes` (`1 MiB`) cắt output tràn | `sandbox minimum 6: output limit cuts a 256 MB flood` (`06-output.cpp`) |
| 7 | Không chạy quyền root | `--user=1000:1000`, `--cap-drop=ALL`, `--security-opt=no-new-privileges` | `sandbox minimum 7: the submission does not run as root` (`07-root.cpp`) |
| 8 | Không mount host / Docker socket | Không gắn `-v`/`--mount`, `--read-only`, `--tmpfs=/tmp:...`, `--ulimit=core=0` | `sandbox minimum 8: no host mount and no Docker socket` (`08-host.cpp`) |
| 9 | Secret không lọt vào bài nộp | Không truyền env secret vào `docker run`; biên dịch nằm **bên trong** container | `sandbox minimum 9: worker secrets never reach the submission` & `#include cannot reach a secret` (`09-secrets.cpp`, `09-secrets-include.cpp`) |

## 2. Bằng chứng CI và lệnh kiểm tra

- **CI job `sandbox`** trong [.github/workflows/ci.yml](../../.github/workflows/ci.yml): build image từ `sandbox/` (`docker build -t leetkob-sandbox:test sandbox`) và chạy `npm run test:sandbox`.
- Trên máy có Docker, chạy đúng phạm vi test sandbox của repo:

```powershell
npm run test:sandbox
```

- Test unit không cần Docker cho args/parser:

```powershell
node --test test/sandbox/docker-args.test.js test/sandbox/parse.test.js
```

# T197：Qt 首窗 launcher 最小修复与测试记录

日期：2026-12-05（Asia/Shanghai）。工作树：`/data/EAC-Desktop/.worktrees/dsh-qt-app/t132-repair`。
基线与最终 HEAD 均为 `1991826503f066ed26ab514bb6464ac24e090f0b`；本次改动未 commit/push。

## 结论与修改

将真实 [launchQtHost](../src/host/launcher.ts#L154) 的 spawn 选项从 `windowsHide: true` 改为 `windowsHide: false`，并注明 Qt 是需要显示首窗的 GUI 进程。生产代码仅此一处选项及一行解释，没有新增公开接口。

新增 [首窗回归用例](../tests/host-first-window.test.ts#L11) 和 [预加载 mock](../tests/fixtures/qt-spawn-preload.mjs#L1)。测试通过 Node 子进程依次 `--import` 预加载 mock、tsx，再导入并调用真实 launcher。mock 仅替换系统边界 `node:child_process.spawn`，调用 `syncBuiltinESMExports()` 同步生产代码使用的 ESM named export；返回带 PassThrough stdio 的 ChildProcess，让真实路径解析、stderr 接线和 HostTransport 创建继续执行。测试断言实际传出的 `windowsHide:false`、三条 pipe、binary/argv/cwd/env 哨兵，并确认 launcher 返回。没有生产源码 regex、无用生产接口或真实 Qt 构建。

最低充分检查：红测按预期 exit 1，修复后同一用例 1/1 通过，最终相关 host 测试 12/12 通过，最终完整现有测试配置 typecheck 通过，`git diff --check` 通过。所有测试/类型检查均串行置于下述 systemd cgroup 硬限制内。

## 已读取的规则与架构依据

- 当前工作树及 `/`、`/data`、`/data/EAC-Desktop`、其 `.worktrees` 与 `dsh-qt-app` 祖先目录均未发现 AGENTS.md；当前 Qt 工作树未发现独立 ADR 或 GLOSSARY 文件。读取了包脚本、TypeScript 配置、现有 host 测试、launcher 与 transport。
- [S1 决策](../docs/PHASE-3-IMPLEMENTATION-PLAN.md#L79) 与 [宿主交接拓扑](../docs/handoff/I1b-I1c-handoff.md#L7)：Node 持有并 spawn Qt，Qt 经 stdio NDJSON 通信；保持此边界。
- [旧实施计划](../docs/PHASE-3-IMPLEMENTATION-PLAN.md#L277) 明写 `windowsHide:true`。本次根据 Windows R4 实测纠正该旧选项，不据旧计划推断窗口可见。
- 已读取 EAC 证据工作树的 [ADR 0002](../../../eac/t196-native-first-window/docs/adr/0002-shell-boundary-and-layering.md#L15)：桌面、编排、内核分层；[ADR 0004](../../../eac/t196-native-first-window/docs/adr/0004-eac-install-environment-isolation.md#L50)：隔离身份/环境不可随意漂移；[ADR 0011](../../../eac/t196-native-first-window/docs/adr/0011-client-full-update-boundary.md#L17)：实际 boot/UI 健康与安装形态分别验收。本轮只改明确授权的 Qt 插件源码，不改 EAC 内核/profile/隔离或安装逻辑。

## Windows 原因证据与本次验证边界

已实读 [R4 原始 summary](../../../eac/t196-native-first-window/reports/t196-native-ci/r4-safe/summary.json#L1)：`sourceCommit=1991826503f066ed26ab514bb6464ac24e090f0b`，`eacCommit=185323ea83d086c146f93d2fdc2a281ad77cfd07`，Qt `6.7.3`，Node `22.19.0`，exe SHA-256 `84ebdb094fc84b1bdb3992b9ca6d053093ca18e040fe3ade51bed6f6a502f4e6`。

| Windows A/B arm | firstQtMainMs | mainWindowLastState | samplesTaken |
| --- | ---: | --- | ---: |
| `windowsHide:true` | 4953 | hidden | 7 |
| `windowsHide:false` | 1368 | visible | 11 |

该记录 `acceptance=passed`、`probeExitCode=0`；两臂自身 exitCode 均为 1，且 `killedAfterObservation=true`，是观察完成后受控结束，不能解读为自然正常退出。R4 属同 exe/同环境的 Windows source-rebuild A/B 原生窗口证据。

本轮执行平台是 Linux、Node `v26.13.1`。本轮回归证明真实 `launchQtHost` 把 `windowsHide:false` 交给系统 spawn 边界；mock 在该边界截断，因此**尚未在 Windows 原生环境直接通过修改后的真实 launcher 启动 Qt，也尚未验证安装包经此 launcher 的首窗、完整 boot 或更新流程**。不把 Linux mock 通过与 R4 单独 exe A/B 拼接成端到端验收。不推断 exe 的 Win32/console subsystem；未修改 CMake/native 或安装包。

## 资源硬限制与原始日志

系统初始只读资源探针：MemTotal `4013928 kB`，MemAvailable `895092 kB`；systemd-run 可用。预探针实际验证 cgroup 数值后才开始测试。每一次工作负载还在所属 cgroup 内重新读取并断言四项内核值，并通过 `systemctl show` 验证 90 秒上限，验证成功才 exec 测试/类型检查命令。

| 请求限制 | 每次日志中的实际控制值 |
| --- | --- |
| `CPUQuota=50%` | `cpu.max=50000 100000` |
| `MemoryMax=384M` | `memory.max=402653184` |
| `MemorySwapMax=0` | `memory.swap.max=0` |
| `TasksMax=64` | `pids.max=64` |
| `RuntimeMaxSec=90` | `RuntimeMaxUSec=1min 30s` |

[保留的资源 runner](t197-first-window-logs/resource-runner.py#L1) 是本轮 `/tmp/t197-resource-runner.py` 的原样副本（硬编码当前 worktree）。日志首行保留完整 systemd-run argv；runner 保存合并 stdout/stderr、systemd 原始结束状态、峰值和 `[exit code: N]`。任意限制不符就断言失败，不会继续执行负载；测试子进程继承 cgroup。无需权限提升或放宽限制，未安装依赖，未执行大构建。

完整调用前缀如下，`<label>` 为独立单元名，`<command...>` 是下表负载；实际执行前缀/argv 见各原始日志第 1 行。

```text
systemd-run --unit=t197-<label> --wait --pipe --collect \
  -p CPUQuota=50% -p MemoryMax=384M -p MemorySwapMax=0 \
  -p TasksMax=64 -p RuntimeMaxSec=90 \
  -p WorkingDirectory=/data/EAC-Desktop/.worktrees/dsh-qt-app/t132-repair \
  /usr/bin/python3 /tmp/t197-resource-runner.py --inside <command...>
```

| 阶段与原始日志 | 负载命令 | 结果 | 峰值内存 / 服务耗时 |
| --- | --- | --- | --- |
| [baseline](t197-first-window-logs/baseline.log#L1) | `git rev-parse HEAD; git status --short; node --version; readlink node_modules; sha256sum ...`（日志有完整参数） | exit 0，基线 hash/链接/测试 hash 已记录 | 7.4M / 110ms |
| [red](t197-first-window-logs/red.log#L1) | `node --import tsx --test --test-concurrency=1 --test-timeout=20000 tests/host-first-window.test.ts` | 1 test，0 pass，1 fail，exit 1；第 35–36 行唯一差异 actual true / expected false | 93.8M / 767ms |
| [green](t197-first-window-logs/green.log#L1) | 与 red 相同 | 1/1 pass，exit 0 | 102.2M / 810ms |
| [host-tests](t197-first-window-logs/host-tests.log#L1) | `node --import tsx --test --test-concurrency=1 --test-timeout=20000 tests/host-first-window.test.ts tests/host-launcher.test.ts tests/host-request-timeout.test.ts` | 12/12 pass，exit 0 | 88.3M / 2.048s |
| [typecheck](t197-first-window-logs/typecheck.log#L1) | `node --max-old-space-size=256 node_modules/typescript/bin/tsc -p tsconfig.test.json` | exit 0，无输出/无 emit | 238.7M / 9.063s |
| [host-tests-final](t197-first-window-logs/host-tests-final.log#L1) | 与 host-tests 相同，使用最终 cwd 明确值版本 | 12/12 pass，0 skip/cancel，exit 0 | 78M / 1.518s |
| [typecheck-final](t197-first-window-logs/typecheck-final.log#L1) | 与 typecheck 相同 | exit 0，无输出/无 emit | 229.1M / 8.478s |
| [final-evidence](t197-first-window-logs/final-evidence.log#L1) | `git diff --check; git diff -- src/host/launcher.ts; git rev-parse HEAD; readlink node_modules; sha256sum ...`（日志有完整参数） | exit 0，最小生产 diff 与最终哈希已记录 | 7.2M / 103ms |

Typecheck 直接运行现有已安装 TypeScript 的 CLI，等价包脚本 `tsc -p tsconfig.test.json`，额外限制 V8 old space 为 256 MiB；覆盖 src 与 tests。没有运行 TypeScript 生成构建或 Qt build。fixture 的 MJS 由实际 Node 预加载运行验证。

## SHA-256

完整文件和日志 hash 清单见 [final-evidence 原始日志](t197-first-window-logs/final-evidence.log#L26)。关键内容：

```text
HEAD before/after: 1991826503f066ed26ab514bb6464ac24e090f0b
launcher before: 3891fe1f094821f3357578c207b8f1c69448e2776fb49509e837aa527198db19
launcher after:  ddd83d306f9330f5cf67590fc32810e81908f6140bc870fc15cd44c5eb19dffb
final test:      81fcfa6b992d2959c867327014f7219a878e096eb0856f6f4174c4143a84a2c3
preload fixture: 9e7ca239684172ce7f4381aa7ae40d1d832cd0ec03522919d897afe679a3ff83
R4 summary:      e454a85c4f5640246d0c5ce65a4c0f4d9d5fac501863d56e08cc2349c13e4710
```

## 流程偏差与保留状态

1. 初次只读 systemd 基线没有显式 WorkingDirectory，Git 两次输出 `fatal: not a git repository (or any of the parent directories): .git`。此探针末尾 systemctl 成功使 shell 最终 exit 0，不能视为 Git 基线成功。已查明 systemd 默认 cwd 与调用方不同，随后所有工作负载显式固定 cwd，shell 基线/证据命令使用 `-ec`，真实 Git 基线见 baseline 原始日志。该最初探针和资源预探针仅保留本报告中的摘录，未伪造为原始落盘日志；全部正式测试/类型检查原始日志均已保存。
2. 红绿后只调整测试 `cwd: process.cwd()` 为插入已解析的绝对 root 字面量，避免 Windows cwd 大小写规范化导致非首窗失败；首窗断言、预加载 mock 与生产代码未变化。初版测试 hash 为 `e95e8696295d1e3916ae3f313ba0b326f6deb5a51851199aa8fce7b3d61e3c73`，故最终测试 hash 不同；已额外完成最终 host 测试与 typecheck，前序红绿日志原样保留。
3. 本轮未请求用户扩大权限。早期工具调用显式携带现有 `danger-full-access` 模式字段，但未被拒绝、未发生升级或授权提示；systemd 限制从未取消。执行中未遇到硬限制权限不足或 OOM/超时。

原有 `node_modules` symlink 仍指向 `/data/qt-phase3/app/wt/t121-inventory-fix/node_modules`，其原本即为 untracked，未替换或安装依赖。未修改 CMake、native、package/lockfile 或 EAC 工作树，未 commit/push。最终交付为 launcher、两份测试文件、本报告及原始日志/资源验证 runner。

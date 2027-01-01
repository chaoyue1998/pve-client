# 双端黑盒验收

## Android 正式包覆盖升级

在已配置正式密钥的 Mac 上运行 `npm run build:apk`，安装包为 `dist/android/PVEClient.apk`。本地从 macOS 钥匙串读取密码，GitHub Actions 使用仓库 Secrets。两边都要通过正式证书指纹校验。不要分发 Gradle 的中间产物或开发调试包。发布新版本时同步递增 `app.json` 的 `android.versionCode`。

用专用空白模拟器，系统语言设为英语。将 `OLD_APK` 指向本地正式包，`NEW_APK` 指向 GitHub 上的更新版本。两个版本都应使用固定签名。将 Android SDK 的 build-tools 目录加入 PATH 后运行：

```sh
bash tests/e2e/check-apk-signature.sh "$OLD_APK"
bash tests/e2e/check-apk-signature.sh "$NEW_APK"
adb -s "$DEVICE" install "$OLD_APK"
```

在应用设置中选择简体中文，重启应用确认登录页显示「登录」。运行 `adb -s "$DEVICE" install -r "$NEW_APK"`，不卸载、不清数据。确认系统应用信息中的版本已更新，重新启动后登录页仍显示「登录」，设置中的语言仍为简体中文。交换新旧版本的构建来源时也应通过。

## 测试环境

请在空白专用模拟器上安装应用。开发构建应先连接 Metro，并关闭开发菜单和引导浮层。测试只操作应用界面及本地替身服务。每次运行前使用没有旧证书或登录信息的模拟器，流程不会清空系统钥匙串。

建议使用 Release 包，先确认登录页的服务器和用户名为空。Android 首次打开系统键盘时可能询问通讯录权限，测试无需读取联系人，请拒绝后再开始。Android 15 及以上请用全屏手势或三键导航分别检查软键盘打开时仍可滚动到密码框和登录按钮。

需要 Node.js、OpenSSL、Maestro 和项目开发依赖。用以下命令启动替身服务，保持终端打开。

```sh
node tests/e2e/pve.mjs
```

服务只监听电脑的 127.0.0.1，每次重启生成新的 HTTPS 证书与 SSH 主机密钥。SSH 接受测试账号，回显约定的控制键，绝不执行命令。iOS 模拟器可直连。Android 模拟器需通过 adb 将两个测试端口转发至宿主机。

```sh
adb -s "$DEVICE" reverse tcp:18443 tcp:18443
adb -s "$DEVICE" reverse tcp:12222 tcp:12222
```

将 DEVICE 设置为专用模拟器的标识。每组都在新的服务和干净模拟器上运行。每次重启替身服务时，核对应用中的 HTTPS 证书和 SSH 主机指纹与终端显示的 SHA-256 一致。

## GitHub 点赞提醒

在独立的中文模拟器上启动 `node tests/e2e/pve.mjs connections`，使用没有待更新提示的版本。首次登录、退出未连接的 SSH 表单、断开会话后仍停留在详情页或节点页都不应弹窗。成功使用会话后回到实例列表才提示。点击「稍后再说」，再次使用会话不应立即提示。

```sh
maestro --device "$DEVICE" test tests/e2e/github-star.yaml
```

保留应用数据覆盖升级，使用独立测试时钟按下表推进时间。每次都要重新连接成功并返回列表。若会话开始于冷却期内，即使退出时已过期，也不应触发。

| 距上次操作 | 预期 |
| --- | --- |
| 第一次稍后再说后 6 天 | 不提醒 |
| 第一次稍后再说后 7 天 | 第二次提醒，选「稍后再说」 |
| 第二次稍后再说后 29 天 | 不提醒 |
| 第二次稍后再说后 30 天 | 第三次提醒，选「稍后再说」 |
| 第三次稍后再说后 1 年 | 不提醒，设置页仍可点「GitHub 仓库」 |

另用干净模拟器分别从弹窗点「去点赞」、从设置点「GitHub 仓库」，核对打开 [PVE Client 仓库](https://github.com/chaoyue1998/pve-client)。重启、升级和推进一年后再完成会话，都不应自动提醒。

有可用更新时，在全新安装的英文环境中直接运行以下流程。将 VERSION 设为最新发布的版本号（不含 v），跳过更新后下次启动不应出现 GitHub 提醒。

```sh
maestro --device "$DEVICE" test -e VERSION="$VERSION" tests/e2e/update-available.yaml
```

## 手动热更新

在中文 iOS 和 Android 设备上分别全新安装支持热更新的 Release 包。GitHub 上应无更新的安装包，测试渠道应有一个兼容的热更新。将 `UPDATED_TEXT` 设为仅在更新后登录页出现的一段完整文案，保留「登录」和「设置」入口。

```sh
maestro --device "$DEVICE" test -e UPDATED_TEXT="$UPDATED_TEXT" tests/e2e/update-ota.yaml
```

流程从设置手动检查更新，先选「稍后」留在设置页，再次检查并选「立即重启」。重启后应看到新文案，再检查应提示「已是最新版本」。

另用干净设备手测。启动时让测试渠道返回无更新，打开设置后再提供热更新。快速连点「检查更新」应只下载一次并弹出一次提示。下载中断后不应提示「更新已完成」，恢复网络后可重试。若同时有新版安装包和热更新，核对「更新已完成」弹窗里的版本按钮能打开 GitHub 安装包页面。

## 手机

点击实例行只进入详情，应能看到实例状态、CPU、内存、运行时间和 IP 地址。检查 alpha-details 截图，Alpha 的 CPU 使用率应为 25%，已用内存为 1 GiB，总内存为 2 GiB，运行时间约为 1 天 2 小时，地址为 192.0.2.101。检查 bravo-details 截图，普通账号在已停止的 Bravo 详情页只有“直连”入口，点按前不应弹出启动确认。

第一组验证取消信任不会发出登录请求、从详情打开虚拟机控制台、容器启动后打开直连表单并自动填入 IP、断开回到对应详情、正常关机、获取虚拟机 IP 与 SSH 登录。

核对 console-initial 和 terminal 截图，控制台和 SSH 连接成功后，顶部应显示“断开”，不再显示“已连接”。有“全屏”入口时，“断开”应与其相邻。点“断开”应返回实例详情。未连接的 SSH 表单只用左侧“返回详情”箭头退出。

```sh
maestro --device "$DEVICE" test tests/e2e/mobile.yaml
node tests/e2e/check.mjs
```

第二组从详情验证强制停止、启动、重启及各自的取消路径。整个过程应无控制台帧或 SSH 会话。

```sh
maestro --device "$DEVICE" test tests/e2e/power.yaml
node tests/e2e/check.mjs power
```

第三组使用 iPhone 的系统软键盘，打开密码建议栏，关闭模拟器的硬件键盘连接。输入用户名后按 Return 应聚焦密码框，直接输入密码后能点击登录。整个流程不滚动、不手动聚焦密码框、不预先收起键盘。核对 keyboard-username 与 keyboard-password 截图中正在输入的内容和焦点边框完整可见，密码截图中的登录按钮也要位于键盘上方。

```sh
maestro --device "$DEVICE" test tests/e2e/keyboard.yaml
node tests/e2e/check.mjs keyboard
```

第四组验证 PVE 的“保持登录”。全程使用同一个替身服务。默认不勾选，普通登录后重启应回到登录页。勾选并登录后重启应直接看到 Alpha 和 Bravo。主动退出时和再次重启后，都应保留地址和用户名、取消勾选，直接点“登录”应提示补填密码。替身应只收到三次登录请求，分别对应两次手动登录和一次自动登录。

```sh
maestro --device "$DEVICE" test tests/e2e/keep-login.yaml
node tests/e2e/check.mjs keep-login
```

另用干净设备复测异常情况。勾选“保持登录”后快速连点登录，核对只有一次证书确认和一次登录请求。登录成功后关闭应用并停止替身服务，再打开应用应能看到“重新登录”和“切换账号”。重启替身服务会更换证书，点“重新登录”应提示证书已更改，回到密码为空的登录页。再次打开应用也应停留在登录页，新服务不应收到任何登录请求。

## noVNC 后台保活和断线恢复

在干净的中文设备上使用全新的替身服务。Android 只需转发 18443。先启动替身，再在另一终端运行后两条命令。

```sh
node tests/e2e/pve.mjs vnc-reconnect
maestro --device "$DEVICE" test tests/e2e/vnc-reconnect.yaml
node tests/e2e/check.mjs vnc-reconnect
```

Alpha 控制台第一次切到后台 8 秒应保持原连接。第二次切到后台时，Maestro 通知替身立即中断原连接，等待 8 秒再返回前台。此时应自动申请新票据并重连一次。两次回到前台后各点一次 Tab，核对 vnc-retained 和 vnc-reconnected 截图的中间色带均已变绿。点“断开”后再次切到后台 8 秒，返回时仍应显示实例详情，服务端不应收到新的连接请求。

手测时，第二次切到后台后在电脑上运行 `curl -fsS -X POST http://127.0.0.1:18444/drop/1`，等命令返回再回到前台。

## 触控板、SSH 跳板和节点 Shell

使用中文系统的干净手机。停止原替身服务，改用以下命令。Android 除上述两个端口外，还需转发跳板机端口。

```sh
node tests/e2e/pve.mjs connections
```

在另一终端运行，iOS 模拟器跳过两条 adb 命令。

```sh
adb -s "$DEVICE" reverse tcp:12223 tcp:12223
maestro --device "$DEVICE" test tests/e2e/connections.yaml
node tests/e2e/check-connections.mjs
adb -s "$DEVICE" reverse --remove tcp:12223
```

在窄屏 Android 手机和 iPhone 上分别运行。打开控制台时应默认使用触控板，工具栏显示“右键”，不再单独显示“滑动移光标…”提示行。核对 trackpad 截图的光标位于右半屏，左侧色带已变白。点“全屏”后两栏隐藏，核对 trackpad-fullscreen 截图中光标已向左移动。检查脚本会核对远端先收到向左移动，再在新位置收到左键按下和释放。点“显示工具栏”再点“退出全屏”，应保持连接。切回直接触摸后，“右键”消失，第一次点击必须落在左半屏。

另起一次独立会话，确认控制台恢复触控板模式。检查双击产生两次按下和释放、双指轻点触发右键、双指上下滑动触发滚轮、长按拖拽后在新位置释放。观察服务端输出的按钮值，左键为 1，右键为 4，滚轮为 8 或 16，释放为 0。

跳板替身仅将测试地址 192.0.2.101:22 转到本机 SSH 替身。核对 jump-terminal 与 node-shell 截图分别显示 Ghostty SSH ready 和 Node shell ready，且都有 Ctrl+C OK。离线节点不显示 Shell 入口。检查脚本还会验证跳板和节点终端已断开。

Android 和 iOS 均需启用软键盘。点按 SSH、节点 Shell 或 LXC 终端时，键盘上方应只显示 Ghostty 原生快捷栏。点按 ⌃（Control）再输入 c 或 d，分别发送 Ctrl+C 或 Ctrl+D。

在安卓平板上使用豆包输入法的停靠键盘，打开中文界面的测试终端，等提示符出现并唤起键盘。LXC 和节点 Shell 分别运行 `maestro --device "$DEVICE" test tests/e2e/terminal-rotation.yaml`，SSH 运行 `maestro --device "$DEVICE" test -e SESSION=ssh tests/e2e/terminal-rotation.yaml`。对照三轮横竖屏截图，快捷栏底边应紧贴键盘顶边，终端正文应填满快捷栏上方的可用区域，提示符不应变成问号。再收起键盘并重新打开，核对快捷栏随键盘消失和恢复。

Android 和 iOS 的节点 Shell 流程都会在连接后回到主屏幕 8 秒，再返回原终端。核对返回后仍显示“已连接”，Ctrl+C 有回显，服务端记录只有一次 Shell 登录。真机复测时不要挂载调试器，模拟器可能在进程挂起后仍保留连接。

## 通过节点 Shell 进入 LXC 容器

在中文系统的干净手机上使用专用替身，Android 只需转发 18443 端口。停止原服务后运行下列命令，保留该终端。

```sh
node tests/e2e/pve.mjs lxc
```

另开终端执行以下两步。测试账号 `root@pam` 和密码 `demo` 仅用于本机替身，替身不会执行真实命令。

```sh
maestro --device "$DEVICE" test tests/e2e/lxc.yaml
node tests/e2e/check.mjs lxc
```

Alpha 不应显示“一键登录”。Bravo 只显示“一键登录”和“直连”，取消启动后仍应停止。确认启动后应直接进入容器，无需再输密码。Android 和 iOS 都会在回到主屏幕 8 秒前后各发送一次 Ctrl+C。核对 lxc-terminal 截图中有 `Ctrl+C OK` 和 `root@bravo:~#`。按 Ctrl+D 后，lxc-exit 截图应提示“容器终端已断开。”，不能退回节点提示符。点“断开连接”应回到运行中的 Bravo 详情。点“直连”应直接显示 SSH 登录表单和 192.0.2.102，不显示跳板选项。检查脚本核对仅登录和启动各一次、节点 Shell 只建立一次连接、容器收到控制键，最后关闭节点连接。

另用 iPhone 17 在测试容器中验证横屏。选用带中文或箭头提示符的 Zsh，先用系统键盘，再用微信输入法的横屏分离键盘。竖屏唤起键盘后转横屏，保持横屏收起、再打开键盘，最后转回竖屏。每一步都应保持连接，提示符与竖屏一致，无多余输入。横屏键盘上方剩余约 100 点高度时，用 `stty size` 确认第一项至少为 3，返回按钮和连接状态仍可见。

再用干净模拟器和新的替身服务运行断线场景。启动服务后，在另一终端执行后两步。

```sh
node tests/e2e/pve.mjs lxc-reconnect
maestro --device "$DEVICE" test tests/e2e/lxc.yaml
node tests/e2e/check.mjs lxc-reconnect
```

替身在首次收到 Ctrl+C 后延迟 3 秒强制中断 WebSocket。回到前台后应自动恢复，第二次 Ctrl+C 仍有回显。检查脚本要求使用新票据重新打开节点 Shell，且只允许挂回同一条私有 dtach 套接字，不能再次执行 `pct enter`。Ctrl+D 退出后不得重连。

## PVE 节点

仅在独立模拟器上配合本目录的全新替身服务运行 hosts.yaml。请勿将测试地址、端口转发或账号替换为真实 PVE。流程在进入节点页面前核对界面中的 127.0.0.1:18443，再检查 lab 和 spare 两个节点。

```sh
maestro --device "$DEVICE" test tests/e2e/hosts.yaml
node tests/e2e/check.mjs hosts
```

点击顶部“节点”后，每个在线节点应直接显示详情、节点 Shell 和电源操作按钮。核对 lab 的 8 核 CPU 和 32 GiB 内存，CPU 使用率 37.5%，内存已用 8 GiB，运行时间 3 天 4 小时。spare 显示离线和暂不可操作。

点击“重启”或“关机”后只弹出一次确认框，标题包含节点名 lab，无需输入。列表显示 Alpha (101) 和 Offline (104) · 未知，不显示“运行中”或已停止的 Bravo。取消后详情和操作仍可见。提交重启后节点 Shell 和电源按钮应隐藏，点击“刷新节点”后 lab 恢复显示详情和操作，再验证关机。提交关机后操作应再次隐藏，刷新后两个节点均显示离线，且没有操作按钮。

替身收到重启请求后立即模拟恢复在线，运行时间变为 5 秒，收到关机请求后将 lab 置为离线。两次成功响应均返回空数据，界面提示请求已提交。服务不调用系统电源命令。审计记录应只有一次登录、一次 lab 重启和一次 lab 关机，误发、重复或被拒绝的节点请求都会导致核验失败。

## 平板

平板组检查横竖屏切换、双栏和全屏布局。旋转后应继续沿用同一次控制台会话。断开后从侧栏切换到 Bravo，详情不应残留 Alpha 的 IP 地址。

```sh
maestro --device "$DEVICE" test tests/e2e/tablet.yaml
node tests/e2e/check.mjs tablet
```

另用干净平板和新的替身服务，启用系统软键盘，手动检查 Alpha 的 noVNC 控制台。

1. 双栏时没有胶囊。进入全屏后顶部工具栏和底部快捷栏应立即隐藏，右边缘中间只有一枚胶囊，从上到下依次是“原始大小”、“显示工具栏”和“键盘”。切换原始大小和适应屏幕，核对画面缩放和按钮名称同步变化。
2. 点“显示工具栏”应同时展开两栏，点“隐藏工具栏”应立即收起。再次展开后静置 3 秒，两栏应自动收起，胶囊淡到 35% 不透明度。轻点“显示工具栏”一次应恢复亮度并展开两栏，再点“隐藏工具栏”收起。
3. 分别从三个按钮开始拖动，在左右半屏不同高度松手，胶囊应吸附到最近的侧边。拖动不应触发按钮、移动远端指针或令第一条色带变白。核对替身没有收到指针或按键事件。将胶囊留在左侧偏上位置，退出全屏后胶囊应消失，再次进入应恢复原位置。
4. 点“键盘”唤起软键盘，静置超过 3 秒，快捷栏应仍可见且能发送 Tab。收起键盘后再次展开两栏，确认闲置后恢复自动隐藏。断开连接应返回实例详情，胶囊消失。

## 画面验收

手机第一组和平板组都需要核对控制台截图。把 SHOTS 设置为该次 Maestro 输出中包含两张截图的 takeScreenshot 目录，使用原始 PNG。初始帧应显示红、黄、蓝三条色带。点击后第一条变白，按 Tab 后第二条变绿。

```sh
node tests/e2e/check-screen.mjs "$SHOTS/console-initial.png" "$SHOTS/console.png"
```

同时核实终端出现 Ghostty SSH ready，按 Ctrl+C 后显示 Ctrl+C OK。界面、画面及对应的服务端事件全部匹配才算通过。

验收后用 Ctrl+C 停止替身服务。若使用了上述端口转发，再分别执行以下命令。

```sh
adb -s "$DEVICE" reverse --remove tcp:18443
adb -s "$DEVICE" reverse --remove tcp:12222
```

## 中英文

iOS 预构建完成后，运行 `node tests/e2e/check-locales.mjs`，核对生成的中英文局域网权限说明，并确保没有声明未使用的 Face ID 权限。

原有中文流程请在首选语言为中文、应用语言跟随系统的设备上运行。另用同样设置的干净手机和全新替身服务运行以下流程。

```sh
maestro --device "$DEVICE" test tests/e2e/language.yaml
```

核对英文登录页、实例列表和详情截图，检查小屏上的 PVE Client 标题、按钮、资源数据和单位完整可见。流程会重启应用验证英文偏好，再在已登录时切回简体中文，最后恢复跟随系统。将系统语言改为英文或法文，重新打开应用应显示 Sign in。

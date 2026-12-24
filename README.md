# PVE Client

适用于 iPhone、iPad 和 Android 手机、平板的中文 Proxmox VE 客户端。应用直接访问 PVE 和 Linux 主机，无需另行部署中转服务。

## 连接

1. 输入服务器域名或 IP，例如 `192.168.1.10:8006`。省略端口时使用 8006，仅支持 HTTPS。用户名需含认证域，如 `user@pve` 或 `user@pam`。目前使用单个 PVE 账号和密码，未集成双因素认证和单点登录。
2. 首次连接先核对服务器证书的 SHA-256 指纹。请从可信的管理员或服务器本机取得指纹。指纹变化时会重新提示，未确认前不要发送密码。PVE 及 SSH 分别保存信任记录。
3. 点按 QEMU 虚拟机或 LXC 容器进入详情，查看状态、节点、CPU、内存、运行时间和 IP。选择 **连接控制台** 后自动进入内置 noVNC。实例已停止时可确认启动，应用等待任务完成并核实运行状态后再连接。虚拟机操作系统仍可能要求登录。详情页的电源管理提供启动、关机、重启或强制停止。强制停止可能丢失数据。
4. Linux 主机可在详情页选择 **SSH**。QEMU 需启用并运行 Guest Agent 才能自动取得网卡地址，LXC 使用容器网卡接口。支持手动输入域名、IPv4 或 IPv6 和端口。手机必须能直接访问该 SSH 服务。核对 SSH 主机密钥后，使用主机自己的账号密码登录。
5. 在实例列表上方选择 **宿主机**，展开节点查看资源及当前账号可见的未停止实例。重启或正常关机前要输入节点名并再次确认。有运行中实例时仍可继续，实例由 PVE 处理。其他账号的实例也会受到影响。应用只显示请求是否已提交，管理节点离线后可能无法查询结果。请通过其他管理入口确认，单节点关机后需要另行开机。

正常使用需给 PVE 账号分配对应实例的 `VM.Audit`、`VM.Console` 和按需使用的 `VM.PowerMgmt` 权限。读取 QEMU 网络信息还需对应版本的 Guest Agent 查询权限。宿主机资源详情需要节点的 `Sys.Audit`，宿主机关机、重启另需 `Sys.PowerMgmt`。反向代理必须支持 WebSocket 升级。请通过内网或 VPN 使用。

手机上连接后进入全屏，平板宽窗口保留实例侧栏。可以收起侧栏，调整终端尺寸，使用原生键盘、方向键、Esc、Tab、Ctrl 和 Alt 组合键。断开连接后回到实例详情。切换实例会结束此前的连接。

## 架构

| 用途 | 实现 |
| --- | --- |
| 导航和窗口布局 | Expo SDK 58、React Native、TypeScript、Expo Router。页面在 `src/app/`，布局和连接视图在 `src/components/` |
| PVE 管理 | `src/lib/pve.ts` 调用 PVE JSON API。电源操作检查 UPID 的执行结果及实例最终状态，超时后不自动重复提交 |
| 自签名 HTTPS 和 WSS | `modules/pve-transport/` 通过 Expo Modules API 暴露 iOS URLSession 和 Android OkHttp。绑定服务器地址与叶证书 SHA-256 指纹，禁止重定向 |
| 屏幕控制台 | `console/viewer.js` 在 Metro 启动时打包 noVNC，WebView 加载本地页面，通过原生 WSS 收发二进制帧。只有临时控制台凭据送入查看器 |
| SSH | [原生 SSH 客户端](https://github.com/osuki-dev/react-native-ssh) 打开交互式 PTY。[Ghostty Expo 模块](https://github.com/leonsilicon/expo-libghostty) 负责输入和显示，iOS 采用 GhosttyKit，Android 采用 libghostty-vt、JNI 和 Canvas。移动端终端使用原生视图 |
| 本地存储 | SecureStore 保存证书与主机指纹、地址、端口、用户名。应用不持久化密码、PVE 票据或终端内容。退出登录会清除内存中的会话，保留信任记录和连接信息 |

## 开发运行

需要 Node.js、npm 及相应平台的开发工具。原生模块要求自定义构建，Expo Go 无法加载。Android 支持 arm64-v8a 和 x86_64。首次安装依赖时 Ghostty 模块会从 GitHub 下载并校验平台二进制文件。原生目录通过 Expo 自动生成。

```sh
npm ci
npm run ios
# 或
npm run android
```

原生代码、配置或原生依赖变化后重新运行对应构建。仅调整业务代码时可用 `npx expo start`。修改 `console/viewer.js` 后需要重启 Metro 才会重新生成离线查看器。

开发预览可在已被 Git 忽略的 `.env.development.local` 中预填登录页，然后重新加载应用。配置的地址优先于上次登录记录，仍需手动输入密码、核对证书。以下示例中的变量可被开发包读取，切勿放入密码、票据或私钥。

```dotenv
EXPO_PUBLIC_PVE_URL=https://192.168.1.10:8006
EXPO_PUBLIC_PVE_USERNAME=user@pve
```

## GitHub Actions 打包

[Mobile packages](.github/workflows/mobile.yml) 在推送 `v*` 标签时构建所有平台，也可以从 GitHub 的 **Actions → Mobile packages → Run workflow** 手动选择 `all`、`android` 或 `ios`。工作流在 GitHub 托管的 Ubuntu 和 macOS 机器上直接构建 Release，先检查 ESLint 和 TypeScript，无需 EAS 账号或 Apple 证书。构建完成后从该次运行的 **Artifacts** 下载。

| 产物 | 用法 |
| --- | --- |
| `PVEClient-Android` | 解压得到签名的 `PVEClient.apk`，可安装到 64 位 Android 设备 |
| `PVEClient-iphoneos` | `PVEClient-unsigned.ipa` 是未签名的真机包。普通 iPhone、iPad 安装前需用匹配的签名和描述文件重签 |
| `PVEClient-iphonesimulator` | 解压 `PVEClient-simulator.zip`，在 Apple 芯片 Mac 上启动 iOS 模拟器并运行 `xcrun simctl install booted PVEClient.app` |

默认每次构建生成临时 Android 签名，下一次安装需先卸载旧版本。需要覆盖升级时，请从首次分发起在仓库 Actions Secrets 中配置 `ANDROID_KEYSTORE_BASE64`（密钥库文件的 Base64）、`ANDROID_KEYSTORE_PASSWORD` 和 `ANDROID_KEY_ALIAS`。私钥密码与密钥库不同时再设置 `ANDROID_KEY_PASSWORD`。妥善保管密钥库，不要把它提交到仓库。

## 验收

```sh
npx expo lint
npx tsc --noEmit
node tests/e2e/pve.mjs
```

在已安装应用、无保存记录的专用模拟器上运行。推荐使用 Release 构建。开发构建验收时确保未设置预填地址，登录框为空。测试服务仅监听本机，使用临时自签证书和模拟实例，SSH 不执行真实命令。Android 需使用 `adb reverse tcp:18443 tcp:18443` 和 `adb reverse tcp:12222 tcp:12222`。在另一终端运行：

```sh
maestro test tests/e2e/mobile.yaml
node tests/e2e/check.mjs
```

重新启动测试服务并使用新的测试环境，运行电源操作流程：

```sh
maestro test tests/e2e/power.yaml
node tests/e2e/check.mjs power
```

`check.mjs` 对照服务端的公开事件序列检查实际按键、指针和电源命令。画面应显示三条色带，点击与 Tab 会分别改变第一条和第二条的颜色。SSH 连接应可见 `Ghostty SSH ready` 和 `Ctrl+C OK`。另见[完整验收说明](tests/e2e/README.md)中的平板旋转、键盘回归和画面颜色校验。

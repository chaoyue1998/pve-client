# PVE Client

[English](README.md) · **简体中文** · [下载](#下载-pve-client) · [首次登录](#首次登录) · [界面截图](#界面截图)

**把 Proxmox VE 管理台装进口袋。** 手机、平板通过内网或 VPN 直连 PVE，无需额外部署中转服务。

- **一键进入 LXC，连 IP 都不用查。** 用 `root@pam` 登录 PVE 后，点一下就能进容器终端，无需安装 SSH 或再输容器密码。
- **没带鼠标，也能顺手操作 Windows 虚拟机。** 屏幕就是触控板，长按拖动窗口，双指轻点打开右键菜单，`Ctrl+Alt+Del` 一键发送。
- **虚拟机断网，照样能进控制台。** 只要还能连上 PVE，就能用内置 noVNC 查看启动画面，改回配错的网络设置。
- **手机连不上内网虚拟机？** 用 PVE 节点做 SSH 跳板。应用会记住每台虚拟机的连接方式，下次不用重新配置。

## 下载 PVE Client

| 下载 | 安装要求 |
| --- | --- |
| [安卓客户端 APK](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient.apk) | 64 位设备，Android 7.0 及以上。 |
| [iPhone / iPad IPA](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient-unsigned.ipa) | iOS 或 iPadOS 16.4 及以上。 |

[版本说明与 SHA-256 校验值](https://github.com/chaoyue1998/pve-client/releases/latest)

## 首次登录

1. 连接内网或 VPN，填写 PVE 地址，例如 `pve.example.com:8006`。
2. 输入带认证域的用户名（如 `user@pam` 或 `user@pve`）和密码，点 **登录**。
3. 对照服务器或管理员提供的证书指纹，一致后点 **信任并登录**。指纹变化时请重新核对。

暂不支持双因素认证和单点登录。勾选 **保持登录** 后，PVE 密码会安全保存在本机，退出登录时清除。SSH 和跳板机密码不会保存。

## 常用操作

| 想做什么 | 如何操作 |
| --- | --- |
| 查看资源或启停实例 | 按名称、编号或节点搜索，点开实例详情。 |
| 操作虚拟机桌面 | 点 **连接控制台**，用鼠标图标切换触控板和直接触摸模式。 |
| SSH 登录虚拟机 | 选 **直连** 或 **经 PVE 跳转**。应用会自动填入检测到的 IP，首次跳转时请核对两台主机的指纹。 |
| 进入 LXC 容器 | 在容器详情点 **一键登录**。若容器已停止，确认启动后即可进入。 |
| 打开节点终端 | 点顶部的 **节点**，再点在线节点的 **节点 Shell**。需有 `Sys.Console` 权限。 |

**锁屏后继续使用 LXC 终端。** 节点支持 `dtach` 时，一键登录会为每个终端创建独立会话。保持终端页面打开，回到前台时应用会尝试接回原会话。断线期间的输出不会补发。退出 Shell 或在连接正常时关闭页面会结束会话。节点检测到会话脱离后，约 15 分钟无人接回就会清理。应用进程被系统终止或节点缺少 `dtach` 时，需要重新登录容器。

**节点关机或重启前，先看影响范围。** 应用会列出当前账号可见的受影响实例。确认时若列表或状态有变化，操作会自动中止。

关机和重启仍会影响整台服务器，包括账号看不到的实例。强制停止实例可能导致数据丢失。

## 界面截图

| 实例详情 | 节点 |
| :---: | :---: |
| <img src="docs/screenshots/phone.png" alt="安卓手机上的虚拟机详情" width="245"> | <img src="docs/screenshots/host.png" alt="iPhone 上的节点状态与操作" width="245"> |

![iPad 上并排显示的实例列表和资源详情](docs/screenshots/tablet.png)

## 常见问题

- **找不到 IP 地址？** 可在 SSH 页面手动填写。自动获取虚拟机 IP 需要运行 QEMU Guest Agent 并有查询权限。
- **SSH 连不上？** 检查 SSH 端口是否可达、是否允许密码登录。经 PVE 跳转时，节点还需允许 SSH 端口转发。
- **能登录但打不开控制台？** 检查账号的控制台权限。使用反向代理时，请确认已启用 WebSocket。
- **如何更新？** 点 **设置 → 检查更新**。安卓若遇签名冲突，请先记下连接配置，**卸载旧版会清除本地数据**。

## 许可证

[GPL-3.0-only](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md) · [v1.4.0 及更早版本适用 MIT 许可](https://github.com/chaoyue1998/pve-client/blob/v1.4.0/LICENSE)

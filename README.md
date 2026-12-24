# PVE Client

在 iPhone、iPad 和 Android 手机或平板上管理 Proxmox VE。查看虚拟机和容器的运行状态，打开控制台，或通过 SSH 登录 Linux。设备直接连接你的服务器，无需部署中转服务。

## 下载与安装

| 设备 | 最新版下载 | 安装方式 |
| --- | --- | --- |
| Android 手机、平板 | [下载 APK](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient.apk) | 在 64 位设备上打开 APK 安装。如果更新时提示签名冲突，需先卸载旧版，卸载会清除本地设置。 |
| iPhone、iPad | [下载未签名 IPA](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient-unsigned.ipa) | **不能直接安装**，需先使用适用于该设备的 Apple 证书和描述文件重新签名。 |
| Apple 芯片 Mac 上的 iOS 模拟器 | [下载模拟器 ZIP](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient-simulator.zip) | 解压后将 `PVEClient.app` 拖入已启动的模拟器。 |

[查看版本说明](https://github.com/chaoyue1998/pve-client/releases/latest) · [下载 SHA-256 校验值](https://github.com/chaoyue1998/pve-client/releases/latest/download/SHA256SUMS)

## 首次登录

1. 让设备通过内网或 VPN 访问 PVE。填写域名或 IP，例如 `pve.example.com:8006`。连接使用 HTTPS，默认端口为 `8006`。
2. 输入带认证域的用户名（如 `user@pam` 或 `user@pve`）和密码，点 **登录**。目前支持账号密码登录，暂不支持双因素认证和单点登录。
3. 将应用显示的 SHA-256 证书指纹与服务器本机或管理员提供的指纹比对。**完全一致后再信任**，自签名证书无需在手机上安装 CA。证书变化时请重新核对。

应用记住服务器地址、用户名和已信任的指纹，不保存登录密码。

## 管理虚拟机和容器

按名称、编号或节点搜索，或按 QEMU 虚拟机、LXC 容器筛选。点按任意一行进入详情，查看节点、状态、CPU、内存、运行时间和 IP 地址。

- **连接控制台** 打开内置 noVNC，适合查看开机画面、操作桌面或排查网络问题。实例已停止时，确认启动后会自动连接。
- **SSH** 打开 Linux 终端。可使用自动识别的 IP，也可手动修改地址和端口。输入 Linux 账号和密码，首次连接时核对 SSH 主机指纹。快捷栏提供 Esc、Tab、方向键、Ctrl、Alt 和 Ctrl+C 等常用组合键。
- **电源管理** 可启动、正常关机、重启或强制停止实例。强制停止可能导致数据丢失，需要再次确认。

| 实例详情 | SSH 终端 | 宿主机 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/phone.png" alt="虚拟机资源、连接与电源管理" width="245"> | <img src="docs/screenshots/ssh.png" alt="SSH 终端和快捷键栏" width="245"> | <img src="docs/screenshots/host.png" alt="宿主机资源和受影响的实例" width="245"> |

手机连接后全屏显示。平板宽屏可同时查看实例列表和详情，也可收起侧栏扩大操作区域。切换实例会断开当前连接。

![平板上的实例列表与详情双栏视图](docs/screenshots/tablet.png)

## 管理宿主机

从实例列表顶部进入 **宿主机**，展开节点查看在线状态、资源占用和当前账号可见的未停止实例。选择 **关闭宿主机** 或 **重启宿主机** 后，核对影响范围，输入节点名并再次确认。

**操作会影响整台服务器**，包括当前账号看不到的实例。PVE 会处理运行中的实例。管理节点离线后，应用可能无法确认最终结果。单节点关机后需通过其他方式开机。

## 连接遇到问题

- **没有自动获取 IP** 时，可在 SSH 页面手动填写。QEMU 虚拟机需启用并运行 Guest Agent，账号也要有查询权限。
- **能打开控制台但连不上 SSH** 时，请检查设备能否直接访问 Linux 的 SSH 地址和端口，以及主机是否允许密码登录。
- **能登录但打不开控制台** 时，请确认账号有控制台权限。如果使用反向代理，还需允许 WebSocket 连接。

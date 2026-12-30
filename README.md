# PVE Client — Proxmox VE app for Android and iOS

**English** · [简体中文使用指南](README.zh-CN.md) · [Download](#download-pve-client) · [Screenshots](#screenshots) · [First sign-in](#first-sign-in)

Check resource usage, restart a QEMU virtual machine or open an LXC terminal from your phone or tablet. PVE Client connects directly to Proxmox Virtual Environment (PVE) over your local network or VPN. There’s no relay server to install.

- **VM lost its network connection?** [Open the noVNC console](#novnc-console) through the Proxmox host to check the boot screen or fix the guest’s network settings.
- **VM on a private subnet?** [Use the PVE node as an SSH jump host](#ssh-via-pve) when only the node can reach the VM.
- **LXC container has no IP address?** Sign in as `root@pam` to [open a container shell](#lxc-shell) without installing an SSH server in the container.

## Download PVE Client

| Download | Installation |
| --- | --- |
| [Android APK](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient.apk) | Open the APK on a 64-bit phone or tablet running Android 7.0 or later. |
| [Unsigned IPA for iPhone and iPad](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient-unsigned.ipa) | Requires iOS or iPadOS 16.4 or later. **Sign the IPA before installing it** with an Apple certificate and a provisioning profile valid for your device. |

See the [release notes and SHA-256 checksums](https://github.com/chaoyue1998/pve-client/releases/latest). This guide covers `main`. If you installed v1.3.0, follow the [v1.3.0 guide](https://github.com/chaoyue1998/pve-client/blob/v1.3.0/README.md) for the exact button names.

## Screenshots

| Instance details | SSH terminal | Node |
| :---: | :---: | :---: |
| <img src="docs/screenshots/phone.png" alt="Android VM details with CPU, memory, IP address, console and SSH controls" width="245"> | <img src="docs/screenshots/ssh.png" alt="Android SSH terminal with Ctrl+C, Ctrl+D and Esc shortcuts" width="245"> | <img src="docs/screenshots/host.png" alt="Proxmox node status, shell and power controls on iPhone" width="245"> |

On phones, sessions open full screen. On wide tablets, you can keep the instance list beside the details or hide the sidebar during a session. Switching instances disconnects the current session.

![Proxmox VM list and resource details side by side on iPad](docs/screenshots/tablet.png)

## First sign-in

1. Connect to your PVE network over Wi-Fi or a VPN. Enter a hostname or IP address, such as `pve.example.com:8006`. The app uses HTTPS and defaults to port `8006`.
2. Enter your username with its authentication realm, such as `user@pam` or `user@pve`, and your password. Tap **Sign in**. Two-factor authentication and single sign-on are currently unsupported.
3. Compare the SHA-256 certificate fingerprint with the one shown on the server or provided by a trusted administrator. **Trust the certificate only if the fingerprints match.** You can use a self-signed certificate without installing a CA on your device. Verify the fingerprint again if it changes.

By default, the app remembers only server addresses, usernames, and trusted fingerprints. On a personal device, select **Stay signed in** to save your PVE password in the device’s secure storage after a successful sign-in. The app opens your instance list automatically next time. If the certificate changes or the password stops working, sign in again. **Sign out** removes the saved password. The app never saves SSH or jump host passwords.

## Manage QEMU virtual machines and LXC containers

Search by name, ID, or node, or filter by QEMU VMs and LXC containers. Tap a row to see the instance’s status, node, CPU and memory usage, uptime, and IP addresses.

**Power** lets you start, shut down, restart, or force-stop an instance. A forced stop can cause data loss and requires an extra confirmation.

### noVNC console

Open a QEMU VM and tap **Open console**. The built-in noVNC viewer displays the VM screen through Proxmox without connecting to the guest IP. If the VM is stopped, confirm startup to connect automatically.

**Trackpad mode** is on by default each time the console connects. Slide to move the pointer, tap or double-tap to click, and hold then slide to drag. Tap with two fingers or use **Right click** to open a context menu. Slide two fingers vertically to scroll. Tap the mouse icon to switch between trackpad and direct touch.

### SSH via PVE

Choose **SSH → Direct** when your device can reach the VM’s SSH port. If only the node can reach it, choose **SSH → Via PVE**.

1. Enter the PVE node address reachable from your device and its SSH port (default `22`).
2. Enter the VM’s private address as reachable from that node. The node must allow SSH forwarding.
3. Enter SSH credentials for each machine and verify both fingerprints on first use. The app remembers the connection method and addresses without saving passwords.

### LXC shell

Sign in to PVE as `root@pam`, open the LXC container and tap **One-tap login** (**Enter container** in v1.3.0). The app runs `pct enter` on the node through your PVE session. No container password, IP address or SSH server is needed. Confirm startup if the container is stopped. Exiting the container closes the session.

If the container runs an SSH server, you can also tap **Direct** and use the container’s Linux username and password.

## Manage Proxmox nodes and open a node shell

Tap **Nodes** above the instance list. Expand a node to see its status, uptime, and resource usage.

On an online node, tap **Node shell** to open a terminal using your current PVE session. Your account needs the `Sys.Console` permission on that node. If the terminal displays a login prompt, enter your system credentials.

To power down or restart a node, choose **Shut down** or **Restart**, check the node name and affected instances, then tap **Confirm shutdown** or **Confirm restart**.

**This affects the entire server**, including instances hidden from your account. PVE handles running instances. If the management node goes offline, the app may lose contact before it can confirm the result. On a single-node system, you’ll need another way to power the server back on.

## Language and updates

The app follows your system language by default. It uses Simplified Chinese for Chinese locales and English for all others. Tap the gear on the sign-in screen or above the instance list to open **Settings**. Under **Language**, choose **English**, **简体中文**, or **System default**. The app remembers your choice.

The app checks GitHub for the latest stable release on each cold start. You can also open **Settings** and tap **Check for updates**. If an update is available, tap **Update now** to open its GitHub release page and download the file for your device. **Skip this version** stops automatic reminders for that release, but manual checks still show it.

## Troubleshooting

- **Android reports a signature conflict during an update** — Check that the APK came from this repository’s GitHub Releases. Versions 1.4.0 and 1.5.0 used different temporary keys, so one cannot update the other. Before switching to the permanent signing key, record your connection settings and make sure you can sign in again, then uninstall the old version. **Uninstalling clears local data.** Later releases signed with the same key support in-place updates. If a conflict recurs, stop and verify the APK’s source.
- **No IP address detected** — Enter the address manually in SSH. For QEMU VMs, make sure the Guest Agent is enabled and running and your account can query it.
- **SSH fails** — Check that the machines allow password authentication. Direct connections require access to the instance’s SSH port. Via PVE requires access to the PVE node’s SSH port. The node must allow SSH forwarding and be able to reach the instance. If only the PVE web interface is reachable, try **Node shell**.
- **You can sign in but the console won’t open** — Check your console permissions. If you use a reverse proxy, make sure it supports WebSocket connections.

## License

PVE Client is licensed under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). Releases through [v1.4.0](https://github.com/chaoyue1998/pve-client/blob/v1.4.0/LICENSE) retain their original MIT terms. For Expo and other dependencies, see [third-party notices](THIRD_PARTY_NOTICES.md).

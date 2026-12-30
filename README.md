# PVE Client

**English** · [简体中文](README.zh-CN.md) · [Download](#download-pve-client) · [First sign-in](#first-sign-in) · [Screenshots](#screenshots)

**Put Proxmox VE in your pocket.** Connect your phone or tablet directly to PVE over your local network or VPN. No extra relay server required.

- **One tap into LXC, even without an IP address.** Sign in to PVE as `root@pam` and open a container shell without setting up SSH or entering a container password.
- **Control a Windows VM without a mouse.** Use the screen as a trackpad. Drag windows with a long press, tap with two fingers to right-click and send `Ctrl+Alt+Del` in one tap.
- **Lost network access to a VM? You still have the console.** As long as you can reach PVE, use the built-in noVNC console to watch the VM boot or fix its network settings.
- **Reach private VMs over SSH.** Use a PVE node as a jump host when your phone can’t connect directly. The app remembers how you connect to each VM.

## Download PVE Client

| Download | Requirements |
| --- | --- |
| [Android APK](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient.apk) | 64-bit device running Android 7.0 or later. |
| [IPA for iPhone and iPad](https://github.com/chaoyue1998/pve-client/releases/latest/download/PVEClient-unsigned.ipa) | iOS or iPadOS 16.4 or later. |

[Release notes and SHA-256 checksums](https://github.com/chaoyue1998/pve-client/releases/latest)

## First sign-in

1. Connect to your local network or VPN and enter your PVE address, such as `pve.example.com:8006`.
2. Enter your full username (`user@pam` or `user@pve`) and password. Tap **Sign in**.
3. Check the certificate fingerprint against the one from your server or administrator. Tap **Trust and sign in** only if it matches. Check again if it changes.

Two-factor authentication and single sign-on are unsupported. **Stay signed in** stores your PVE password securely on this device until you sign out. SSH and jump host passwords are never saved.

## Common tasks

| Task | Steps |
| --- | --- |
| Check usage or manage power | Search by name, ID or node and open the instance. |
| Use a VM’s desktop | Tap **Open console**, then use the mouse icon to switch between trackpad and direct touch. |
| Connect to a VM over SSH | Choose **Direct** or **Via PVE**. The app fills in the detected IP address. Verify both host fingerprints the first time you use a jump host. |
| Open an LXC shell | Open the container and tap **One-tap login**. If it’s stopped, confirm startup to connect. |
| Open a node shell | Under **Nodes**, expand an online node and tap **Node shell**. This requires `Sys.Console` permission. |

**Resume an LXC shell after locking your screen.** On nodes with `dtach`, each one-tap login opens a private session. Keep the terminal page open so the app can try to reattach when you return. Output produced while disconnected is lost. Exiting the shell or closing the page while connected ends the session. Once the node detects a detach, it cleans up the session after about 15 minutes without a client. If the OS terminates the app or the node lacks `dtach`, open a new shell.

**See what’s running before you shut down or restart a node.** The app lists affected instances visible to your account. If the list or their status changes before you confirm, the app stops the operation.

Node shutdowns and restarts affect the entire server, including instances hidden from your account. Force-stopping an instance can cause data loss.

## Screenshots

| Instance details | Node |
| :---: | :---: |
| <img src="docs/screenshots/phone.png" alt="VM details on Android" width="245"> | <img src="docs/screenshots/host.png" alt="Node status and controls on iPhone" width="245"> |

![Instance list and resource usage side by side on iPad](docs/screenshots/tablet.png)

## FAQ

- **Missing IP address?** Enter it manually in SSH. For automatic detection, check that the QEMU Guest Agent is running and your account can query it.
- **SSH fails?** Check that the SSH port is reachable and password authentication is enabled. For **Via PVE**, the node must also allow SSH forwarding.
- **Console won’t open after sign-in?** Check your console permissions. If you use a reverse proxy, make sure it allows WebSocket connections.
- **How do I update?** Tap **Settings → Check for updates**. If Android reports a signature conflict, save your connection details before uninstalling. **Uninstalling clears local data.**

## License

[GPL-3.0-only](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [MIT license for v1.4.0 and earlier](https://github.com/chaoyue1998/pve-client/blob/v1.4.0/LICENSE)

import { doesNotMatch, strictEqual } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Check Expo's generated iOS output, including permissions added by plugins.
const app = process.argv[2] ?? 'ios/PVEClient';
doesNotMatch(readFileSync(join(app, 'Info.plist'), 'utf8'), /NSFaceIDUsageDescription/);

for (const [locale, expected] of [
  ['en', 'Connect to Proxmox VE servers and SSH hosts on your local network.'],
  ['zh-Hans', '连接局域网内的 Proxmox VE 服务器和 SSH 主机。'],
]) {
  const file = join(app, 'Supporting', locale + '.lproj', 'InfoPlist.strings');
  const actual = readFileSync(file, 'utf8').match(/"NSLocalNetworkUsageDescription"\s*=\s*"([^"]+)";/);
  strictEqual(actual?.[1], expected, locale);
}

import * as SecureStore from 'expo-secure-store';
import { Alert } from 'react-native';

function key(scope: string, address: string) {
  // Escape separators as well, so an explicit hostname cannot alias another pin.
  const id = address.replace(/[^a-zA-Z0-9.-]/g, c => '_' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  return scope + '.' + id;
}

export async function read(scope: string, address: string) {
  return SecureStore.getItemAsync(key(scope, address));
}

export async function save(scope: string, address: string, value: string) {
  return SecureStore.setItemAsync(key(scope, address), value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export function confirmAction(title: string, details: string, action: string, danger = false) {
  return new Promise<boolean>(resolve => {
    Alert.alert(title, details, [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: danger ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export async function verify(kind: 'PVE' | 'SSH', address: string, fingerprint: string) {
  const saved = await read(kind, address);
  if (saved === fingerprint) return true;
  const display = kind === 'PVE' ? fingerprint.match(/../g)?.join(':') : fingerprint;
  const changed = Boolean(saved);
  const label = kind === 'PVE' ? '服务器证书' : '主机密钥';
  const ok = await confirmAction(
    changed ? label + '已更改' : '核对' + label,
    address + '\n\nSHA-256 指纹\n' + display + '\n\n' +
      (changed ? '原有指纹不匹配，可能存在冒充风险。' : '') +
      '请通过可信渠道核对指纹，确认一致后再继续。',
    kind === 'PVE' ? '信任并登录' : '信任并连接', changed);
  if (ok) await save(kind, address, fingerprint);
  return ok;
}

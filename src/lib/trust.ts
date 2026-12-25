import * as SecureStore from 'expo-secure-store';
import { t } from 'i18next';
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

type Profile = {
  address: string;
  username: string;
  credentials?: { pin: string; password: string };
};

export async function readProfile(): Promise<Profile | null> {
  const data = await read('profile', 'last');
  return data ? JSON.parse(data) : null;
}

export function saveProfile({ address, username, credentials }: Profile) {
  return save('profile', 'last', JSON.stringify({ address, username, credentials }));
}

export async function forgetPassword() {
  const profile = await readProfile();
  if (profile?.credentials) await saveProfile({ address: profile.address, username: profile.username });
}

export function confirmAction(title: string, details: string, action: string, danger = false) {
  return new Promise<boolean>(resolve => {
    Alert.alert(title, details, [
      { text: t('cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: danger ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export async function verify(kind: 'PVE' | 'SSH', address: string, fingerprint: string, identity = address) {
  const saved = await read(kind, identity);
  if (saved === fingerprint) return true;
  const display = kind === 'PVE' ? fingerprint.match(/../g)?.join(':') : fingerprint;
  const changed = Boolean(saved);
  const title = kind === 'PVE'
    ? changed ? t('certChanged') : t('verifyCert')
    : changed ? t('keyChanged') : t('verifyKey');
  const ok = await confirmAction(title,
    address + '\n\n' + t('fingerprint') + '\n' + display + '\n\n' +
      (changed ? t('mismatch') + '\n' : '') + t('verifyHint'),
    kind === 'PVE' ? t('trustLogin') : t('trustConnect'), changed);
  if (ok) await save(kind, identity, fingerprint);
  return ok;
}

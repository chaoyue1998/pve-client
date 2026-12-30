import { openURL } from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { t } from 'i18next';
import { Alert, Platform } from 'react-native';

export const repository = 'chaoyue1998/pve-client';
const reminderKey = 'github.starReminder';
const delaysInDays = [7, 30];

function saveReminder(value: string) {
  try {
    SecureStore.setItem(reminderKey, value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return true;
  } catch {
    return false;
  }
}

export async function openStarPage() {
  saveReminder('done');
  try {
    await openURL(`https://github.com/${repository}`);
  } catch {
    Alert.alert(t('openGitHubFailed'), undefined, [{ text: t('ok') }]);
  }
}

export function promptGitHubStar(connectedAt: number) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  let count = 0;
  try {
    const saved = SecureStore.getItem(reminderKey);
    if (saved === 'done') return;
    if (saved) {
      const reminder = JSON.parse(saved);
      if (connectedAt < reminder.nextAt) return;
      count = reminder.count;
    }
  } catch {
    return;
  }
  const days = delaysInDays[count];
  const snooze = () => {
    if (!days) return saveReminder('done');
    const nextAt = Date.now() + days * 86_400_000;
    return saveReminder(JSON.stringify({ count: count + 1, nextAt }));
  };
  if (!snooze()) return;
  Alert.alert(t('starTitle'), t('starMessage'), [
    { text: t('starLater'), style: 'cancel', onPress: days ? snooze : undefined },
    { text: t('starOnGitHub'), onPress: openStarPage },
  ]);
}

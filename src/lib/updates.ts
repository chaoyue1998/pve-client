import Constants from 'expo-constants';
import { openURL } from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { t } from 'i18next';
import { useEffect } from 'react';
import { Alert, Platform } from 'react-native';

export const currentVersion = Constants.expoConfig?.version;
const repository = 'chaoyue1998/pve-client';
const skippedVersionKey = 'updates.skippedVersion';
let pending: { controller: AbortController; manual: boolean; done: Promise<void> } | undefined;

function versionParts(version: string) {
  const parts = version.split('.').map(Number);
  if (parts.length !== 3 || !parts.every(Number.isSafeInteger) || parts.some(n => n < 0) ||
      parts.join('.') !== version) throw new Error('Invalid version');
  return parts;
}

async function latestUpdate(signal: AbortSignal) {
  const installed = versionParts(currentVersion ?? '');
  const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, { signal });
  if (!response.ok) throw new Error('Release check failed');
  const release: unknown = await response.json();
  if (!release || typeof release !== 'object' ||
      !('draft' in release) || release.draft !== false ||
      !('prerelease' in release) || release.prerelease !== false ||
      !('tag_name' in release) || typeof release.tag_name !== 'string' || !release.tag_name.startsWith('v')) {
    throw new Error('Invalid release');
  }
  const latest = release.tag_name.slice(1);
  const available = versionParts(latest);
  const index = available.findIndex((part, i) => part !== installed[i]);
  return index !== -1 && available[index] > installed[index] ? latest : undefined;
}

function promptUpdate(latest: string) {
  Alert.alert(t('updateAvailable'), t('updateVersions', { current: currentVersion, latest }), [
    { text: t('skipVersion'), onPress: () => {
      try {
        SecureStore.setItem(skippedVersionKey, latest, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
      } catch {
        Alert.alert(t('skipVersionFailed'), undefined, [{ text: t('ok') }]);
      }
    } },
    { text: t('later'), style: 'cancel' },
    { text: t('updateNow'), onPress: async () => {
      try {
        await openURL(`https://github.com/${repository}/releases/tag/v${latest}`);
      } catch {
        Alert.alert(t('openUpdateFailed'), undefined, [{ text: t('ok') }]);
      }
    } },
  ]);
}

export function checkForUpdates(manual: boolean): Promise<void> {
  if (pending) {
    pending.manual ||= manual;
    return pending.done;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const done = latestUpdate(controller.signal).then(latest => {
    if (pending?.controller !== controller) return;
    if (latest) {
      if (pending.manual || SecureStore.getItem(skippedVersionKey) !== latest) promptUpdate(latest);
    } else if (pending.manual) {
      Alert.alert(t('upToDate'), t('currentVersion', { current: currentVersion }), [{ text: t('ok') }]);
    }
  }).catch(() => {
    if (pending?.controller === controller && pending.manual) {
      Alert.alert(t('updateCheckFailed'), undefined, [{ text: t('ok') }]);
    }
  }).finally(() => {
    clearTimeout(timeout);
    if (pending?.controller === controller) pending = undefined;
  });
  pending = { controller, manual, done };
  return done;
}

export function useUpdateCheck() {
  useEffect(() => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    void checkForUpdates(false);
    return () => {
      pending?.controller.abort();
      pending = undefined;
    };
  }, []);
}

import Constants from 'expo-constants';
import { openURL } from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { t } from 'i18next';
import { useEffect } from 'react';
import { Alert, Platform } from 'react-native';

import { repository } from './github';

export const currentVersion = Constants.expoConfig?.version;
const skippedVersionKey = 'updates.skippedVersion';
let pendingRelease: Promise<string | undefined> | undefined;
let manualCheck: Promise<void> | undefined;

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

function checkRelease() {
  if (pendingRelease) return pendingRelease;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  pendingRelease = latestUpdate(controller.signal).finally(() => {
    clearTimeout(timeout);
    pendingRelease = undefined;
  });
  return pendingRelease;
}

async function openRelease(latest: string) {
  try {
    await openURL(`https://github.com/${repository}/releases/tag/v${latest}`);
  } catch {
    Alert.alert(t('openUpdateFailed'), undefined, [{ text: t('ok') }]);
  }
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
    { text: t('updateNow'), onPress: () => openRelease(latest) },
  ]);
}

async function prepareHotUpdate(isUpdatePending: boolean) {
  if (__DEV__ || !Updates.isEnabled) return false;
  if (isUpdatePending) return true;
  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable && !check.isRollBackToEmbedded) return false;
  const update = await Updates.fetchUpdateAsync();
  return update.isNew || update.isRollBackToEmbedded;
}

function promptRestart(latest?: string) {
  Alert.alert(t('hotUpdateReady'), t('hotUpdateRestartHint'), [
    ...(latest ? [{ text: t('viewRelease', { version: latest }), onPress: () => openRelease(latest) }] : []),
    { text: t('later'), style: 'cancel' },
    { text: t('restartNow'), onPress: async () => {
      try {
        await Updates.reloadAsync();
      } catch {
        Alert.alert(t('restartFailed'), undefined, [{ text: t('ok') }]);
      }
    } },
  ]);
}

export function checkForUpdates(isUpdatePending: boolean) {
  if (manualCheck) return manualCheck;
  manualCheck = Promise.allSettled([checkRelease(), prepareHotUpdate(isUpdatePending)]).then(([release, update]) => {
    const latest = release.status === 'fulfilled' ? release.value : undefined;
    if (update.status === 'fulfilled' && update.value) {
      promptRestart(latest);
    } else if (latest) {
      promptUpdate(latest);
    } else if (release.status === 'rejected' || update.status === 'rejected') {
      Alert.alert(t('updateCheckFailed'), undefined, [{ text: t('ok') }]);
    } else {
      Alert.alert(t('upToDate'), t('currentVersion', { current: currentVersion }), [{ text: t('ok') }]);
    }
  }).finally(() => { manualCheck = undefined; });
  return manualCheck;
}

export function useUpdateCheck() {
  useEffect(() => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    let active = true;
    void checkRelease().then(latest => {
      if (active && !manualCheck && latest && SecureStore.getItem(skippedVersionKey) !== latest) promptUpdate(latest);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
}

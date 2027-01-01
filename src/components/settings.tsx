import { Image } from 'expo-image';
import { useUpdates } from 'expo-updates';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { openStarPage } from '@/lib/github';
import { chooseLanguage, type Language, languagePreference } from '@/lib/i18n';
import { checkForUpdates, currentVersion } from '@/lib/updates';
import { color, Icon, IconButton, styles as s } from './ui';

export function Settings({ compact, disabled, onSignOut }: {
  compact?: boolean; disabled?: boolean; onSignOut?: () => void;
}) {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<'closed' | 'settings' | 'languages'>('closed');
  const [checking, setChecking] = useState(false);
  const { isUpdatePending, isDownloading, isStartupProcedureRunning } = useUpdates();
  const busy = checking || isStartupProcedureRunning || isDownloading;
  const checkLabel = t(isDownloading ? 'downloadingUpdate' : busy ? 'checkingForUpdates' : 'checkForUpdates');
  const expanded = panel === 'languages';
  const selection = languagePreference();
  const labels = {
    system: t('system'),
    zh: t('languageName', { lng: 'zh' }),
    en: t('languageName', { lng: 'en' }),
  };
  const close = () => setPanel('closed');

  async function check() {
    setChecking(true);
    try {
      await checkForUpdates(isUpdatePending);
    } finally {
      setChecking(false);
    }
  }

  function choose(option: Language) {
    setPanel('settings');
    try {
      chooseLanguage(option);
    } catch {
      Alert.alert(t('saveFailed'), undefined, [{ text: t('ok') }]);
    }
  }

  return <>
    <Pressable testID="language" accessibilityRole="button" accessibilityLabel={t('settings')} disabled={disabled}
      onPress={() => { Keyboard.dismiss(); setPanel('settings'); }}
      style={({ pressed }) => [s.row, { minHeight: 44, minWidth: 44, justifyContent: 'center', gap: 6 },
        (pressed || disabled) && s.dim]}>
      <Icon name="settings" size={compact ? 20 : 17} />
      {!compact && <Text style={s.hint}>{t('settings')}</Text>}
    </Pressable>
    <Modal transparent visible={panel !== 'closed'} animationType="fade" onRequestClose={close}>
      <View style={[s.center, { backgroundColor: '#000a' }]}>
        <Pressable accessible={false} onPress={close} style={StyleSheet.absoluteFill} />
        <ScrollView style={{ width: '100%', maxWidth: 340, flexGrow: 0, borderRadius: 20, backgroundColor: color.surface }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 10 }}>
          <View style={[s.row, { marginRight: -12, marginBottom: 4 }]}>
            <Text style={[s.name, { flex: 1 }]}>{t('settings')}</Text>
            <IconButton name="close" label={t('closeSettings')} onPress={close} />
          </View>
          <Pressable testID="language-picker" accessibilityRole="button" accessibilityLabel={t('language')}
            accessibilityValue={{ text: labels[selection] }} accessibilityState={{ expanded }}
            onPress={() => setPanel(expanded ? 'settings' : 'languages')}
            style={({ pressed }) => [s.row, { minHeight: 48 }, pressed && s.dim]}>
            <Text style={[s.label, { flex: 1 }]}>{t('language')}</Text>
            {!expanded && <Text style={s.hint}>{labels[selection]}</Text>}
            <View style={expanded && { transform: [{ rotate: '180deg' }] }}>
              <Icon name="down" size={16} />
            </View>
          </Pressable>
          {expanded && (['system', 'zh', 'en'] as const).map(option => {
            const selected = option === selection;
            return <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: selected }}
              accessibilityLabel={labels[option]} onPress={() => choose(option)}
              style={({ pressed }) => [s.row, { minHeight: 48 }, pressed && s.dim]}>
              <Text style={[s.label, { flex: 1 }, selected && { color: color.orange }]}>{labels[option]}</Text>
              {selected && <Icon name="check" tint={color.orange} />}
            </Pressable>;
          })}
          {(Platform.OS === 'android' || Platform.OS === 'ios') &&
            <Pressable testID="check-for-updates" accessibilityRole="button" accessibilityLabel={checkLabel}
              accessibilityState={{ busy }} disabled={busy} onPress={check}
              style={({ pressed }) => [s.row, { borderTopWidth: 1, borderTopColor: color.line, marginTop: 8,
                paddingTop: 14, paddingBottom: 6 }, (pressed || busy) && s.dim]}>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>{checkLabel}</Text>
                {currentVersion && <Text style={s.hint}>{t('currentVersion', { current: currentVersion })}</Text>}
              </View>
              <Icon name="refresh" />
            </Pressable>}
          <Pressable accessibilityRole="link" accessibilityLabel={t('githubRepository')} onPress={openStarPage}
            style={({ pressed }) => [s.row, { borderTopWidth: 1, borderTopColor: color.line, marginTop: 8,
              minHeight: 48 }, pressed && s.dim]}>
            <Text style={[s.label, { flex: 1 }]}>{t('githubRepository')}</Text>
            <Image source={require('../../assets/github-mark.png')} contentFit="contain" style={{ width: 20, height: 20 }} />
          </Pressable>
          {onSignOut &&
            <Pressable accessibilityRole="button" accessibilityLabel={t('signOut')} onPress={onSignOut} disabled={disabled}
              style={({ pressed }) => [s.row, { borderTopWidth: 1, borderTopColor: color.line, marginTop: 8,
                minHeight: 48 }, (pressed || disabled) && s.dim]}>
              <Text style={[s.label, { flex: 1, color: color.red }]}>{t('signOut')}</Text>
              <Icon name="logout" tint={color.red} />
            </Pressable>}
        </ScrollView>
      </View>
    </Modal>
  </>;
}

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Keyboard, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { chooseLanguage, type Language, languagePreference } from '@/lib/i18n';
import { color, Icon, styles as s } from './ui';

export function LanguagePicker({ compact, disabled }: { compact?: boolean; disabled?: boolean }) {
  const { t, i18n } = useTranslation();
  const [selection, setSelection] = useState<Language>();
  const labels = {
    system: t('system'),
    zh: t('languageName', { lng: 'zh' }),
    en: t('languageName', { lng: 'en' }),
  };
  const current = i18n.language === 'zh' ? labels.zh : labels.en;
  const close = () => setSelection(undefined);

  function choose(option: Language) {
    close();
    try {
      chooseLanguage(option);
    } catch {
      Alert.alert(t('saveFailed'), undefined, [{ text: t('ok') }]);
    }
  }

  return <>
    <Pressable testID="language" accessibilityRole="button" accessibilityLabel={t('language')}
      accessibilityValue={{ text: current }} disabled={disabled}
      onPress={() => { Keyboard.dismiss(); setSelection(languagePreference()); }}
      style={({ pressed }) => [s.row, { minHeight: 44, minWidth: 44, justifyContent: 'center', gap: 6 },
        (pressed || disabled) && s.dim]}>
      <Icon name="language" size={compact ? 20 : 17} />
      {!compact && <Text style={s.hint}>{current}</Text>}
    </Pressable>
    <Modal transparent visible={!!selection} animationType="fade" onRequestClose={close}>
      <View style={[s.center, { backgroundColor: '#000a' }]}>
        <Pressable accessible={false} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={{ width: '100%', maxWidth: 340, padding: 20, borderRadius: 20, backgroundColor: color.surface }}>
          <Text style={[s.name, { marginBottom: 10 }]}>{t('language')}</Text>
          {(['system', 'zh', 'en'] as const).map(option => {
            const selected = option === selection;
            return <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: selected }}
              accessibilityLabel={labels[option]} onPress={() => choose(option)}
              style={({ pressed }) => [s.row, { minHeight: 48 }, pressed && s.dim]}>
              <Text style={[s.label, { flex: 1 }, selected && { color: color.orange }]}>{labels[option]}</Text>
              {selected && <Icon name="check" tint={color.orange} />}
            </Pressable>;
          })}
          <Pressable accessibilityRole="button" onPress={close} style={{ paddingTop: 16, paddingBottom: 6 }}>
            <Text style={[s.label, { textAlign: 'center' }]}>{t('cancel')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  </>;
}

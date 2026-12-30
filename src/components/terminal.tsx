import { TerminalView, type TerminalViewRef } from '@leonsilicon/expo-libghostty';
import { toByteArray } from 'base64-js';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { color, IconButton, KeyBar, styles as s } from './ui';

const shortcuts: Record<string, string> = {
  'Ctrl+C': '\x03', 'Ctrl+D': '\x04', 'Ctrl+L': '\x0c', 'Ctrl+Z': '\x1a',
  Esc: '\x1b', Tab: '\t', '←': '\x1b[D', '↑': '\x1b[A', '↓': '\x1b[B', '→': '\x1b[C',
  Home: '\x1b[H', End: '\x1b[F', PgUp: '\x1b[5~', PgDn: '\x1b[6~',
};
const theme = { background: '#090E14', foreground: '#F0F3F8', cursorColor: color.orange };

export function Terminal({ ref, ready, onInput, onResize }: {
  ref: RefObject<TerminalViewRef | null>;
  ready: boolean;
  onInput: (bytes: string | Uint8Array) => void;
  onResize: (cols: number, rows: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ flex: 1 }}>
      <TerminalView ref={ref} style={{ flex: 1 }} theme={theme}
        onInput={e => { if (ready) onInput(toByteArray(e.nativeEvent.data)); }}
        onResize={({ nativeEvent: { cols, rows } }) => {
          if (cols > 0 && rows > 0) onResize(cols, rows);
        }} />
      {!ready && <ActivityIndicator color={color.orange} />}
      {ready && process.env.EXPO_OS !== 'ios' &&
        <View style={[s.row, { gap: 0 }]}>
          <IconButton name="keyboard" label={t('showKeyboard')} tint={color.orange} onPress={() => ref.current?.focus()} />
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
            <KeyBar keys={Object.keys(shortcuts)} onKey={key => onInput(shortcuts[key])} />
          </ScrollView>
        </View>}
    </View>
  );
}

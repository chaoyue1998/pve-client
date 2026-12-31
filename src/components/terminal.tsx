import { TerminalView, type TerminalViewRef } from '@leonsilicon/expo-libghostty';
import { toByteArray } from 'base64-js';
import type { RefObject } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { color } from './ui';

const theme = { background: '#090E14', foreground: '#F0F3F8', cursorColor: color.orange };

export function Terminal({ ref, ready, onInput, onResize }: {
  ref: RefObject<TerminalViewRef | null>;
  ready: boolean;
  onInput: (bytes: Uint8Array) => void;
  onResize: (cols: number, rows: number) => void;
}) {
  return (
    <View style={{ flex: 1 }}>
      <TerminalView ref={ref} style={{ flex: 1 }} theme={theme}
        fontFamily={process.env.EXPO_OS === 'android' ? 'IosevkaFixed-Regular' : undefined}
        onInput={e => { if (ready) onInput(toByteArray(e.nativeEvent.data)); }}
        onResize={({ nativeEvent: { cols, rows } }) => {
          if (cols > 0 && rows > 0) onResize(cols, rows);
        }} />
      {!ready && <ActivityIndicator color={color.orange} />}
    </View>
  );
}

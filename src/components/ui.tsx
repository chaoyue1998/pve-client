import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { useRef, useState, type Ref, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator, Pressable, type ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps,
} from 'react-native';

export const color = {
  bg: '#10151D', surface: '#19212D', raised: '#222D3C', line: '#303C4B',
  text: '#F5F7FA', dim: '#A5B3C5', muted: '#8593A7', orange: '#FF974E',
  green: '#5CDBAC', red: '#FF8580', blue: '#8FB9FF',
};

const symbols = {
  settings: ['gearshape', 'settings'], check: ['checkmark', 'check'],
  server: ['server.rack', 'dns'], user: ['person', 'person'], lock: ['lock', 'lock'],
  show: ['eye', 'visibility'], hide: ['eye.slash', 'visibility_off'],
  secure: ['checkmark.shield', 'shield'], next: ['arrow.right', 'arrow_forward'],
  refresh: ['arrow.clockwise', 'refresh'], logout: ['rectangle.portrait.and.arrow.right', 'logout'],
  search: ['magnifyingglass', 'search'], more: ['ellipsis', 'more_horiz'],
  qemu: ['desktopcomputer', 'desktop_windows'], lxc: ['shippingbox', 'inventory_2'],
  terminal: ['terminal', 'terminal'], expand: ['arrow.up.left.and.arrow.down.right', 'fullscreen'],
  collapse: ['arrow.down.right.and.arrow.up.left', 'fullscreen_exit'], close: ['xmark', 'close'],
  keyboard: ['keyboard', 'keyboard'], back: ['chevron.left', 'arrow_back'],
  mouse: ['computermouse', 'mouse'],
  forward: ['chevron.right', 'chevron_right'],
  start: ['play.fill', 'play_arrow'], stop: ['stop.fill', 'stop'], shutdown: ['power', 'power_settings_new'],
  reboot: ['arrow.triangle.2.circlepath', 'autorenew'], zoom: ['plus.magnifyingglass', 'zoom_in'],
  fit: ['minus.magnifyingglass', 'zoom_out'],
} satisfies Record<string, [SFSymbol, AndroidSymbol]>;

export type IconName = keyof typeof symbols;

export function Icon({ name, size = 20, tint = color.dim }: { name: IconName; size?: number; tint?: string }) {
  const [ios, android] = symbols[name];
  return <SymbolView size={size} name={{ ios, android, web: android }} tintColor={tint} />;
}

export function IconButton({ name, label, onPress, disabled = false, tint }: {
  name: IconName; label: string; onPress: () => void; disabled?: boolean; tint?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      disabled={disabled} style={({ pressed }) => [styles.icon, (pressed || disabled) && styles.dim]}>
      <Icon name={name} tint={tint} />
    </Pressable>
  );
}

// The keyboard may already be open when focus moves from the user to the password.
export function useFormScroll() {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const target = useRef<number | null>(null);
  function reveal() {
    if (target.current === null) return;
    ref.current?.measureInWindow((_, top, width, height) => {
      if (target.current === null) return;
      const space = Math.max(0, Math.min(105, height - 100));
      ref.current?.scrollResponderScrollNativeHandleToKeyboard(target.current, top + space, true);
    });
  }
  const onFocus: TextInputProps['onFocus'] = e => {
    target.current = e.nativeEvent.target;
    reveal();
  };
  return { scroll: { ref, onLayout: reveal }, field: { onFocus, onBlur: () => { target.current = null; } } };
}

export function Field({ label, icon, secureTextEntry, onFocus, onBlur, ...props }: TextInputProps & {
  label: string; icon: IconName; ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const [reveal, setReveal] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.input, focused && { borderColor: color.orange }]}>
        <Icon name={icon} tint={focused ? color.orange : color.dim} />
        <TextInput {...props} accessibilityLabel={label} autoCorrect={false} autoCapitalize="none"
          placeholderTextColor={color.muted} selectionColor={color.orange} style={styles.textInput}
          secureTextEntry={secureTextEntry && !reveal} onFocus={e => { setFocused(true); onFocus?.(e); }}
          onBlur={e => { setFocused(false); onBlur?.(e); }} />
        {secureTextEntry && <IconButton name={reveal ? 'hide' : 'show'} label={reveal ? t('hidePassword') : t('showPassword')}
          onPress={() => setReveal(!reveal)} />}
      </View>
    </View>
  );
}

export function Primary({ label, busy, onPress }: { label: string; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={onPress}
      style={({ pressed }) => [styles.primary, pressed && styles.dim]}>
      {busy ? <ActivityIndicator color={color.bg} /> : <>
        <Text style={{ color: color.bg, fontSize: 17, fontWeight: '700' }}>{label}</Text>
        <Icon name="next" tint={color.bg} />
      </>}
    </Pressable>
  );
}

export function KeyBar({ keys, onKey }: { keys: string[]; onKey: (key: string) => void }) {
  const { t } = useTranslation();
  const labels: Record<string, string> = t('keys', { returnObjects: true });
  return (
    <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 5 }}>
      {keys.map(key => (
        <Pressable key={key} accessibilityRole="button" accessibilityLabel={labels[key] ?? key} onPress={() => onKey(key)}
          style={({ pressed }) => [styles.key, pressed && { backgroundColor: color.orange }]}>
          <Text style={{ color: color.text, fontWeight: '600' }}>{key}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: color.text, fontSize: 27, fontWeight: '700', letterSpacing: 0.3 },
  name: { color: color.text, fontSize: 17, fontWeight: '600' },
  label: { color: '#D4DCE8', fontSize: 15, fontWeight: '500' },
  hint: { color: color.dim, fontSize: 14, lineHeight: 21 },
  small: { color: color.dim, fontSize: 12, lineHeight: 17 },
  warning: { color: color.red, lineHeight: 21, fontSize: 14 },
  icon: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  dim: { opacity: 0.55 },
  input: { backgroundColor: color.surface, paddingLeft: 14, paddingRight: 4, borderWidth: 1,
    borderColor: color.line, borderRadius: 13, flexDirection: 'row', alignItems: 'center', gap: 11 },
  textInput: { flex: 1, color: color.text, fontSize: 16, minHeight: 52, paddingVertical: 10 },
  primary: { flexDirection: 'row', gap: 10, backgroundColor: color.orange, minHeight: 54,
    borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  key: { paddingHorizontal: 13, borderRadius: 8, backgroundColor: color.raised, minWidth: 42,
    alignItems: 'center', justifyContent: 'center', height: 40 },
});

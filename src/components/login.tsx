import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, KeyboardAvoidingView, ScrollView, Text, type TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppError, message, type Problem, problemOf, Pve, serverOrigin } from '@/lib/pve';
import { transport } from '@/lib/transport';
import { read, save, verify } from '@/lib/trust';
import { LanguagePicker } from './language';
import { color, Field, Icon, Primary, styles as s, useFormScroll } from './ui';

const previewAddress = __DEV__ ? process.env.EXPO_PUBLIC_PVE_URL?.trim() : undefined;
const previewUser = previewAddress ? process.env.EXPO_PUBLIC_PVE_USERNAME?.trim() : undefined;

export function Login({ onLogin, notice }: { onLogin: (pve: Pve) => void; notice?: Problem }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const wide = width >= 760 && height >= 480;
  const [host, setHost] = useState(previewAddress ?? '');
  const [user, setUser] = useState(previewUser ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  const edited = useRef(false);
  const userField = useRef<ComponentRef<typeof TextInput>>(null);
  const form = useFormScroll();
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (previewAddress) return;
    read('profile', 'last').then(data => {
      if (data && !edited.current) {
        const profile = JSON.parse(data);
        setHost(profile.address);
        setUser(profile.username);
      }
    }).catch(() => setError('profile'));
  }, []);

  async function submit() {
    Keyboard.dismiss();
    if (busy) return;
    setError(undefined);
    setBusy(true);
    try {
      const origin = serverOrigin(host);
      const username = user.trim();
      if (!/^[^\s@]+@[^\s@]+$/.test(username) || !password) {
        throw new AppError('credentials');
      }
      const pin = await transport.fingerprint(origin);
      if (!await verify('PVE', origin, pin)) return;
      const client = await Pve.login(origin, username, password, pin);
      await save('profile', 'last', JSON.stringify({ address: host.trim(), username }));
      setPassword('');
      onLogin(client);
    } catch (e) {
      setError(problemOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.fill}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView {...form.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{
          flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 26, paddingHorizontal: 26,
        }}>
          <View style={{ width: '100%', maxWidth: wide ? Math.min(width - 88, 900) : 420, flexDirection: wide ? 'row' : 'column',
            alignItems: 'center', gap: wide ? 46 : 14 }}>
            <View style={{ width: wide ? '40%' : '100%', alignItems: 'center', gap: 6 }}>
              <Image source={require('../../assets/pve-mark.png')} style={{ width: wide ? 210 : 132,
                height: wide ? 210 : 132, marginVertical: wide ? -20 : -14 }} />
              <Text style={{ color: color.text, fontWeight: '800', letterSpacing: -1, fontSize: wide ? 42 : 34 }}>
                PVE <Text style={{ fontWeight: '400' }}>Client</Text>
              </Text>
              <Text style={s.hint}>{t('intro')}</Text>
              <LanguagePicker disabled={busy} />
            </View>
            <View style={{ width: wide ? undefined : '100%', flex: wide ? 1 : undefined, maxWidth: 450, gap: 19 }}>
              <Field {...form.field} testID="server" icon="server" label={t('server')} keyboardType="url" placeholder="192.168.1.10:8006"
                returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => userField.current?.focus()}
                editable={!busy} value={host} onChangeText={text => { edited.current = true; setHost(text); }} />
              <Field {...form.field} testID="username" icon="user" label={t('username')} placeholder={t('userHint')}
                ref={userField} keyboardType="email-address" returnKeyType="next" submitBehavior="submit"
                onSubmitEditing={() => passwordField.current?.focus()}
                autoComplete="username" editable={!busy} value={user} onChangeText={text => { edited.current = true; setUser(text); }} />
              <Field {...form.field} testID="password" icon="lock" label={t('password')} placeholder={t('passwordHint')} secureTextEntry
                ref={passwordField}
                autoComplete="password" editable={!busy} value={password} onChangeText={setPassword}
                returnKeyType="go" onSubmitEditing={submit} />
              {error != null && <Text accessibilityRole="alert" style={s.warning}>{message(t, error)}</Text>}
              <Primary label={t('signIn')} onPress={submit} busy={busy} />
              <View style={[s.row, { justifyContent: 'center', gap: 6 }]}>
                <Icon name="secure" size={16} />
                <Text style={[s.small, { flexShrink: 1 }]}>{t('loginHint')}</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

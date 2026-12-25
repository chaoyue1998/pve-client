import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, Text, type TextInput, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppError, message, type Problem, problemOf, Pve, serverOrigin } from '@/lib/pve';
import { transport } from '@/lib/transport';
import { forgetPassword, readProfile, saveProfile, verify } from '@/lib/trust';
import { LanguagePicker } from './language';
import { color, Field, Icon, Primary, styles as s, useFormScroll } from './ui';

const previewAddress = __DEV__ ? process.env.EXPO_PUBLIC_PVE_URL?.trim() : undefined;
const previewUser = previewAddress ? process.env.EXPO_PUBLIC_PVE_USERNAME?.trim() : undefined;
type Mode = 'startup' | 'retry' | 'saved' | 'manual';

export function Login({ onLogin, notice }: { onLogin: (pve: Pve) => void; notice?: Problem }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const wide = width >= 760 && height >= 480;
  const [host, setHost] = useState(previewAddress ?? '');
  const [user, setUser] = useState(previewUser ?? '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [mode, setMode] = useState<Mode>(previewAddress ? 'manual' : 'startup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  const submitting = useRef(false);
  const userField = useRef<ComponentRef<typeof TextInput>>(null);
  const form = useFormScroll();
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => () => { submitting.current = false; }, []);

  const clearSavedLogin = useCallback(async (reason?: Problem) => {
    setBusy(true);
    try {
      await forgetPassword();
      setError(reason);
      setMode('manual');
    } catch {
      setError('forgetPassword');
      setMode('saved');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== 'startup' && mode !== 'retry') return;
    let active = true;
    async function restore() {
      const profile = await readProfile();
      if (!active) return;
      if (!profile) return setMode('manual');
      const { address, username, credentials } = profile;
      setHost(address);
      setUser(username);
      if (!credentials) return setMode('manual');
      // A rejected session must not trigger an endless sign-in loop.
      if (notice && mode === 'startup') return setMode('saved');
      try {
        // The native transport checks the original certificate before sending the password.
        const client = await Pve.login(serverOrigin(address), username, credentials.password, credentials.pin);
        if (active) onLogin(client);
      } catch (err) {
        if (!active) return;
        const reason = problemOf(err);
        if (reason === 'login' || reason === 'certificate' || reason === 'tfa') {
          return clearSavedLogin(reason);
        }
        setError(reason);
        setMode('saved');
      }
    }
    restore().catch(() => {
      if (!active) return;
      setError('profile');
      setMode('manual');
    });
    return () => { active = false; };
  }, [mode, notice, onLogin, clearSavedLogin]);

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    Keyboard.dismiss();
    setError(undefined);
    setBusy(true);
    try {
      const origin = serverOrigin(host);
      const username = user.trim();
      if (!/^[^\s@]+@[^\s@]+$/.test(username) || !password) {
        throw new AppError('credentials');
      }
      const pin = await transport.fingerprint(origin);
      if (!submitting.current) return;
      if (!await verify('PVE', origin, pin) || !submitting.current) return;
      const client = await Pve.login(origin, username, password, pin);
      if (!submitting.current) return;
      await saveProfile({ address: host.trim(), username, credentials: remember ? { pin, password } : undefined })
        .catch(() => { throw new AppError('saveProfile'); });
      if (!submitting.current) return;
      setPassword('');
      onLogin(client);
    } catch (e) {
      if (submitting.current) setError(problemOf(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (mode !== 'manual') return (
    <SafeAreaView style={[s.fill, s.center]}>
      {host ? <Text style={s.name}>{user} · {host}</Text> : null}
      {mode === 'saved' ? <>
        {error != null && <Text accessibilityRole="alert" style={s.warning}>{message(t, error)}</Text>}
        {error !== 'forgetPassword' && <View style={{ width: '100%', maxWidth: 320 }}>
          <Primary label={t('signInAgain')} busy={busy} onPress={() => setMode('retry')} />
        </View>}
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => clearSavedLogin()} style={{ padding: 12 }}>
          <Text style={s.label}>{t('switchAccount')}</Text>
        </Pressable>
      </> : <>
        <ActivityIndicator color={color.orange} />
        {!!host && <Text style={s.hint}>{t('signingIn')}</Text>}
      </>}
    </SafeAreaView>
  );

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
                editable={!busy} value={host} onChangeText={setHost} />
              <Field {...form.field} testID="username" icon="user" label={t('username')} placeholder={t('userHint')}
                ref={userField} keyboardType="email-address" returnKeyType="next" submitBehavior="submit"
                onSubmitEditing={() => passwordField.current?.focus()}
                autoComplete="off" importantForAutofill="no" editable={!busy} value={user} onChangeText={setUser} />
              <View>
                <Field {...form.field} testID="password" icon="lock" label={t('password')} placeholder={t('passwordHint')} secureTextEntry
                  ref={passwordField} autoComplete="off" importantForAutofill="no"
                  editable={!busy} value={password} onChangeText={setPassword}
                  returnKeyType="go" onSubmitEditing={submit} />
                <Pressable accessibilityRole="checkbox" accessibilityLabel={t('keepLogin')} aria-checked={remember}
                  disabled={busy} onPress={() => setRemember(value => !value)}
                  style={[s.row, { minHeight: 44, alignSelf: 'flex-start' }]}>
                  <View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1, alignItems: 'center',
                    justifyContent: 'center', borderColor: remember ? color.orange : color.muted,
                    backgroundColor: remember ? color.orange : color.surface }}>
                    {remember && <Icon name="check" tint={color.bg} size={16} />}
                  </View>
                  <Text style={s.label}>{t('keepLogin')}</Text>
                </Pressable>
                {error != null && <Text accessibilityRole="alert" style={[s.warning, { marginBottom: 10 }]}>{message(t, error)}</Text>}
                <Primary label={t('signIn')} onPress={submit} busy={busy} />
              </View>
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

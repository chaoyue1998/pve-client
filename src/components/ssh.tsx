import { TerminalView, type TerminalViewRef } from '@leonsilicon/expo-libghostty';
import { connect, SshError, type SshConnection, type SshShell } from '@osuki-dev/react-native-ssh';
import { fromByteArray, toByteArray } from 'base64-js';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, Text, type TextInput, View } from 'react-native';

import { Expired, message, type Problem } from '@/lib/pve';
import { read, save, verify } from '@/lib/trust';
import type { ConnectionProps } from './browser';
import { color, Field, IconButton, KeyBar, Primary, styles as s, useFormScroll } from './ui';

const shortcuts: Record<string, string> = {
  'Ctrl+C': '\x03', 'Ctrl+D': '\x04', 'Ctrl+L': '\x0c', 'Ctrl+Z': '\x1a',
  Esc: '\x1b', Tab: '\t', '←': '\x1b[D', '↑': '\x1b[A', '↓': '\x1b[B', '→': '\x1b[C',
  Home: '\x1b[H', End: '\x1b[F', PgUp: '\x1b[5~', PgDn: '\x1b[6~',
};
const theme = { background: '#090E14', foreground: '#F0F3F8', cursorColor: color.orange };

export function Ssh({ client, vm, onConnected, onExpired }: ConnectionProps) {
  const { t } = useTranslation();
  const profile = [client.origin, client.username, vm.type, vm.vmid].join('/');
  const [ips, setIps] = useState<string[]>();
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<Problem>();
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<SshConnection>();
  const editedHost = useRef(false);
  const editedLogin = useRef(false);
  const form = useFormScroll();
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);
  const attempt = useRef<AbortController | null>(null);
  const current = useRef<SshConnection | null>(null);

  const cleanup = useCallback(() => {
    attempt.current?.abort();
    attempt.current = null;
    void current.current?.disconnect().catch(() => {});
    current.current = null;
    onConnected(false);
  }, [onConnected]);

  const end = useCallback((reason?: Problem) => {
    cleanup();
    setConnection(undefined);
    setBusy(false);
    setError(reason);
  }, [cleanup]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const saved = await read('ssh', profile).catch(() => null);
      if (cancelled) return;
      const previous = saved ? JSON.parse(saved) : {};
      if (!editedLogin.current) {
        setUser(previous.user ?? '');
        setPort(previous.port ?? '22');
      }
      const list: string[] = await client.addresses(vm).catch(err => {
        if (!cancelled && err instanceof Expired) onExpired(err.problem);
        return [];
      });
      if (cancelled) return;
      setIps(list);
      if (!editedHost.current) setHost(list.includes(previous.host) ? previous.host : list[0] ?? previous.host ?? '');
    }
    load().catch(() => setIps([]));
    return () => { cancelled = true; cleanup(); };
  }, [client, vm, profile, cleanup, onExpired]);

  async function submit() {
    if (attempt.current) return;
    Keyboard.dismiss();
    const address = host.trim().replace(/^\[([a-f\d:.]+)\]$/i, '$1');
    if (!/^[\w.-]+$|^[\da-f]*:[\da-f:.]+$/i.test(address) ||
      !/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535 || !user.trim() || !password) {
      setError('sshInput');
      return;
    }
    editedHost.current = true;
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const endpoint = (address.includes(':') ? '[' + address + ']' : address.toLowerCase()) + ':' + Number(port);
      const conn = await connect({
        host: address, port: Number(port), username: user.trim(), auth: { type: 'password', password },
        signal, connectTimeoutMs: 60000,
        verifyHostKey: key => !signal.aborted && verify('SSH', endpoint, key.fingerprint),
        onDisconnected: () => { if (!signal.aborted) end('sshDisconnected'); },
      });
      if (signal.aborted) { await conn.disconnect(); return; }
      current.current = conn;
      await save('ssh', profile, JSON.stringify({ host: address, port, user: user.trim() }));
      if (!signal.aborted) {
        setPassword('');
        setConnection(conn);
        setBusy(false);
      }
    } catch (err) {
      if (signal.aborted) return;
      if (SshError.is(err, 'AUTH_FAILED')) end('sshAuth');
      else if (SshError.is(err, 'HOST_KEY_REJECTED')) end('sshRejected');
      else end('sshFailed');
    }
  }

  if (connection) return <Terminal connection={connection} onConnected={onConnected} end={end} />;
  return (
    <ScrollView {...form.scroll} style={s.fill} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingVertical: 24, justifyContent: 'center' }}>
      <View style={{ width: '100%', maxWidth: 460, alignSelf: 'center', gap: 16 }}>
        <Text style={s.title}>{t('sshLogin')}</Text>
        <Text style={s.hint}>{t('sshHint')}</Text>
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Field {...form.field} label={t('hostAddress')} icon="server" value={host} editable={!busy} testID="ssh-host"
              onChangeText={text => { editedHost.current = true; setHost(text); }} placeholder={t('ipHint')} keyboardType="url" />
          </View>
          <View style={{ width: 106 }}>
            <Field {...form.field} label={t('port')} icon="terminal" value={port} editable={!busy} testID="ssh-port"
              onChangeText={text => { editedLogin.current = true; setPort(text); }} keyboardType="number-pad" />
          </View>
        </View>
        {!ips ? <Text style={s.small}>{t('fetchIp')}</Text> : !ips.length ?
          <Text style={s.small}>{vm.type === 'qemu' ? t('agentIp') : t('manualIp')}</Text> :
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {ips.map(ip => <Pressable key={ip} disabled={busy} onPress={() => setHost(ip)}>
              <Text style={[s.small, { color: ip === host ? color.orange : color.dim, padding: 5 }]}>
                {ip === host ? t('detected') + ' ' : ''}{ip}
              </Text>
            </Pressable>)}
          </View>}
        <Field {...form.field} testID="ssh-username" icon="user" label={t('username')} value={user} editable={!busy} placeholder={t('linuxUser')}
          keyboardType={process.env.EXPO_OS === 'ios' ? 'ascii-capable' : 'default'}
          returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordField.current?.focus()}
          onChangeText={text => { editedLogin.current = true; setUser(text); }} />
        <Field {...form.field} ref={passwordField} testID="ssh-password" icon="lock" label={t('password')} value={password} editable={!busy} secureTextEntry
          placeholder={t('linuxPassword')} onChangeText={setPassword} onSubmitEditing={submit} returnKeyType="go" />
        {!!error && <Text accessibilityRole="alert" style={s.warning}>{message(t, error)}</Text>}
        <Primary label={t('connectSsh')} onPress={submit} busy={busy} />
        {busy && <Pressable style={{ padding: 8, alignSelf: 'center' }} onPress={() => end()}>
          <Text style={s.label}>{t('cancel')}</Text>
        </Pressable>}
      </View>
    </ScrollView>
  );
}

function Terminal({ connection, onConnected, end }: {
  connection: SshConnection; onConnected: ConnectionProps['onConnected']; end: (reason?: Problem) => void;
}) {
  const { t } = useTranslation();
  const terminal = useRef<TerminalViewRef>(null);
  const shell = useRef<SshShell | null>(null);
  const size = useRef({ cols: 80, rows: 24 });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    connection.openShell({ term: 'xterm-256color', ...size.current }, {
      onData: bytes => {
        if (active) void terminal.current?.write(fromByteArray(new Uint8Array(bytes))).catch(() => {
          if (active) end('terminalOutput');
        });
      },
      onClosed: () => { if (active) end('terminalEnded'); },
    }).then(pty => {
      if (!active) return pty.close();
      shell.current = pty;
      pty.resize(size.current.cols, size.current.rows);
      setReady(true);
      onConnected(true);
    }).catch(() => { if (active) end('terminalOpen'); });
    return () => {
      active = false;
      void shell.current?.close().catch(() => {});
      shell.current = null;
    };
  }, [connection, end, onConnected]);

  function send(bytes: string | Uint8Array) {
    try { shell.current?.write(bytes); }
    catch { end('terminalWrite'); }
  }

  return (
    <View style={{ flex: 1 }}>
      <TerminalView ref={terminal} style={{ flex: 1 }} theme={theme}
        onInput={e => send(toByteArray(e.nativeEvent.data))}
        onResize={({ nativeEvent: { cols, rows } }) => {
          if (cols < 1 || rows < 1) return;
          size.current = { cols, rows };
          try { shell.current?.resize(cols, rows); } catch { end('sshDisconnected'); }
        }} />
      {!ready ? <ActivityIndicator color={color.orange} /> :
        <View style={[s.row, { gap: 0 }]}>
          <IconButton name="keyboard" label={t('showKeyboard')} tint={color.orange} onPress={() => terminal.current?.focus()} />
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
            <KeyBar keys={Object.keys(shortcuts)} onKey={key => send(shortcuts[key])} />
          </ScrollView>
        </View>}
    </View>
  );
}

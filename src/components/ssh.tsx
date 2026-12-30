import type { TerminalViewRef } from '@leonsilicon/expo-libghostty';
import { connect, SshError, type SshConnection, type SshShell } from '@osuki-dev/react-native-ssh';
import { fromByteArray } from 'base64-js';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, ScrollView, Text, type TextInput, View } from 'react-native';

import { Expired, message, type Problem } from '@/lib/pve';
import { read, save, verify } from '@/lib/trust';
import type { ConnectionProps } from './browser';
import { Terminal } from './terminal';
import { color, Field, Primary, styles as s, useFormScroll } from './ui';

type Login = { host: string; port: string; user: string; password: string };
const empty: Login = { host: '', port: '22', user: '', password: '' };

function destination(login: Login) {
  const host = login.host.trim().replace(/^\[([a-f\d:.]+)\]$/i, '$1');
  const port = Number(login.port);
  if (!/^[\w.-]+$|^[\da-f]*:[\da-f:.]+$/i.test(host) ||
    !/^\d{1,5}$/.test(login.port) || port < 1 || port > 65535 || !login.user.trim() || !login.password) return;
  const endpoint = (host.includes(':') ? '[' + host + ']' : host.toLowerCase()) + ':' + port;
  return { host, port, endpoint, user: login.user.trim(), password: login.password };
}

function profileOf({ host, port, user }: Login) {
  return { host: host.trim(), port, user: user.trim() };
}

export function Ssh({ client, vm, onConnected, onExpired }: ConnectionProps) {
  const { t } = useTranslation();
  const profile = [client.origin, client.username, vm.type, vm.vmid].join('/');
  const [ips, setIps] = useState<string[]>();
  const [guest, setGuest] = useState(empty);
  const allowJump = vm.type === 'qemu';
  const [viaJump, setViaJump] = useState(false);
  const [jump, setJump] = useState({ ...empty, host: new URL(client.origin).hostname });
  const [error, setError] = useState<Problem>();
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<SshConnection>();
  const editedHost = useRef(false);
  const editedLogin = useRef(false);
  const form = useFormScroll();
  const attempt = useRef<AbortController | null>(null);

  const cleanup = useCallback(() => {
    attempt.current?.abort();
    attempt.current = null;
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
        setGuest({ ...empty, user: previous.user ?? '', port: previous.port ?? '22' });
        if (allowJump && previous.jump) {
          setViaJump(true);
          setJump({ ...empty, ...previous.jump });
        }
      }
      const list: string[] = await client.addresses(vm).catch(err => {
        if (!cancelled && err instanceof Expired) onExpired(err.problem);
        return [];
      });
      if (cancelled) return;
      setIps(list);
      const host = list.includes(previous.host) ? previous.host : list[0] ?? previous.host ?? '';
      if (!editedHost.current) setGuest(value => ({ ...value, host }));
    }
    load().catch(() => setIps([]));
    return () => { cancelled = true; cleanup(); };
  }, [client, vm, profile, allowJump, cleanup, onExpired]);

  async function submit() {
    if (attempt.current) return;
    Keyboard.dismiss();
    const target = destination(guest);
    const bridge = viaJump ? destination(jump) : undefined;
    if (viaJump && !bridge) return setError('jumpInput');
    if (!target) return setError('sshInput');
    editedHost.current = true;
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setBusy(true);
    setError(undefined);
    let connectingJump = !!bridge;

    // Attach each resource to this attempt, including results arriving after cancellation.
    function releaseOnCancel(close: () => Promise<void>) {
      const release = () => { void close().catch(() => {}); };
      if (signal.aborted) release();
      else signal.addEventListener('abort', release, { once: true });
    }

    async function login(server: NonNullable<ReturnType<typeof destination>>, localPort?: number) {
      const identity = localPort && bridge ? bridge.endpoint + '/' + server.endpoint : server.endpoint;
      const conn = await connect({
        host: localPort ? '127.0.0.1' : server.host, port: localPort ?? server.port,
        username: server.user, auth: { type: 'password', password: server.password },
        signal, connectTimeoutMs: 60000,
        verifyHostKey: key => !signal.aborted && verify('SSH', server.endpoint, key.fingerprint, identity),
        onDisconnected: () => { if (!signal.aborted) end(server === bridge ? 'jumpDisconnected' : 'sshDisconnected'); },
      });
      releaseOnCancel(() => conn.disconnect());
      return conn;
    }

    try {
      let localPort: number | undefined;
      if (bridge) {
        const gateway = await login(bridge);
        if (signal.aborted) return;
        connectingJump = false;
        const tunnel = await gateway.forwardLocal({
          remoteHost: target.host, remotePort: target.port, maxConnections: 1,
        }, { onClosed: () => { if (!signal.aborted) end('jumpDisconnected'); } });
        releaseOnCancel(() => tunnel.close());
        if (signal.aborted) return;
        localPort = tunnel.localPort;
      }
      const conn = await login(target, localPort);
      if (signal.aborted) return;
      await save('ssh', profile, JSON.stringify({ ...profileOf(guest), jump: bridge ? profileOf(jump) : undefined }));
      if (!signal.aborted) {
        setGuest(value => ({ ...value, password: '' }));
        setJump(value => ({ ...value, password: '' }));
        setConnection(conn);
        setBusy(false);
      }
    } catch (err) {
      if (signal.aborted) return;
      if (SshError.is(err, 'HOST_KEY_REJECTED')) end('sshRejected');
      else if (SshError.is(err, 'AUTH_FAILED')) end(connectingJump ? 'jumpAuth' : 'sshAuth');
      else if (connectingJump) end('jumpFailed');
      else end(bridge ? 'forwardFailed' : 'sshFailed');
    }
  }

  if (connection) return <SshTerminal connection={connection} onConnected={onConnected} end={end} />;
  return (
    <ScrollView {...form.scroll} style={s.fill} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingVertical: 24, justifyContent: 'center' }}>
      <View style={{ width: '100%', maxWidth: 460, alignSelf: 'center', gap: 16 }}>
        <Text style={s.title}>{t('sshLogin')}</Text>
        {allowJump && <View style={[s.row, { backgroundColor: color.surface, borderRadius: 12, padding: 4, gap: 4 }]}>
          {[false, true].map(value => (
            <Pressable key={String(value)} accessibilityRole="button" accessibilityState={{ selected: viaJump === value }}
              disabled={busy} onPress={() => { editedLogin.current = true; setViaJump(value); setError(undefined); }}
              style={[s.key, { flex: 1, backgroundColor: viaJump === value ? color.raised : color.surface }]}>
              <Text style={[s.label, viaJump === value && { color: color.orange }]}>{value ? t('viaJump') : t('directSsh')}</Text>
            </Pressable>
          ))}
        </View>}
        <Text style={s.hint}>{viaJump ? t('jumpHint') : t('sshHint')}</Text>
        {viaJump && <>
          <Text style={s.name}>{t('jumpHost')}</Text>
          <LoginFields prefix="jump" value={jump} form={form} busy={busy}
            change={value => { editedLogin.current = true; setJump(value); }} />
          <Text style={s.name}>{t('guestSsh')}</Text>
        </>}
        <LoginFields prefix="ssh" value={guest} form={form} busy={busy} submit={submit}
          change={value => {
            editedLogin.current = true;
            if (value.host !== guest.host) editedHost.current = true;
            setGuest(value);
          }}>
          {!ips ? <Text style={s.small}>{t('fetchIp')}</Text> : !ips.length ?
            <Text style={s.small}>{vm.type === 'qemu' ? t('agentIp') : t('manualIp')}</Text> :
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {ips.map(ip => <Pressable key={ip} disabled={busy} onPress={() => setGuest({ ...guest, host: ip })}>
                <Text style={[s.small, { color: ip === guest.host ? color.orange : color.dim, padding: 5 }]}>
                  {ip === guest.host ? t('detected') + ' ' : ''}{ip}
                </Text>
              </Pressable>)}
            </View>}
        </LoginFields>
        {!!error && <Text accessibilityRole="alert" style={s.warning}>{message(t, error)}</Text>}
        <Primary label={t('connectSsh')} onPress={submit} busy={busy} />
        {busy && <Pressable style={{ padding: 8, alignSelf: 'center' }} onPress={() => end()}>
          <Text style={s.label}>{t('cancel')}</Text>
        </Pressable>}
      </View>
    </ScrollView>
  );
}

function LoginFields({ prefix, value, form, busy, change, submit, children }: {
  prefix: 'ssh' | 'jump'; value: Login; form: ReturnType<typeof useFormScroll>; busy: boolean;
  change: (value: Login) => void; submit?: () => void; children?: ReactNode;
}) {
  const { t } = useTranslation();
  const password = useRef<ComponentRef<typeof TextInput>>(null);
  return <>
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Field {...form.field} label={t('hostAddress')} icon="server" value={value.host} editable={!busy}
          testID={prefix + '-host'} onChangeText={host => change({ ...value, host })} placeholder={t('ipHint')} keyboardType="url" />
      </View>
      <View style={{ width: 106 }}>
        <Field {...form.field} label={t('port')} icon="terminal" value={value.port} editable={!busy}
          testID={prefix + '-port'} onChangeText={port => change({ ...value, port })} keyboardType="number-pad" />
      </View>
    </View>
    {children}
    <Field {...form.field} testID={prefix + '-username'} icon="user" label={t('username')} value={value.user}
      editable={!busy} placeholder={t('linuxUser')} autoComplete="off"
      keyboardType={process.env.EXPO_OS === 'ios' ? 'ascii-capable' : 'default'}
      returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => password.current?.focus()}
      onChangeText={user => change({ ...value, user })} />
    <Field {...form.field} ref={password} testID={prefix + '-password'} icon="lock" label={t('password')}
      value={value.password} editable={!busy} secureTextEntry placeholder={t('linuxPassword')}
      onChangeText={password => change({ ...value, password })} onSubmitEditing={submit} returnKeyType={submit ? 'go' : 'done'} />
  </>;
}

function SshTerminal({ connection, onConnected, end }: {
  connection: SshConnection; onConnected: ConnectionProps['onConnected']; end: (reason?: Problem) => void;
}) {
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

  return <Terminal ref={terminal} ready={ready} onInput={send} onResize={(cols, rows) => {
    size.current = { cols, rows };
    try { shell.current?.resize(cols, rows); } catch { end('sshDisconnected'); }
  }} />;
}

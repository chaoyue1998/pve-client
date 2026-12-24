import { TerminalView, type TerminalViewRef } from '@leonsilicon/expo-libghostty';
import { connect, SshError, type SshConnection, type SshShell } from '@osuki-dev/react-native-ssh';
import { fromByteArray, toByteArray } from 'base64-js';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, Text, type TextInput, View } from 'react-native';

import { Expired } from '@/lib/pve';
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
  const profile = [client.origin, client.username, vm.type, vm.vmid].join('/');
  const [ips, setIps] = useState<string[]>();
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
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

  const end = useCallback((reason: string) => {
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
        if (!cancelled && err instanceof Expired) onExpired(err.message);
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
      setError('请检查主机地址、端口、用户名和密码。');
      return;
    }
    editedHost.current = true;
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setBusy(true);
    setError('');
    try {
      const endpoint = (address.includes(':') ? '[' + address + ']' : address.toLowerCase()) + ':' + Number(port);
      const conn = await connect({
        host: address, port: Number(port), username: user.trim(), auth: { type: 'password', password },
        signal, connectTimeoutMs: 60000,
        verifyHostKey: key => !signal.aborted && verify('SSH', endpoint, key.fingerprint),
        onDisconnected: () => { if (!signal.aborted) end('SSH 连接已断开。'); },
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
      if (SshError.is(err, 'AUTH_FAILED')) end('SSH 认证失败，请核对 Linux 用户名和密码。');
      else if (SshError.is(err, 'HOST_KEY_REJECTED')) end('未信任主机密钥，连接已取消。');
      else end('SSH 连接失败，请检查手机能否直接访问该地址和端口。');
    }
  }

  if (connection) return <Terminal connection={connection} onConnected={onConnected} end={end} />;
  return (
    <ScrollView {...form.scroll} style={s.fill} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingVertical: 24, justifyContent: 'center' }}>
      <View style={{ width: '100%', maxWidth: 460, alignSelf: 'center', gap: 16 }}>
        <Text style={s.title}>SSH 登录</Text>
        <Text style={s.hint}>使用这台 Linux 主机的账号，手机需能直接访问主机。</Text>
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Field {...form.field} label="主机地址" icon="server" value={host} editable={!busy} testID="ssh-host"
              onChangeText={text => { editedHost.current = true; setHost(text); }} placeholder="IP 或域名" keyboardType="url" />
          </View>
          <View style={{ width: 106 }}>
            <Field {...form.field} label="端口" icon="terminal" value={port} editable={!busy} testID="ssh-port"
              onChangeText={text => { editedLogin.current = true; setPort(text); }} keyboardType="number-pad" />
          </View>
        </View>
        {!ips ? <Text style={s.small}>正在获取网卡地址…</Text> : !ips.length ?
          <Text style={s.small}>未能获取 IP，可手动填写{vm.type === 'qemu' ? '，或检查 QEMU Guest Agent 和权限。' : '。'}</Text> :
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {ips.map(ip => <Pressable key={ip} disabled={busy} onPress={() => setHost(ip)}>
              <Text style={[s.small, { color: ip === host ? color.orange : color.dim, padding: 5 }]}>
                {ip === host ? '已识别 ' : ''}{ip}
              </Text>
            </Pressable>)}
          </View>}
        <Field {...form.field} testID="ssh-username" icon="user" label="用户名" value={user} editable={!busy} placeholder="Linux 用户名"
          keyboardType={process.env.EXPO_OS === 'ios' ? 'ascii-capable' : 'default'}
          returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordField.current?.focus()}
          onChangeText={text => { editedLogin.current = true; setUser(text); }} />
        <Field {...form.field} ref={passwordField} testID="ssh-password" icon="lock" label="密码" value={password} editable={!busy} secureTextEntry
          placeholder="Linux 登录密码" onChangeText={setPassword} onSubmitEditing={submit} returnKeyType="go" />
        {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}</Text>}
        <Primary label="连接 SSH" onPress={submit} busy={busy} />
        {busy && <Pressable style={{ padding: 8, alignSelf: 'center' }} onPress={() => end('')}>
          <Text style={s.label}>取消</Text>
        </Pressable>}
      </View>
    </ScrollView>
  );
}

function Terminal({ connection, onConnected, end }: {
  connection: SshConnection; onConnected: ConnectionProps['onConnected']; end: (reason: string) => void;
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
          if (active) end('无法显示终端输出。');
        });
      },
      onClosed: () => { if (active) end('终端会话已结束。'); },
    }).then(pty => {
      if (!active) return pty.close();
      shell.current = pty;
      pty.resize(size.current.cols, size.current.rows);
      setReady(true);
      onConnected(true);
    }).catch(() => { if (active) end('无法创建交互式终端，请检查 SSH 权限。'); });
    return () => {
      active = false;
      void shell.current?.close().catch(() => {});
      shell.current = null;
    };
  }, [connection, end, onConnected]);

  function send(bytes: string | Uint8Array) {
    try { shell.current?.write(bytes); }
    catch { end('无法写入终端，SSH 会话已断开。'); }
  }

  return (
    <View style={{ flex: 1 }}>
      <TerminalView ref={terminal} style={{ flex: 1 }} theme={theme}
        onInput={e => send(toByteArray(e.nativeEvent.data))}
        onResize={({ nativeEvent: { cols, rows } }) => {
          if (cols < 1 || rows < 1) return;
          size.current = { cols, rows };
          try { shell.current?.resize(cols, rows); } catch { end('SSH 连接已断开。'); }
        }} />
      {!ready ? <ActivityIndicator color={color.orange} /> :
        <View style={[s.row, { gap: 0 }]}>
          <IconButton name="keyboard" label="显示键盘" tint={color.orange} onPress={() => terminal.current?.focus()} />
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
            <KeyBar keys={Object.keys(shortcuts)} onKey={key => send(shortcuts[key])} />
          </ScrollView>
        </View>}
    </View>
  );
}

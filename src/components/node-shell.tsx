import type { TerminalViewRef } from '@leonsilicon/expo-libghostty';
import { fromByteArray, toByteArray } from 'base64-js';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Expired, type Guest, message, type Problem, problemOf, titleOf } from '@/lib/pve';
import { transport } from '@/lib/transport';
import type { WorkspaceState } from '@/lib/workspace';
import { Terminal } from './terminal';
import { color, IconButton, Primary, styles as s } from './ui';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let nextShell = 0;

function inputFrame(data: string | Uint8Array) {
  const bytes = typeof data === 'string' ? encoder.encode(data) : data;
  const header = encoder.encode(`0:${bytes.length}:`);
  const packet = new Uint8Array(header.length + bytes.length);
  packet.set(header);
  packet.set(bytes, header.length);
  return packet;
}

export function NodeShell({ node, container, client, logout }: Pick<WorkspaceState, 'client' | 'logout'> & {
  node: string; container?: Guest;
}) {
  const { t } = useTranslation();
  const [attempt, retry] = useState(0);
  const [error, setError] = useState<Problem>();
  const [ready, setReady] = useState(false);
  const terminal = useRef<TerminalViewRef>(null);
  const size = useRef({ cols: 80, rows: 24 });
  const send = useRef<(data: Uint8Array) => void>(() => {});

  useEffect(() => {
    const id = 'shell-' + ++nextShell;
    let active = true;
    let login = '';
    let acknowledged = 0;
    let phase: 'auth' | 'host' | 'entering' | 'ready' = 'auth';
    let prompt = '';
    // Replace the node shell so exiting the container cannot return to the host.
    const enter = container && `exec /usr/sbin/pct enter ${container.vmid} --keep-env 0 || exit`;
    let keepAlive: ReturnType<typeof setInterval> | undefined;
    const openError = container ? 'containerOpen' : 'shellOpen';
    const closedError = container ? 'containerClosed' : 'shellClosed';
    const timeout = setTimeout(() => end(openError), 30000);

    function close() {
      active = false;
      clearTimeout(timeout);
      clearInterval(keepAlive);
      sub.remove();
      void transport.close(id);
    }

    function end(reason: Problem) {
      if (!active) return;
      close();
      setReady(false);
      setError(reason);
    }

    function write(data: Uint8Array) {
      if (active) void transport.send(id, fromByteArray(data)).catch(() => end(closedError));
    }

    // termproxy authenticates before accepting resize, input or keepalive frames.
    const sub = transport.addListener('socket', frame => {
      if (!active || frame.id !== id) return;
      if (frame.type === 'open') {
        write(encoder.encode(login));
        login = '';
        return;
      }
      if (frame.type !== 'data' || !frame.data) return end(phase === 'ready' ? closedError : openError);
      let output = frame.data;
      if (phase === 'auth') {
        const data = toByteArray(output);
        // The WebSocket may split "OK" or include the first prompt after it.
        const length = Math.min(2 - acknowledged, data.length);
        for (let i = 0; i < length; i++) {
          if (data[i] !== 'OK'.charCodeAt(acknowledged++)) return end(openError);
        }
        if (acknowledged < 2) return;
        output = fromByteArray(data.subarray(length));
        const { cols, rows } = size.current;
        write(encoder.encode(`1:${cols}:${rows}:`));
        keepAlive = setInterval(() => write(encoder.encode('2')), 30000);
        phase = 'host';
      }
      if (enter && phase !== 'ready') {
        // Wait for the root prompt, which may be coloured or split across WebSocket frames.
        prompt = (prompt + decoder.decode(toByteArray(output))).slice(-4096);
        const plain = prompt.replace(/\u001b\[[0-9;?]*[a-zA-Z]/g, '');
        if (!plain.endsWith('# ')) return;
        if (phase === 'host') {
          prompt = '';
          phase = 'entering';
          write(inputFrame(enter + '\r'));
          return;
        }
        // Ignore host redraws until the command was echoed and submitted. Bash may
        // repeat a character across a carriage return when wrapping a long line.
        const echo = plain.replace(/(.)\r\1/g, '$1').replace(/\r\n/g, '\n');
        if (!echo.includes(enter + '\n')) return;
        output = fromByteArray(encoder.encode(prompt.slice(prompt.lastIndexOf('\n') + 1)));
      }
      if (phase !== 'ready') {
        phase = 'ready';
        clearTimeout(timeout);
        setReady(true);
      }
      if (output) void terminal.current?.write(output).catch(() => end('terminalOutput'));
    });
    send.current = data => { if (phase === 'ready') write(data); };

    client.nodeShell(node, container).then(proxy => {
      if (!active) return;
      login = proxy.login;
      return transport.open(id, proxy.url, client.pin, proxy.cookie);
    }).catch(err => {
      if (!active) return;
      if (err instanceof Expired) logout(err.problem);
      else {
        const reason = problemOf(err);
        end(reason === 'forbidden' || reason === 'shellOpen' ? openError : reason);
      }
    });
    return () => { if (active) close(); };
  }, [client, node, container, logout, attempt]);

  return (
    <SafeAreaView style={s.fill}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={[s.row, { minHeight: 52, paddingHorizontal: 6 }]}>
          <IconButton name="back" label={t('disconnect')} onPress={() => router.back()} />
          <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>
            {container ? `${titleOf(container)} · LXC ${container.vmid}` : node + ' · ' + t('nodeShell')}
          </Text>
          {ready && <Text style={[s.small, { color: color.green, paddingRight: 8 }]}>{t('connected')}</Text>}
        </View>
        {error != null ? <View style={s.center}>
          <Text accessibilityRole="alert" style={s.warning}>{message(t, error)}</Text>
          <View style={{ width: 180 }}>
            <Primary label={t('reconnect')} onPress={() => { setError(undefined); retry(attempt + 1); }} />
          </View>
        </View> : <Terminal ref={terminal} ready={ready} onInput={data => send.current(inputFrame(data))} onResize={(cols, rows) => {
          size.current = { cols, rows };
          send.current(encoder.encode(`1:${cols}:${rows}:`));
        }} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

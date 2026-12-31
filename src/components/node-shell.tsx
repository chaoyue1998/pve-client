import type { TerminalViewRef } from '@leonsilicon/expo-libghostty';
import { fromByteArray, toByteArray } from 'base64-js';
import { uuid } from 'expo';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, KeyboardAvoidingView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { lxcCommand } from '@/lib/lxc-shell';
import { Expired, type Guest, message, type Problem, problemOf, titleOf } from '@/lib/pve';
import { transport } from '@/lib/transport';
import { useConnectionStatus, type WorkspaceState } from '@/lib/workspace';
import { Terminal } from './terminal';
import { color, IconButton, Primary, styles as s } from './ui';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const dtachClear = encoder.encode('\x1b[H\x1b[J');
const dtachExit = '\x1eEXIT\x1e';
const headerHeight = 52;
const minTerminalHeight = 60;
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
  const [compact, setCompact] = useState(false);
  const subtitle = container ? `LXC ${container.vmid}` : t('nodeShell');
  const [attempt, retry] = useState(0);
  const [screen, resetScreen] = useState(0);
  const [error, setError] = useState<Problem>();
  const [ready, setReady] = useConnectionStatus();
  const terminal = useRef<TerminalViewRef>(null);
  const session = useRef<string | null>(null);
  const size = useRef({ cols: 80, rows: 24 });
  const send = useRef<(data: Uint8Array) => void>(() => {});

  useEffect(() => {
    const id = 'shell-' + ++nextShell;
    let active = true;
    let login = '';
    let acknowledged = 0;
    let phase: 'auth' | 'host' | 'entering' | 'attaching' | 'container' | 'ready' = 'auth';
    let prompt = '';
    let cleared = 0;
    let tail = '';
    let pending = false;
    let attachedAt = 0;
    const resume = session.current !== null;
    const token = session.current ?? (container ? uuid.v4().toLowerCase() : null);
    const enter = container && token && lxcCommand(container.vmid, token, resume);
    const openError = container ? 'containerOpen' : 'shellOpen';
    const closedError = container ? 'containerClosed' : 'shellClosed';
    const timeout = setTimeout(() => end(openError), 30000);

    function close(disconnect = false) {
      active = false;
      clearTimeout(timeout);
      sub.remove();
      if (disconnect && session.current && phase === 'ready') {
        void transport.send(id, fromByteArray(inputFrame('\x1f'))).catch(() => {});
        setTimeout(() => void transport.close(id), 1000);
      } else {
        void transport.close(id);
      }
    }

    function end(reason: Problem) {
      if (!active) return;
      close();
      setReady(false);
      setError(reason);
    }

    function reconnect() {
      if (pending && AppState.currentState === 'active') {
        pending = false;
        retry(value => value + 1);
      }
    }

    function disconnected() {
      if (!active) return;
      if (phase !== 'ready') return end(openError);
      if (!session.current || (resume && Date.now() - attachedAt < 5000 && AppState.currentState === 'active')) {
        return end(closedError);
      }
      close();
      setReady(false);
      pending = true;
      reconnect();
    }

    function write(data: Uint8Array) {
      if (active) void transport.send(id, fromByteArray(data)).catch(disconnected);
    }

    const appState = AppState.addEventListener('change', reconnect);
    const sub = transport.addListener('socket', frame => {
      if (!active || frame.id !== id) return;
      if (frame.type === 'open') {
        write(encoder.encode(login));
        login = '';
        return;
      }
      if (frame.type !== 'data' || !frame.data) return disconnected();
      let output = frame.data;
      if (phase === 'auth') {
        const data = toByteArray(output);
        const length = Math.min(2 - acknowledged, data.length);
        for (let i = 0; i < length; i++) {
          if (data[i] !== 'OK'.charCodeAt(acknowledged++)) return end(openError);
        }
        if (acknowledged < 2) return;
        output = fromByteArray(data.subarray(length));
        const { cols, rows } = size.current;
        write(encoder.encode(`1:${cols}:${rows}:`));
        void transport.keepShellAlive(id).catch(disconnected);
        phase = 'host';
      }
      if (enter && phase === 'host') {
        prompt = (prompt + decoder.decode(toByteArray(output))).slice(-4096);
        const plain = prompt.replace(/\u001b\[[0-9;?]*[a-zA-Z]/g, '');
        if (!prompt.includes('\x1b[?2004h') && !/[#%$>] *$/.test(plain)) return;
        phase = 'entering';
        write(inputFrame(enter + '\r'));
        return;
      }
      if (phase === 'entering') {
        const bytes = toByteArray(output);
        const marker = bytes.findIndex(value => value >= 0x1c && value <= 0x1e);
        if (marker < 0) return;
        if (bytes[marker] === 0x1c) {
          session.current = null;
          return end('containerExpired');
        }
        phase = bytes[marker] === 0x1d ? 'attaching' : 'container';
        output = fromByteArray(bytes.subarray(marker + 1));
      }
      if (phase === 'attaching') {
        const bytes = toByteArray(output);
        let offset = 0;
        while (offset < bytes.length && cleared < dtachClear.length) {
          if (bytes[offset++] !== dtachClear[cleared++]) return end(openError);
        }
        if (cleared < dtachClear.length) return;
        session.current = token;
        attachedAt = Date.now();
        phase = 'container';
        output = fromByteArray(bytes.subarray(offset));
      }
      if (phase === 'container' && !resume && !output) return;
      if (phase !== 'ready') {
        phase = 'ready';
        clearTimeout(timeout);
        setReady(true);
      }
      if (session.current && output) {
        tail = (tail + decoder.decode(toByteArray(output.slice(-12)))).slice(-dtachExit.length);
        if (tail === dtachExit) {
          session.current = null;
          return end(closedError);
        }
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
    return () => {
      appState.remove();
      if (active) close(true);
    };
  }, [client, node, container, logout, attempt, setReady]);

  return (
    <SafeAreaView style={s.fill}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={process.env.EXPO_OS !== 'android'}>
        <View style={{ flex: 1, flexDirection: compact ? 'row' : 'column' }}
          onLayout={({ nativeEvent: { layout } }) => setCompact(layout.height < headerHeight + minTerminalHeight)}>
          <View style={[s.row, { minHeight: headerHeight, paddingHorizontal: 6 }, compact && { width: 180, gap: 0 }]}>
            <IconButton name="back" label={t('disconnect')} onPress={() => router.back()} />
            <View style={[{ flex: 1 }, compact ? { gap: 4 } : s.row]}>
              <Text style={[s.name, !compact && { flex: 1 }]} numberOfLines={1}>
                {container ? titleOf(container) : node}
                {!compact && ' · ' + subtitle}
              </Text>
              {compact && <Text style={s.small}>{subtitle}</Text>}
              {ready && <Text style={[s.small, { color: color.green, paddingRight: 8 }]}>{t('connected')}</Text>}
            </View>
          </View>
          <View style={{ flex: 1, minHeight: compact ? 0 : minTerminalHeight, display: error == null ? 'flex' : 'none' }}>
            <Terminal key={screen} ref={terminal} ready={ready} onInput={data => send.current(inputFrame(data))} onResize={(cols, rows) => {
              size.current = { cols, rows };
              send.current(encoder.encode(`1:${cols}:${rows}:`));
            }} />
          </View>
          {error != null && <View style={s.center}>
            <Text accessibilityRole="alert" style={s.warning}>{message(t, error)}</Text>
            <View style={{ width: 180 }}>
              <Primary label={t(error === 'containerExpired' ? 'newShell' : 'reconnect')}
                onPress={() => {
                  if (!session.current) resetScreen(attempt + 1);
                  setError(undefined);
                  retry(attempt + 1);
                }} />
            </View>
          </View>}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

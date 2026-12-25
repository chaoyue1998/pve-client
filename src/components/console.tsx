import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Expired, message, type Problem, problemOf } from '@/lib/pve';
import { transport } from '@/lib/transport';
import type { ConnectionProps } from './browser';
import { color, IconButton, KeyBar, Primary, styles as s } from './ui';

const viewer = {
  html: `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:">
<style>html,body,#screen {width:100%;height:100%;margin:0;background:#06090d;overflow:hidden}</style>
</head><body><div id="screen"></div>
<script type="module">${require('../../console/viewer.generated.json').script}</script></body></html>`,
};

let nextId = 0;

export function Console(props: ConnectionProps) {
  const [attempt, retry] = useState(0);
  return <Viewer {...props} key={attempt} retry={() => retry(attempt + 1)} />;
}

function Viewer({ vm, client, onConnected, onExpired, retry }: ConnectionProps & { retry: () => void }) {
  const { t } = useTranslation();
  const [id] = useState(() => String(++nextId));
  const web = useRef<WebView<object>>(null);
  const keyboard = useRef<ComponentRef<typeof TextInput>>(null);
  const [zoom, setZoom] = useState(false);
  const [trackpad, setTrackpad] = useState(true);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState<Problem>();
  const active = useRef(true);
  const pending = useRef<Awaited<ReturnType<typeof client.console>> | null>(null);
  const inject = useCallback((type: string, data = '') => {
    web.current?.injectJavaScript('window.receive(' + JSON.stringify(type) + ',' + JSON.stringify(data) + ');true;');
  }, []);
  const end = useCallback((reason: Problem) => {
    if (!active.current) return;
    active.current = false;
    pending.current = null;
    void transport.close(id);
    onConnected(false);
    setError(reason);
  }, [id, onConnected]);

  useEffect(() => {
    active.current = true;
    const sub = transport.addListener('socket', frame => {
      if (frame.id !== id || !active.current) return;
      if (frame.type === 'error' || frame.type === 'close') {
        end('consoleDisconnected');
      } else inject(frame.type, frame.data);
    });
    return () => {
      active.current = false;
      sub.remove();
      void transport.close(id);
      onConnected(false);
    };
  }, [id, inject, end, onConnected]);

  useEffect(() => {
    if (online || error) return;
    const timeout = setTimeout(() => end('consoleTimeout'), 30000);
    return () => clearTimeout(timeout);
  }, [online, error, end]);

  useEffect(() => {
    if (online) inject('trackpad', trackpad ? '1' : '');
  }, [online, trackpad, inject]);

  async function handle(payload: string) {
    if (!active.current) return;
    try {
      const { type, data } = JSON.parse(payload);
      if (type === 'loaded') {
        const result = await client.console(vm);
        if (!active.current) return;
        pending.current = result;
        inject('init', result.password);
      } else if (type === 'ready' && pending.current) {
        const { url, cookie } = pending.current;
        pending.current = null;
        await transport.open(id, url, client.pin, cookie);
      } else if (type === 'send') {
        await transport.send(id, data);
      } else if (type === 'connected') {
        setOnline(true);
        onConnected(true);
      } else if (type === 'error' || type === 'close') end('consoleEnded');
    } catch (e) {
      if (!active.current) return;
      if (e instanceof Expired) onExpired(e.problem);
      else end(problemOf(e));
    }
  }

  if (error) return (
    <View style={s.center}>
      <Text style={s.warning}>{message(t, error)}</Text>
      <View style={{ width: 180 }}><Primary label={t('reconnect')} onPress={retry} /></View>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, backgroundColor: '#06090d' }}>
        <WebView<object> ref={web} style={{ backgroundColor: 'transparent' }} source={viewer}
          onMessage={e => void handle(e.nativeEvent.data)} scrollEnabled={false} bounces={false}
          originWhitelist={['*']} onShouldStartLoadWithRequest={req => req.url === 'about:blank'}
          allowFileAccess={false} javaScriptCanOpenWindowsAutomatically={false}
          onContentProcessDidTerminate={() => end('consoleClosed')}
          onRenderProcessGone={() => end('consoleClosed')}
          onError={() => end('consoleLoad')} />
        {!online && <View style={[s.center, s.fill, StyleSheet.absoluteFill]}>
          <ActivityIndicator color={color.orange} /><Text style={s.hint}>{t('actions.console')}…</Text>
        </View>}
      </View>
      {online && trackpad && <View style={[s.row, { paddingHorizontal: 12 }]}>
        <Text style={[s.small, { flex: 1 }]}>{t('trackpadHint')}</Text>
        <Pressable accessibilityRole="button" onPress={() => inject('rightClick')}
          style={[s.key, { marginVertical: 4 }]}>
          <Text style={s.label}>{t('rightClick')}</Text>
        </Pressable>
      </View>}
      {online && <View style={[s.row, { paddingLeft: 6, gap: 0 }]}>
        <TextInput ref={keyboard} style={{ width: 1, height: 1, position: 'absolute', opacity: 0 }}
          accessibilityLabel={t('consoleKeyboard')} autoCorrect={false} autoCapitalize="none" autoComplete="off"
          value="" onChangeText={value => inject('text', value)}
          onKeyPress={e => { if (e.nativeEvent.key === 'Backspace') inject('key', 'Backspace'); }}
          submitBehavior="submit" onSubmitEditing={() => inject('key', 'Enter')} />
        <IconButton label={t('keyboard')} name="keyboard" tint={color.orange}
          onPress={() => keyboard.current?.isFocused() ? keyboard.current.blur() : keyboard.current?.focus()} />
        <IconButton label={zoom ? t('fit') : t('actualSize')} name={zoom ? 'fit' : 'zoom'}
          onPress={() => { setZoom(!zoom); inject('zoom', zoom ? '' : '1'); }} />
        <IconButton label={trackpad ? t('directTouch') : t('trackpad')} name="mouse"
          tint={trackpad ? color.orange : color.dim}
          onPress={() => setTrackpad(value => !value)} />
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
          <KeyBar keys={['Esc', 'Tab', 'Enter', '←', '↑', '↓', '→', 'Del', 'Ctrl+Alt+Del']}
            onKey={key => inject('key', key)} />
        </ScrollView>
      </View>}
    </View>
  );
}

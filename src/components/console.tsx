import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Expired, message } from '@/lib/pve';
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
  const [id] = useState(() => String(++nextId));
  const web = useRef<WebView<object>>(null);
  const keyboard = useRef<ComponentRef<typeof TextInput>>(null);
  const [zoom, setZoom] = useState(false);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  const pending = useRef<Awaited<ReturnType<typeof client.console>> | null>(null);
  const inject = useCallback((type: string, data = '') => {
    web.current?.injectJavaScript('window.receive(' + JSON.stringify(type) + ',' + JSON.stringify(data) + ');true;');
  }, []);
  const end = useCallback((reason: string) => {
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
        end('控制台连接已断开，请检查网络或服务器证书。');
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
    const timeout = setTimeout(() => end('控制台连接超时，请确认实例正在运行。'), 30000);
    return () => clearTimeout(timeout);
  }, [online, error, end]);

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
      } else if (type === 'error' || type === 'close') end('控制台会话已结束。');
    } catch (e) {
      if (!active.current) return;
      if (e instanceof Expired) onExpired(e.message);
      else end(message(e));
    }
  }

  if (error) return (
    <View style={s.center}>
      <Text style={s.warning}>{error}</Text>
      <View style={{ width: 180 }}><Primary label="重新连接" onPress={retry} /></View>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, backgroundColor: '#06090d' }}>
        <WebView<object> ref={web} style={{ backgroundColor: 'transparent' }} source={viewer}
          onMessage={e => void handle(e.nativeEvent.data)} scrollEnabled={false} bounces={false}
          originWhitelist={['*']} onShouldStartLoadWithRequest={req => req.url === 'about:blank'}
          allowFileAccess={false} javaScriptCanOpenWindowsAutomatically={false}
          onContentProcessDidTerminate={() => end('控制台已被系统回收。')}
          onRenderProcessGone={() => end('控制台已被系统回收。')}
          onError={() => end('无法加载控制台。')} />
        {!online && <View style={[s.center, s.fill, StyleSheet.absoluteFill]}>
          <ActivityIndicator color={color.orange} /><Text style={s.hint}>正在连接控制台…</Text>
        </View>}
      </View>
      {online && <View style={[s.row, { paddingLeft: 6, gap: 0 }]}>
        <TextInput ref={keyboard} style={{ width: 1, height: 1, position: 'absolute', opacity: 0 }}
          accessibilityLabel="控制台键盘" autoCorrect={false} autoCapitalize="none" autoComplete="off"
          value="" onChangeText={value => inject('text', value)}
          onKeyPress={e => { if (e.nativeEvent.key === 'Backspace') inject('key', 'Backspace'); }}
          submitBehavior="submit" onSubmitEditing={() => inject('key', 'Enter')} />
        <IconButton label="键盘" name="keyboard" tint={color.orange}
          onPress={() => keyboard.current?.isFocused() ? keyboard.current.blur() : keyboard.current?.focus()} />
        <IconButton label={zoom ? '适应屏幕' : '原始大小'} name={zoom ? 'fit' : 'zoom'}
          onPress={() => { setZoom(!zoom); inject('zoom', zoom ? '' : '1'); }} />
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
          <KeyBar keys={['Esc', 'Tab', 'Enter', '←', '↑', '↓', '→', 'Del', 'Ctrl+Alt+Del']}
            onKey={key => inject('key', key)} />
        </ScrollView>
      </View>}
    </View>
  );
}

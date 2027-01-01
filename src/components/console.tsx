import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { WebView } from 'react-native-webview';

import { Expired, message, type Problem, problemOf } from '@/lib/pve';
import { transport } from '@/lib/transport';
import type { ConnectionProps } from './browser';
import { ConsoleControls } from './console-controls';
import { color, Primary, styles as s } from './ui';

const viewer = {
  html: `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:">
<style>html,body,#screen {width:100%;height:100%;margin:0;background:#06090d;overflow:hidden}</style>
</head><body><div id="screen"></div>
<script type="module">${require('../../console/viewer.generated.json').script}</script></body></html>`,
};

let nextId = 0;

type ConsoleProps = ConnectionProps & { full: boolean; header: ReactNode };

export function Console(props: ConsoleProps) {
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  return <Viewer {...props} key={attempt} retry={retry} />;
}

function Viewer({ vm, client, onConnected, onExpired, full, header, retry }: ConsoleProps & {
  retry: () => void;
}) {
  const { t } = useTranslation();
  const [id] = useState(() => String(++nextId));
  const web = useRef<WebView<object>>(null);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState<Problem>();
  const active = useRef(true);
  const resuming = useRef(false);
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
    if (resuming.current && (reason === 'consoleDisconnected' || reason === 'consoleSend' || reason === 'consoleClosed')) {
      if (AppState.currentState === 'active') retry();
    } else setError(reason);
  }, [id, onConnected, retry]);

  useEffect(() => {
    if (!online || error) return;
    let timeout: ReturnType<typeof setTimeout>;
    resuming.current = AppState.currentState !== 'active';
    const sub = AppState.addEventListener('change', state => {
      clearTimeout(timeout);
      if (state !== 'active') resuming.current = true;
      else if (!active.current) retry();
      else timeout = setTimeout(() => { resuming.current = false; }, 30000);
    });
    return () => {
      sub.remove();
      clearTimeout(timeout);
    };
  }, [online, error, retry]);

  useEffect(() => {
    active.current = true;
    const sub = transport.addListener('socket', frame => {
      if (frame.id !== id || !active.current) return;
      if (frame.type === 'error' || frame.type === 'close') {
        end('consoleDisconnected');
      } else {
        if (resuming.current && AppState.currentState === 'active') resuming.current = false;
        inject(frame.type, frame.data);
      }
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

  if (error) return <>
    {header}
    <View style={s.center}>
      <Text style={s.warning}>{message(t, error)}</Text>
      <View style={{ width: 180 }}><Primary label={t('reconnect')} onPress={retry} /></View>
    </View>
  </>;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {(!online || !full) && header}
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
      {online && <ConsoleControls full={full} header={header} inject={inject} />}
    </GestureHandlerRootView>
  );
}

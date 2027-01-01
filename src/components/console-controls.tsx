import * as SecureStore from 'expo-secure-store';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { clamp, cubicBezier, Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue,
  withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { color, IconButton, KeyBar, styles as s } from './ui';

const positionKey = 'console.controls';
const buttonSize = 44;
const ease = Easing.bezier(0.23, 1, 0.32, 1);
const fade = { entering: FadeIn.duration(150).easing(ease), exiting: FadeOut.duration(150).easing(ease) };

function loadPosition(): { x: number; y: number } {
  try {
    const saved = SecureStore.getItem(positionKey);
    if (saved) {
      const { x, y } = JSON.parse(saved);
      if ((x === 0 || x === 1) && Number.isFinite(y) && y >= 0 && y <= 1) return { x, y };
    }
  } catch {}
  return { x: 1, y: 0.5 };
}

function savePosition(x: number, y: number) {
  void SecureStore.setItemAsync(positionKey, JSON.stringify({ x, y }), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }).catch(() => {});
}

function FullscreenControls({ header, toolbar, zoomButton, keyboardButton, typing }: {
  header: ReactNode; toolbar: ReactNode; zoomButton: ReactNode; keyboardButton: ReactNode; typing: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wake = useCallback(() => {
    clearTimeout(timer.current);
    setIdle(false);
  }, []);
  const rest = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setOpen(false);
      setIdle(true);
    }, 3000);
  }, []);

  useEffect(() => {
    rest();
    return () => clearTimeout(timer.current);
  }, [rest]);

  const [initial] = useState(loadPosition);
  const x = useSharedValue(initial.x);
  const y = useSharedValue(initial.y);
  const start = useSharedValue(initial);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const width = Math.max(1, area.width - buttonSize);
  const bottom = Math.max(0, area.height - buttonSize * 3 - (open || typing ? 50 : 0));
  const top = open ? Math.min(55, bottom) : 0;
  const height = Math.max(1, bottom - top);
  const pan = usePanGesture({
    minDistance: 6,
    onBegin: () => { scheduleOnRN(wake); },
    onActivate: () => { start.set({ x: x.get(), y: y.get() }); },
    onUpdate: event => {
      x.set(clamp(start.get().x + event.translationX / width, 0, 1));
      y.set(clamp(start.get().y + event.translationY / height, 0, 1));
    },
    onDeactivate: event => {
      const side = x.get() < 0.5 ? 0 : 1;
      x.set(withSpring(side, { duration: 400, dampingRatio: 0.8, overshootClamping: true,
        velocity: event.velocityX / width }));
      scheduleOnRN(savePosition, side, y.get());
    },
    onFinalize: () => { scheduleOnRN(rest); },
  });
  const position = useAnimatedStyle(() => ({
    transform: [{ translateX: clamp(x.get(), 0, 1) * width }, { translateY: top + y.get() * height }],
  }));
  const touches = { onTouchStart: wake, onTouchEnd: rest, onTouchCancel: rest };
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {open && <Animated.View {...fade} {...touches} style={[c.overlay, { top: 0 }]}>{header}</Animated.View>}
      {(open || typing) && <Animated.View {...fade} {...touches} style={[c.overlay, { bottom: 0 }]}>{toolbar}</Animated.View>}
      <GestureHandlerRootView pointerEvents="box-none" style={c.area} onLayout={e => setArea(e.nativeEvent.layout)}>
        {area.width > 0 && <GestureDetector gesture={pan}>
          <Animated.View style={[c.capsule, position, { opacity: idle ? 0.35 : 1,
            transitionProperty: 'opacity', transitionDuration: idle ? 150 : 0,
            transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }]}>
            {zoomButton}
            <IconButton name="more" label={t(open ? 'hideToolbars' : 'showToolbars')}
              tint={open ? color.orange : color.text} onPress={() => setOpen(!open)} />
            {keyboardButton}
          </Animated.View>
        </GestureDetector>}
      </GestureHandlerRootView>
    </View>
  );
}

export function ConsoleControls({ full, header, inject }: {
  full: boolean; header: ReactNode; inject: (type: string, data?: string) => void;
}) {
  const { t } = useTranslation();
  const keyboard = useRef<ComponentRef<typeof TextInput>>(null);
  const [typing, setTyping] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [trackpad, setTrackpad] = useState(true);
  useEffect(() => {
    const hide = Keyboard.addListener('keyboardDidHide', () => keyboard.current?.blur());
    return () => hide.remove();
  }, []);

  useEffect(() => {
    inject('trackpad', trackpad ? '1' : '');
  }, [trackpad, inject]);

  const zoomButton = <IconButton label={zoom ? t('fit') : t('actualSize')} name={zoom ? 'fit' : 'zoom'}
    tint={full ? zoom ? color.orange : color.text : undefined}
    onPress={() => { setZoom(!zoom); inject('zoom', zoom ? '' : '1'); }} />;
  const keyboardButton = <IconButton label={t('keyboard')} name="keyboard" tint={!full || typing ? color.orange : color.text}
    onPress={() => keyboard.current?.isFocused() ? keyboard.current.blur() : keyboard.current?.focus()} />;

  const toolbar = (
    <View style={[s.row, { paddingLeft: 6, gap: 0 }]}>
      {keyboardButton}
      {zoomButton}
      <IconButton label={trackpad ? t('directTouch') : t('trackpad')} name="mouse"
        tint={trackpad ? color.orange : color.dim}
        onPress={() => setTrackpad(value => !value)} />
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
        {trackpad && <Pressable accessibilityRole="button" onPress={() => inject('rightClick')}
          style={[s.key, { alignSelf: 'center' }]}>
          <Text style={s.label}>{t('rightClick')}</Text>
        </Pressable>}
        <KeyBar keys={['Esc', 'Tab', 'Enter', '←', '↑', '↓', '→', 'Del', 'Ctrl+Alt+Del']}
          onKey={key => inject('key', key)} />
      </ScrollView>
    </View>
  );
  return (
    <>
      <TextInput ref={keyboard} style={{ width: 1, height: 1, position: 'absolute', opacity: 0 }}
        accessibilityLabel={t('consoleKeyboard')} autoCorrect={false} autoCapitalize="none" autoComplete="off"
        onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
        value="" onChangeText={value => inject('text', value)}
        onKeyPress={e => { if (e.nativeEvent.key === 'Backspace') inject('key', 'Backspace'); }}
        submitBehavior="submit" onSubmitEditing={() => inject('key', 'Enter')} />
      {full ? <FullscreenControls header={header} toolbar={toolbar} zoomButton={zoomButton}
        keyboardButton={keyboardButton} typing={typing} /> : toolbar}
    </>
  );
}

const c = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, right: 0, backgroundColor: '#10151df2' },
  area: { position: 'absolute', top: 8, bottom: 8, left: 8, right: 8 },
  capsule: { width: buttonSize, borderRadius: buttonSize / 2, backgroundColor: '#19212de6', overflow: 'hidden' },
});

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Expired, type Guest, statusLabel, statusOf, titleOf } from '@/lib/pve';
import type { WorkspaceState } from '@/lib/workspace';
import { Resources, uptime } from './resources';
import { color, Icon, IconButton, styles as s } from './ui';

export function GuestDetails({ vm, workspace: w, back }: {
  vm: Guest; workspace: WorkspaceState; back: () => void;
}) {
  const { t } = useTranslation();
  const { client, logout, refreshing, busy } = w;
  const [ips, setIps] = useState<string[]>();
  const focused = useRef(false);
  const running = statusOf(vm) === 'running';
  const stopped = statusOf(vm) === 'stopped';
  const disabled = Boolean(busy) || (!running && !stopped);
  const canEnter = client.canEnter(vm);
  const consoleTint = canEnter ? color.text : color.bg;
  const actions = running ? (['shutdown', 'reboot', 'stop'] as const) : stopped ? (['start'] as const) : [];

  useFocusEffect(useCallback(() => {
    focused.current = true;
    let active = true;
    if (running && !refreshing && !busy) {
      client.addresses(vm).then(addresses => {
        if (active) setIps(addresses);
      }, err => {
        if (!active) return;
        if (err instanceof Expired) logout(err.problem);
        else setIps([]);
      });
    }
    if (!running) setIps(undefined);
    return () => { active = false; focused.current = false; };
  }, [client, logout, vm, running, refreshing, busy]));

  async function run(task: Parameters<WorkspaceState['run']>[1]) {
    const next = await w.run(vm, task);
    if (next && focused.current) router.push('/session');
  }

  return (
    <View style={s.fill}>
      <View style={[s.row, { paddingHorizontal: 6, height: 56 }]}>
        <IconButton label={t('back')} name="back" onPress={back} />
        <Text style={[s.name, { flex: 1 }]}>{t('details')}</Text>
        {refreshing ? <ActivityIndicator color={color.orange} style={{ width: 44 }} /> :
          <IconButton label={t('refreshDetails')} name="refresh" disabled={!!busy} onPress={() => w.inspect(vm)} />}
      </View>
      <ScrollView contentContainerStyle={d.content}>
        <View style={[s.row, { gap: 14, marginVertical: 8 }]}>
          <View style={d.icon}>
            <Icon name={vm.type} tint={vm.type === 'qemu' ? color.blue : color.orange} size={26} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.title} numberOfLines={2}>{titleOf(vm)}</Text>
            <Text style={s.small}>{vm.type === 'qemu' ? 'QEMU' : 'LXC'}  {vm.vmid}  ·  {t('node')} {vm.node}</Text>
          </View>
          <View style={[s.row, { gap: 6 }]}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? color.green : color.muted }} />
            <Text style={[s.hint, running && { color: color.green }]}>{statusLabel(t, vm)}</Text>
          </View>
        </View>
        {!!w.error && <Text accessibilityRole="alert" style={s.warning}>{w.error}</Text>}
        <Resources vm={vm} running={running} />
        <View style={[d.card, { gap: 13 }]}>
          <View style={s.row}>
            <Text style={s.hint}>{t('uptime')}</Text>
            <Text style={d.value}>{running ? uptime(t, vm.uptime) : '—'}</Text>
          </View>
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color.line }} />
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <Text style={s.hint}>{t('ip')}</Text>
            <Text selectable style={d.value}>{!running ? '—' : !ips ? t('loading') :
              ips.length ? ips.join('\n') : t('noIp')}</Text>
          </View>
        </View>
        {canEnter && <Pressable accessibilityRole="button" accessibilityLabel={t('enterContainer')} disabled={disabled}
          onPress={() => run('enter')} style={({ pressed }) => [d.connect, { marginTop: 6 }, (pressed || disabled) && s.dim]}>
          <Icon name="terminal" tint={color.bg} />
          <Text style={[s.name, { color: color.bg }]}>{t('enterContainer')}</Text>
        </Pressable>}
        <View style={[s.row, !canEnter && { marginTop: 6 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('openConsole')} disabled={disabled}
            onPress={() => run('console')} style={({ pressed }) => [d.connect, canEnter ? d.secondary : { flex: 1.7 }, (pressed || disabled) && s.dim]}>
            <Icon name="qemu" tint={consoleTint} />
            <Text style={[s.name, { color: consoleTint, flexShrink: 1, textAlign: 'center' }]}>{t('openConsole')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="SSH" disabled={disabled}
            onPress={() => run('ssh')} style={({ pressed }) => [d.connect, d.secondary, (pressed || disabled) && s.dim]}>
            <Icon name="terminal" tint={color.text} />
            <Text style={s.name}>SSH</Text>
          </Pressable>
        </View>
        {!!busy && <View style={s.row}><ActivityIndicator color={color.orange} /><Text style={[s.hint, { flex: 1 }]}>{busy}</Text></View>}
        {stopped && <Text style={s.small}>{t('stoppedHint')}</Text>}
        <Text style={[s.hint, { marginTop: 10 }]}>{t('power')}</Text>
        {actions.length ? <View style={[s.row, { alignItems: 'stretch' }]}>
          {actions.map(action => {
            const tint = action === 'stop' ? color.red : action === 'start' ? color.green : color.text;
            return <Pressable key={action} accessibilityRole="button" accessibilityLabel={t(`actions.${action}`)}
              disabled={disabled} onPress={() => run(action)} style={({ pressed }) => [d.action, (pressed || disabled) && s.dim]}>
              <Icon name={action} tint={tint} /><Text style={[s.label, { color: tint, textAlign: 'center' }]}>{t(`actions.${action}`)}</Text>
            </Pressable>;
          })}
        </View> : <Text style={s.hint}>{t('unsupported')}</Text>}
      </ScrollView>
    </View>
  );
}

const d = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28, gap: 14,
    width: '100%', maxWidth: 680, alignSelf: 'center' },
  card: { borderRadius: 16, backgroundColor: color.surface, padding: 16 },
  icon: { backgroundColor: color.raised, width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  value: { flex: 1, color: color.text, fontSize: 15, lineHeight: 21, textAlign: 'right' },
  connect: { minHeight: 54, backgroundColor: color.orange, borderRadius: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  secondary: { flex: 1, backgroundColor: color.raised },
  action: { flex: 1, minHeight: 76, backgroundColor: color.surface, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', gap: 7 },
});

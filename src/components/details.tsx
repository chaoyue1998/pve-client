import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Expired, type Guest, statusLabel, statusOf, titleOf } from '@/lib/pve';
import { actionNames, type WorkspaceState } from '@/lib/workspace';
import { Resources, uptime } from './resources';
import { color, Icon, IconButton, styles as s } from './ui';

export function GuestDetails({ vm, workspace: w, back }: {
  vm: Guest; workspace: WorkspaceState; back: () => void;
}) {
  const { client, logout, refreshing, busy } = w;
  const [ips, setIps] = useState<string[]>();
  const focused = useRef(false);
  const running = statusOf(vm) === 'running';
  const stopped = statusOf(vm) === 'stopped';
  const disabled = Boolean(busy) || (!running && !stopped);
  const actions = running ? (['shutdown', 'reboot', 'stop'] as const) : stopped ? (['start'] as const) : [];

  useFocusEffect(useCallback(() => {
    focused.current = true;
    let active = true;
    if (running && !refreshing && !busy) {
      client.addresses(vm).then(addresses => {
        if (active) setIps(addresses);
      }, err => {
        if (!active) return;
        if (err instanceof Expired) logout(err.message);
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
        <IconButton label="返回列表" name="back" onPress={back} />
        <Text style={[s.name, { flex: 1 }]}>实例详情</Text>
        {refreshing ? <ActivityIndicator color={color.orange} style={{ width: 44 }} /> :
          <IconButton label="刷新详情" name="refresh" disabled={!!busy} onPress={() => w.inspect(vm)} />}
      </View>
      <ScrollView contentContainerStyle={d.content}>
        <View style={[s.row, { gap: 14, marginVertical: 8 }]}>
          <View style={d.icon}>
            <Icon name={vm.type} tint={vm.type === 'qemu' ? color.blue : color.orange} size={26} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.title} numberOfLines={2}>{titleOf(vm)}</Text>
            <Text style={s.small}>{vm.type === 'qemu' ? 'QEMU' : 'LXC'}  {vm.vmid}  ·  节点 {vm.node}</Text>
          </View>
          <View style={[s.row, { gap: 6 }]}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? color.green : color.muted }} />
            <Text style={[s.hint, running && { color: color.green }]}>{statusLabel(vm)}</Text>
          </View>
        </View>
        {!!w.error && <Text accessibilityRole="alert" style={s.warning}>{w.error}</Text>}
        <Resources vm={vm} running={running} />
        <View style={[d.card, { gap: 13 }]}>
          <View style={s.row}>
            <Text style={s.hint}>运行时间</Text>
            <Text style={d.value}>{running ? uptime(vm.uptime) : '—'}</Text>
          </View>
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color.line }} />
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <Text style={s.hint}>IP 地址</Text>
            <Text selectable style={d.value}>{!running ? '—' : !ips ? '正在获取…' :
              ips.length ? ips.join('\n') : '未获取，可在 SSH 中手填'}</Text>
          </View>
        </View>
        <View style={[s.row, { marginTop: 6 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="连接控制台" disabled={disabled}
            onPress={() => run('console')} style={({ pressed }) => [d.connect, (pressed || disabled) && s.dim]}>
            <Icon name="qemu" tint={color.bg} />
            <Text style={[s.name, { color: color.bg }]}>连接控制台</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="SSH" disabled={disabled}
            onPress={() => run('ssh')} style={({ pressed }) => [d.ssh, (pressed || disabled) && s.dim]}>
            <Icon name="terminal" tint={color.text} />
            <Text style={s.name}>SSH</Text>
          </Pressable>
        </View>
        {!!busy && <View style={s.row}><ActivityIndicator color={color.orange} /><Text style={s.hint}>{busy}</Text></View>}
        {stopped && <Text style={s.small}>实例已停止，选择连接后将先询问是否启动。</Text>}
        <Text style={[s.hint, { marginTop: 10 }]}>电源管理</Text>
        {actions.length ? <View style={[s.row, { alignItems: 'stretch' }]}>
          {actions.map(action => {
            const tint = action === 'stop' ? color.red : action === 'start' ? color.green : color.text;
            return <Pressable key={action} accessibilityRole="button" accessibilityLabel={actionNames[action]}
              disabled={disabled} onPress={() => run(action)} style={({ pressed }) => [d.action, (pressed || disabled) && s.dim]}>
              <Icon name={action} tint={tint} /><Text style={[s.label, { color: tint }]}>{actionNames[action]}</Text>
            </Pressable>;
          })}
        </View> : <Text style={s.hint}>当前状态不支持操作，请刷新详情。</Text>}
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
  connect: { flex: 1.7, minHeight: 54, backgroundColor: color.orange, borderRadius: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  ssh: { flex: 1, minHeight: 54, borderRadius: 14, backgroundColor: color.raised,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  action: { flex: 1, minHeight: 76, backgroundColor: color.surface, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', gap: 7 },
});

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Expired, type Host, type HostAction, message, statusLabel, titleOf } from '@/lib/pve';
import { confirmAction } from '@/lib/trust';
import type { WorkspaceState } from '@/lib/workspace';
import { Resources, uptime } from './resources';
import { color, Field, Icon, IconButton, styles as s } from './ui';

const labels = { shutdown: '关闭宿主机', reboot: '重启宿主机' };
type Pending = { host: Host; action: HostAction };

function affected(host: Host) {
  return host.guests.map(vm => titleOf(vm) + ' (' + vm.vmid + ' · ' + statusLabel(vm) + ')').join('、');
}

export function Hosts({ client, logout }: Pick<WorkspaceState, 'client' | 'logout'>) {
  const [hosts, setHosts] = useState<Host[]>([]);
  const [expanded, setExpanded] = useState<string>();
  const [pending, setPending] = useState<Pending>();
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const active = useRef(false);
  const locked = useRef(false);

  const refresh = useCallback(async (request?: Pending, submit = false) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setNotice('');
    setError('');
    let sent = false;
    try {
      const nodes = await client.hosts();
      if (!active.current) return;
      setHosts(nodes);
      if (!request) return;
      const { action } = request;
      const host = nodes.find(n => n.node === request.host.node);
      if (!host || host.status !== 'online') throw new Error('宿主机已离线或状态未知，操作已取消。');
      if (!submit) {
        setName('');
        setPending({ host, action });
        return;
      }
      if (affected(host) !== affected(request.host)) {
        throw new Error('受影响的实例已变化，请重新核对后再操作。');
      }
      const confirm = await confirmAction(labels[action] + ' ' + host.node + '？',
        '这会影响整台物理服务器。PVE 将处理该节点上的实例，当前连接可能中断。' +
        (action === 'shutdown' ? '关机后需通过其他方式开机。' : ''),
        '确认' + labels[action], true);
      setPending(undefined);
      if (!confirm || !active.current) return;
      sent = true;
      await client.hostPower(host.node, action);
      if (!active.current) return;
      setExpanded(undefined);
      setNotice(action === 'shutdown' ? '关机请求已提交' : '重启请求已提交');
    } catch (err) {
      if (!active.current) return;
      setPending(undefined);
      if (err instanceof Expired) logout(err.message);
      else setError(message(err) + (sent ? ' 请先核实节点状态，勿重复提交。' : ''));
    } finally {
      locked.current = false;
      if (active.current) setBusy(false);
    }
  }, [client, logout]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    void refresh();
    return () => { active.current = false; };
  }, [refresh]));

  const allowed = !!pending && name === pending.host.node && !busy;
  return (
    <SafeAreaView style={s.fill}>
      <View style={[s.row, { paddingHorizontal: 6, minHeight: 56 }]}>
        <IconButton name="back" label="返回列表" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <Text style={[s.name, { flex: 1 }]}>宿主机</Text>
        {busy ? <ActivityIndicator color={color.orange} style={{ width: 44 }} /> :
          <IconButton name="refresh" label="刷新宿主机" onPress={() => refresh()} />}
      </View>
      <ScrollView contentContainerStyle={h.content}>
        <Text style={s.hint}>{client.username}  ·  {client.origin.slice(8)}</Text>
        {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}</Text>}
        {!!notice && <View style={{ gap: 5 }}>
          <Text accessibilityRole="alert" style={[s.name, { color: color.green }]}>{notice}</Text>
          <Text style={s.hint}>请稍后刷新核实结果。如果管理节点离线，当前连接将不可用。</Text>
        </View>}
        {!hosts.length && !busy && !error && <Text style={s.hint}>当前账号没有可见节点。</Text>}
        {hosts.map(host => {
          const open = expanded === host.node;
          const online = host.status === 'online';
          return (
            <View key={host.node} style={[h.card, open && { borderColor: color.orange }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={host.node} accessibilityState={{ expanded: open }}
                disabled={busy} onPress={() => {
                  setExpanded(open ? undefined : host.node);
                  if (!open) void refresh();
                }} style={[s.row, { minHeight: 74 }]}>
                <Icon name="server" size={25} tint={color.orange} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.name}>{host.node}</Text>
                  <Text style={s.small}>{online ? '运行时间  ' + uptime(host.uptime) : '暂不可操作'}</Text>
                </View>
                <Text style={[s.hint, online && { color: color.green }]}>
                  {online ? '在线' : host.status === 'offline' ? '离线' : '状态未知'}
                </Text>
                <Icon name={open ? 'close' : 'forward'} size={16} />
              </Pressable>
              {open && online && <View style={{ gap: 14, paddingBottom: 16 }}>
                <Resources vm={host} running />
                <Text style={s.label}>运行中及其他未停止的实例</Text>
                <Text style={s.hint}>{affected(host) || '当前账号未发现未停止的实例'}</Text>
                <Text style={s.warning}>操作将影响整台宿主机，包括此账号不可见的实例。</Text>
                <View style={s.row}>
                  {(['reboot', 'shutdown'] as const).map(action => (
                    <Pressable key={action} accessibilityRole="button" accessibilityLabel={labels[action]} disabled={busy}
                      style={({ pressed }) => [h.button, (busy || pressed) && s.dim]}
                      onPress={() => refresh({ host, action })}>
                      <Icon name={action} tint={color.red} size={18} />
                      <Text style={[s.label, { color: color.red }]}>{labels[action]}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>}
            </View>
          );
        })}
      </ScrollView>
      <Modal visible={!!pending} transparent animationType="fade" onRequestClose={() => { if (!busy) setPending(undefined); }}>
        <KeyboardAvoidingView behavior="padding" style={h.overlay}>
          {pending && <ScrollView keyboardShouldPersistTaps="handled" style={h.dialog}
            contentContainerStyle={{ padding: 22, gap: 14 }}>
            <Text style={s.name}>{labels[pending.action]} {pending.host.node}</Text>
            <Text style={s.hint}>可见的未停止实例共 {pending.host.guests.length} 个。操作将交给 PVE 执行，管理连接可能中断。</Text>
            {!!pending.host.guests.length && <Text style={s.warning}>{affected(pending.host)}</Text>}
            <Field icon="server" label={'请输入节点名 ' + pending.host.node + ' 确认'} testID="host-confirm"
              editable={!busy} value={name} onChangeText={setName} placeholder="节点名" autoComplete="off"
              keyboardType={process.env.EXPO_OS === 'ios' ? 'ascii-capable' : 'default'} />
            <View style={s.row}>
              <Pressable accessibilityRole="button" accessibilityLabel="取消" style={h.button}
                disabled={busy} onPress={() => setPending(undefined)}><Text style={s.label}>取消</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="继续" disabled={!allowed}
                onPress={() => { Keyboard.dismiss(); if (allowed) void refresh(pending, true); }}
                style={[h.button, { backgroundColor: color.red }, !allowed && s.dim]}>
                <Text style={[s.name, { color: color.bg }]}>继续</Text>
              </Pressable>
            </View>
          </ScrollView>}
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const h = StyleSheet.create({
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 14, padding: 18 },
  card: { borderRadius: 16, borderWidth: 1, borderColor: color.line, paddingHorizontal: 14 },
  button: { flex: 1, minHeight: 48, backgroundColor: color.raised, borderRadius: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000a', padding: 20 },
  dialog: { width: '100%', maxWidth: 450, flexGrow: 0, borderRadius: 22, backgroundColor: color.bg },
});

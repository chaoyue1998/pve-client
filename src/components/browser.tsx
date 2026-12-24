import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput,
  View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Guest, statusLabel, statusOf, titleOf } from '@/lib/pve';
import type { Target, WorkspaceState as Workspace } from '@/lib/workspace';
import { Console } from './console';
import { GuestDetails } from './details';
import { Ssh } from './ssh';
import { color, Icon, IconButton, styles as s } from './ui';

const types = { all: '全部', qemu: '虚拟机', lxc: '容器' } as const;
type Filter = keyof typeof types;

function Inventory({ workspace: w, selected, onSelect }: {
  workspace: Workspace; selected?: Guest; onSelect: (vm: Guest) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const rows = w.guests.filter(vm => (filter === 'all' || filter === vm.type) &&
    [titleOf(vm), vm.node, String(vm.vmid)].some(field => field.toLowerCase().includes(query.trim().toLowerCase())));
  const busy = Boolean(w.busy);

  function row(vm: Guest) {
    const name = titleOf(vm);
    const running = statusOf(vm) === 'running';
    const status = statusLabel(vm);
    const active = selected?.vmid === vm.vmid;
    return (
      <View style={[b.card, s.row, { gap: 0 }, active && { borderColor: color.orange }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityHint={'查看实例详情，' + status}
          disabled={busy} onPress={() => onSelect(vm)}
          style={({ pressed }) => [s.row, { flex: 1, paddingVertical: 16, paddingLeft: 13 }, pressed && s.dim]}>
          <View style={b.device}><Icon name={vm.type} tint={vm.type === 'qemu' ? color.blue : color.orange} /></View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={s.name} numberOfLines={1}>{name}</Text>
            <Text numberOfLines={1} style={s.small}>{vm.type === 'qemu' ? 'VM' : 'CT'} {vm.vmid}  ·  {vm.node}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityLabel={status} accessibilityHint={'查看 ' + name + ' 详情'}
          disabled={busy} onPress={() => onSelect(vm)}
          style={[s.row, { gap: 5, alignSelf: 'stretch', paddingLeft: 8, paddingRight: 12 }]}>
          <View style={[b.dot, { backgroundColor: running ? color.green : color.muted }]} />
          <Text style={[s.small, running && { color: color.green }]}>{status}</Text>
          <Icon name="forward" size={15} tint={color.muted} />
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 8 }}>
      <View style={[s.row, { gap: 0, paddingBottom: 16 }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.title}>实例</Text>
          <Text style={s.small} numberOfLines={1}>{w.client.username}  ·  {w.client.origin.slice(8)}</Text>
        </View>
        {!selected && <Pressable accessibilityRole="button" accessibilityLabel="宿主机" disabled={busy}
          onPress={() => router.push('/hosts')}
          style={({ pressed }) => [s.row, { minHeight: 44, paddingHorizontal: 8, gap: 5 }, pressed && s.dim]}>
          <Icon name="server" tint={color.orange} size={17} />
          <Text style={[s.label, { color: color.orange }]}>宿主机</Text>
        </Pressable>}
        <IconButton label="刷新" name="refresh" onPress={() => w.refresh()} disabled={busy || w.refreshing} />
        <IconButton label="退出登录" name="logout" onPress={() => w.logout()} disabled={busy} />
      </View>
      <View style={[s.input, { marginBottom: 14 }]}>
        <Icon name="search" size={18} />
        <TextInput accessibilityLabel="搜索实例" placeholder="名称、编号或节点" placeholderTextColor={color.muted}
          value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
          style={[s.textInput, { minHeight: 43, fontSize: 15 }]} />
        {!!query && <IconButton name="close" label="清空搜索" onPress={() => setQuery('')} />}
      </View>
      <View style={[s.row, { gap: 6, paddingBottom: 14 }]}>
        {(Object.keys(types) as Filter[]).map(type => {
          const active = filter === type;
          const total = type === 'all' ? w.guests.length : w.guests.filter(vm => vm.type === type).length;
          return <Pressable key={type} accessibilityRole="button" accessibilityState={{ selected: active }}
            onPress={() => setFilter(type)} style={[b.filter, active && { backgroundColor: color.raised }]}>
            <Text style={[s.hint, active && { color: color.orange, fontWeight: '600' }]}>{types[type]} {total}</Text>
          </Pressable>;
        })}
      </View>
      {!selected && !!w.error && <Text accessibilityRole="alert" style={[s.warning, { paddingBottom: 14 }]}>{w.error}</Text>}
      {!selected && busy && <View style={[s.row, { paddingBottom: 14 }]}>
        <ActivityIndicator color={color.orange} /><Text style={[s.hint, { flex: 1 }]}>{w.busy}</Text>
      </View>}
      <FlatList data={rows} renderItem={({ item }) => row(item)} keyExtractor={vm => String(vm.vmid)}
        onRefresh={() => w.refresh()} refreshing={w.refreshing} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, gap: 10, paddingBottom: 24 }}
        ListEmptyComponent={w.refreshing ? undefined : (
          <View style={s.center}>
            <Icon name="server" size={34} />
            <Text style={s.hint}>{w.guests.length ? '没有匹配的实例' : w.error ? '未能获取实例' : '此账号暂无可见的虚拟机或容器'}</Text>
            <Pressable onPress={() => { setFilter('all'); setQuery(''); void w.refresh(); }}>
              <Text style={[s.label, { color: color.orange, padding: 12 }]}>重新加载</Text>
            </Pressable>
          </View>
        )} />
    </View>
  );
}

function Overview({ guests }: { guests: Guest[] }) {
  const running = guests.filter(vm => statusOf(vm) === 'running');
  const nodes = new Set(guests.map(vm => vm.node)).size;
  return (
    <View style={s.center}>
      <Image source={require('../../assets/pve-mark.png')} style={{ width: 150, height: 150, marginBottom: -22 }} />
      <Text style={s.title}>选择一个实例</Text>
      <Text style={s.hint}>查看实例详情，连接控制台、使用 SSH 或管理电源</Text>
      <View style={[s.row, { marginTop: 16, gap: 28 }]}>
        {[[nodes, '节点'], [guests.length, '实例'], [running.length, '运行中']].map(([count, title]) =>
          <View key={title} style={{ alignItems: 'center', gap: 4 }}>
            <Text style={s.title}>{count}</Text><Text style={s.hint}>{title}</Text>
          </View>)}
      </View>
    </View>
  );
}

export function Browser({ workspace, detail, target }: {
  workspace: Workspace; detail?: Guest; target?: Target;
}) {
  const { width, height } = useWindowDimensions();
  const wide = width >= 760 && height >= 510;
  const [full, setFull] = useState(false);
  const [connected, setConnected] = useState(false);
  const selected = target?.vm ?? detail;
  const split = wide && (!target || !full);
  const close = () => router.canGoBack() ? router.back() : router.replace('/');
  function select(vm: Guest) {
    workspace.select(vm.vmid);
    void workspace.inspect(vm);
    if (target) close();
    else if (!detail) router.push('/details');
  }
  const Viewport = target?.mode === 'ssh' ? Ssh : Console;
  return (
    <SafeAreaView style={s.fill}>
      <View style={{ flexDirection: 'row', flex: 1 }}>
        <View style={{ display: split || !selected ? 'flex' : 'none', width: split ? Math.min(380, width * 0.43) : '100%',
          borderRightWidth: split ? 1 : 0, borderColor: color.line }}>
          <Inventory workspace={workspace} selected={selected} onSelect={select} />
        </View>
        {target ? (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            <View style={[s.row, { paddingHorizontal: 6, minHeight: height < 500 ? 44 : 55 }]}>
              <IconButton name="back" label="断开连接" onPress={close} />
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>{titleOf(target.vm)}</Text>
                <Text style={s.small}>{target.mode === 'ssh' ? 'SSH' : 'noVNC'}  ·  {target.vm.node} / {target.vm.vmid}</Text>
              </View>
              {connected && <Text style={[s.small, { color: color.green, paddingRight: 8 }]}>已连接</Text>}
              {wide && <IconButton label={full ? '显示列表' : '全屏'} name={full ? 'collapse' : 'expand'}
                onPress={() => setFull(!full)} />}
            </View>
            <Viewport key={target.mode + target.vm.vmid} vm={target.vm} client={workspace.client}
              onConnected={setConnected} onExpired={workspace.logout} />
          </KeyboardAvoidingView>
        ) : detail ? (
          <GuestDetails key={detail.vmid} vm={detail} workspace={workspace} back={close} />
        ) : wide && <Overview guests={workspace.guests} />}
      </View>
    </SafeAreaView>
  );
}

export type ConnectionProps = {
  vm: Guest; client: Workspace['client'];
  onConnected: (connected: boolean) => void; onExpired: Workspace['logout'];
};

const b = StyleSheet.create({
  card: { borderWidth: 1, borderColor: color.line, borderRadius: 16, backgroundColor: color.surface },
  device: { backgroundColor: color.raised, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  filter: { alignItems: 'center', justifyContent: 'center', flex: 1, borderRadius: 10, paddingVertical: 10 },
});

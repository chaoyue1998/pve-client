import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput,
  View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Guest, statusLabel, statusOf, titleOf } from '@/lib/pve';
import { useConnectionStatus, type Target, type WorkspaceState as Workspace } from '@/lib/workspace';
import { Console } from './console';
import { GuestDetails } from './details';
import { Settings } from './settings';
import { Ssh } from './ssh';
import { color, Icon, IconButton, styles as s } from './ui';

const types = ['all', 'qemu', 'lxc'] as const;
type Filter = typeof types[number];

function Inventory({ workspace: w, selected, onSelect }: {
  workspace: Workspace; selected?: Guest; onSelect: (vm: Guest) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const searching = query !== null;
  const term = query?.trim().toLowerCase();
  const rows = w.guests.filter(vm => (filter === 'all' || filter === vm.type) &&
    (!term || [titleOf(vm), vm.node, String(vm.vmid)].some(field => field.toLowerCase().includes(term))));
  const busy = Boolean(w.busy);

  function toggleSearch() {
    if (searching) Keyboard.dismiss();
    setQuery(searching ? null : '');
  }

  function row(vm: Guest) {
    const name = titleOf(vm);
    const running = statusOf(vm) === 'running';
    const status = statusLabel(t, vm);
    const active = selected?.vmid === vm.vmid;
    return (
      <View style={[b.card, s.row, { gap: 0 }, active && { borderColor: color.orange }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityHint={t('detailsHint', { status })}
          disabled={busy} onPress={() => onSelect(vm)}
          style={({ pressed }) => [s.row, { flex: 1, paddingVertical: 16, paddingLeft: 13 }, pressed && s.dim]}>
          <View style={b.device}><Icon name={vm.type} tint={vm.type === 'qemu' ? color.blue : color.orange} /></View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={s.name} numberOfLines={1}>{name}</Text>
            <Text numberOfLines={1} style={s.small}>{vm.type === 'qemu' ? 'VM' : 'CT'} {vm.vmid}  ·  {vm.node}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityLabel={status} accessibilityHint={t('viewDetails', { name })}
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
      <View style={[s.row, { gap: 0 }]}>
        {searching ? (
          <View style={[s.input, { flex: 1, height: 44 }]}>
            <TextInput autoFocus accessibilityLabel={t('search')} placeholder={t('searchHint')} placeholderTextColor={color.muted}
              value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
              style={[s.textInput, { minHeight: 0, paddingVertical: 6, fontSize: 15 }]} />
            {!!query && <IconButton name="close" label={t('clearSearch')} onPress={() => setQuery('')} />}
          </View>
        ) : (
          <Text style={[s.title, { flex: 1, fontSize: 24 }]}>{t('instances')}</Text>
        )}
        <IconButton name="search" label={t(searching ? 'closeSearch' : 'search')} onPress={toggleSearch}
          tint={searching ? color.orange : undefined} />
        <Settings compact disabled={busy} onSignOut={w.signOut} />
      </View>
      <View style={[s.row, { marginBottom: 8, minHeight: 36 }]}>
        <Text style={[s.small, { flex: 1 }]} numberOfLines={1}>
          {w.client.username}  ·  {w.client.origin.slice(8)}
        </Text>
        {!selected && <Pressable accessibilityRole="button" accessibilityLabel={t('hosts')} disabled={busy}
          onPress={() => router.push('/hosts')}
          style={({ pressed }) => [s.row, { minHeight: 44, paddingHorizontal: 8, gap: 5 }, pressed && s.dim]}>
          <Icon name="server" tint={color.orange} size={17} />
          <Text style={[s.label, { color: color.orange }]}>{t('hosts')}</Text>
        </Pressable>}
      </View>
      <View style={[s.row, { gap: 6, paddingBottom: 14 }]}>
        {types.map(type => {
          const active = filter === type;
          const total = type === 'all' ? w.guests.length : w.guests.filter(vm => vm.type === type).length;
          return <Pressable key={type} accessibilityRole="button" accessibilityState={{ selected: active }}
            onPress={() => setFilter(type)} style={[b.filter, active && { backgroundColor: color.raised }]}>
            <Text style={[s.hint, { textAlign: 'center' }, active && { color: color.orange, fontWeight: '600' }]}>{t(`filters.${type}`)} {total}</Text>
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
            <Text style={s.hint}>{w.guests.length ? t('noMatch') : w.error ? t('loadFailed') : t('empty')}</Text>
            <Pressable onPress={() => {
              setFilter('all');
              if (query) setQuery('');
              void w.refresh();
            }}>
              <Text style={[s.label, { color: color.orange, padding: 12 }]}>{t('reload')}</Text>
            </Pressable>
          </View>
        )} />
    </View>
  );
}

function Overview({ guests }: { guests: Guest[] }) {
  const { t } = useTranslation();
  const running = guests.filter(vm => statusOf(vm) === 'running');
  const nodes = new Set(guests.map(vm => vm.node)).size;
  return (
    <View style={s.center}>
      <Image source={require('../../assets/pve-mark.png')} style={{ width: 150, height: 150, marginBottom: -22 }} />
      <Text style={s.title}>{t('select')}</Text>
      <Text style={s.hint}>{t('overview')}</Text>
      <View style={[s.row, { marginTop: 16, gap: 28 }]}>
        {[[nodes, t('nodes')], [guests.length, t('instances')], [running.length, t('running')]].map(([count, title]) =>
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
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const wide = width >= 760 && height >= 510;
  const [full, setFull] = useState(false);
  const [connected, setConnected] = useConnectionStatus();
  const selected = target?.vm ?? detail;
  const close = () => router.canGoBack() ? router.back() : router.replace('/');
  function select(vm: Guest) {
    workspace.select(vm.vmid);
    void workspace.inspect(vm);
    if (target) close();
    else if (!detail) router.push('/details');
  }
  const header = target && (
    <View style={[s.row, { paddingHorizontal: 6, minHeight: height < 500 ? 44 : 55 }]}>
      <IconButton name="back" label={t('backToDetails')} onPress={close} />
      <View style={{ flex: 1 }}>
        <Text style={s.name} numberOfLines={1}>{titleOf(target.vm)}</Text>
        <Text style={s.small}>{target.mode === 'ssh' ? 'SSH' : 'noVNC'}  ·  {target.vm.node} / {target.vm.vmid}</Text>
      </View>
      {connected && <Pressable accessibilityRole="button" onPress={close}
        style={({ pressed }) => [s.row, { minHeight: 44, paddingHorizontal: 8 }, pressed && s.dim]}>
        <Text style={[s.label, { color: color.red }]}>{t('disconnectShort')}</Text>
      </Pressable>}
      {(wide || target.mode === 'console') && <IconButton
        label={full ? t(wide ? 'showList' : 'exitFullscreen') : t('fullscreen')} name={full ? 'collapse' : 'expand'}
        onPress={() => setFull(!full)} />}
    </View>
  );
  return (
    <SafeAreaView style={s.fill}>
      <View style={{ flexDirection: 'row', flex: 1 }}>
        {(wide || !selected) && <View style={{ display: full ? 'none' : 'flex',
          width: wide ? Math.min(380, width * 0.43) : '100%', borderRightWidth: wide ? 1 : 0, borderColor: color.line }}>
          <Inventory workspace={workspace} selected={selected} onSelect={select} />
        </View>}
        {target ? (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding"
            enabled={process.env.EXPO_OS !== 'android' || target.mode !== 'ssh' || !connected}>
            {target.mode === 'ssh' ? <>
              {header}
              <Ssh key={target.vm.vmid} vm={target.vm} client={workspace.client}
                onConnected={setConnected} onExpired={workspace.logout} />
            </> : (
              <Console key={target.vm.vmid} vm={target.vm} client={workspace.client} full={full} header={header}
                onConnected={setConnected} onExpired={workspace.logout} />
            )}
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

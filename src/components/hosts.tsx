import { router, useFocusEffect } from 'expo-router';
import type { TFunction } from 'i18next';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppError, Expired, type Host, type HostAction, message, type Problem, problemOf, statusLabel, statusOf, titleOf } from '@/lib/pve';
import { confirmAction } from '@/lib/trust';
import type { WorkspaceState } from '@/lib/workspace';
import { Resources, uptime } from './resources';
import { color, Field, Icon, IconButton, styles as s } from './ui';

type Pending = { host: Host; action: HostAction };

function affected(t: TFunction, host: Host) {
  return host.guests.map(vm => titleOf(vm) + ' (' + vm.vmid + ' · ' + statusLabel(t, vm) + ')').join(t('separator'));
}

export function Hosts({ client, logout, openShell }: Pick<WorkspaceState, 'client' | 'logout' | 'openShell'>) {
  const { t } = useTranslation();
  const [hosts, setHosts] = useState<Host[]>([]);
  const [expanded, setExpanded] = useState<string>();
  const [pending, setPending] = useState<Pending>();
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<HostAction>();
  const [error, setError] = useState<{ problem: Problem; sent: boolean }>();
  const [busy, setBusy] = useState(true);
  const active = useRef(false);
  const locked = useRef(false);

  const refresh = useCallback(async (request?: Pending, submit = false) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setNotice(undefined);
    setError(undefined);
    let sent = false;
    try {
      const nodes = await client.hosts();
      if (!active.current) return;
      setHosts(nodes);
      if (!request) return;
      const { action } = request;
      const host = nodes.find(n => n.node === request.host.node);
      if (!host || host.status !== 'online') throw new AppError('hostOffline');
      if (!submit) {
        setName('');
        setPending({ host, action });
        return;
      }
      const previous = request.host.guests;
      if (host.guests.length !== previous.length || host.guests.some((vm, i) =>
        vm.vmid !== previous[i].vmid || titleOf(vm) !== titleOf(previous[i]) || statusOf(vm) !== statusOf(previous[i]))) {
        throw new AppError('affectedChanged');
      }
      const title = t('question', { action: t(`hostActions.${action}`), name: host.node });
      const confirm = await confirmAction(title,
        t('hostWarning') + (action === 'shutdown' ? '\n' + t('shutdownWarning') : ''),
        t(`confirmHost.${action}`), true);
      setPending(undefined);
      if (!confirm || !active.current) return;
      sent = true;
      await client.hostPower(host.node, action);
      if (!active.current) return;
      setExpanded(undefined);
      setNotice(action);
    } catch (err) {
      if (!active.current) return;
      setPending(undefined);
      if (err instanceof Expired) logout(err.problem);
      else setError({ problem: problemOf(err), sent });
    } finally {
      locked.current = false;
      if (active.current) setBusy(false);
    }
  }, [client, logout, t]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    void refresh();
    return () => { active.current = false; };
  }, [refresh]));

  const allowed = !!pending && name === pending.host.node && !busy;
  return (
    <SafeAreaView style={s.fill}>
      <View style={[s.row, { paddingHorizontal: 6, minHeight: 56 }]}>
        <IconButton name="back" label={t('back')} onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <Text style={[s.name, { flex: 1 }]}>{t('hosts')}</Text>
        {busy ? <ActivityIndicator color={color.orange} style={{ width: 44 }} /> :
          <IconButton name="refresh" label={t('refreshHosts')} onPress={() => refresh()} />}
      </View>
      <ScrollView contentContainerStyle={h.content}>
        <Text style={s.hint}>{client.username}  ·  {client.origin.slice(8)}</Text>
        {!!error && <Text accessibilityRole="alert" style={s.warning}>{message(t, error.problem)}{error.sent ? ' ' + t('checkNode') : ''}</Text>}
        {!!notice && <View style={{ gap: 5 }}>
          <Text accessibilityRole="alert" style={[s.name, { color: color.green }]}>{t(notice === 'shutdown' ? 'shutdownSent' : 'rebootSent')}</Text>
          <Text style={s.hint}>{t('checkResult')}</Text>
        </View>}
        {!hosts.length && !busy && !error && <Text style={s.hint}>{t('noHosts')}</Text>}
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
                  <Text style={s.small}>{online ? t('uptime') + '  ' + uptime(t, host.uptime) : t('unavailable')}</Text>
                </View>
                <Text style={[s.hint, online && { color: color.green }]}>
                  {online ? t('online') : host.status === 'offline' ? t('offline') : t('unknownStatus')}
                </Text>
                <Icon name={open ? 'close' : 'forward'} size={16} />
              </Pressable>
              {open && online && <View style={{ gap: 14, paddingBottom: 16 }}>
                <Resources vm={host} running />
                <Pressable accessibilityRole="button" accessibilityLabel={t('nodeShell')} disabled={busy}
                  onPress={() => { openShell(host.node); router.push('/session'); }}
                  style={({ pressed }) => [h.button, { flex: 0 }, (pressed || busy) && s.dim]}>
                  <Icon name="terminal" tint={color.orange} />
                  <Text style={[s.label, { color: color.orange }]}>{t('nodeShell')}</Text>
                </Pressable>
                <Text style={s.label}>{t('affected')}</Text>
                <Text style={s.hint}>{affected(t, host) || t('noneAffected')}</Text>
                <Text style={s.warning}>{t('allAffected')}</Text>
                <View style={s.row}>
                  {(['reboot', 'shutdown'] as const).map(action => (
                    <Pressable key={action} accessibilityRole="button" accessibilityLabel={t(`hostActions.${action}`)} disabled={busy}
                      style={({ pressed }) => [h.button, (busy || pressed) && s.dim]}
                      onPress={() => refresh({ host, action })}>
                      <Icon name={action} tint={color.red} size={18} />
                      <Text style={[s.label, { color: color.red, flexShrink: 1, textAlign: 'center' }]}>{t(`hostActions.${action}`)}</Text>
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
            <Text style={s.name}>{t(`hostActions.${pending.action}`)} {pending.host.node}</Text>
            <Text style={s.hint}>{t('impact', { n: pending.host.guests.length })}</Text>
            {!!pending.host.guests.length && <Text style={s.warning}>{affected(t, pending.host)}</Text>}
            <Field icon="server" label={t('enterNode', { name: pending.host.node })} testID="host-confirm"
              editable={!busy} value={name} onChangeText={setName} placeholder={t('nodeName')} autoComplete="off"
              keyboardType={process.env.EXPO_OS === 'ios' ? 'ascii-capable' : 'default'} />
            <View style={s.row}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('cancel')} style={h.button}
                disabled={busy} onPress={() => setPending(undefined)}><Text style={s.label}>{t('cancel')}</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={t('continue')} disabled={!allowed}
                onPress={() => { Keyboard.dismiss(); if (allowed) void refresh(pending, true); }}
                style={[h.button, { backgroundColor: color.red }, !allowed && s.dim]}>
                <Text style={[s.name, { color: color.bg }]}>{t('continue')}</Text>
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

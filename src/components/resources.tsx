import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import type { Guest } from '@/lib/pve';
import { color, styles as s } from './ui';

function memory(bytes?: number) {
  if (bytes == null || bytes < 0) return '—';
  const gib = bytes / 1024 ** 3;
  return gib >= 1 ? Number(gib.toFixed(1)) + ' GiB' : Math.round(gib * 1024) + ' MiB';
}

export function uptime(t: TFunction, seconds?: number) {
  if (seconds == null || seconds <= 0) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  if (days) return t('daysHours', { d: days, h: hours });
  if (hours) return t('hoursMinutes', { h: hours, m: minutes });
  return minutes ? t('minutes', { m: minutes }) : t('underMinute');
}

function Meter({ label, value, note, tint }: { label: string; value?: number; note: string; tint: string }) {
  const percent = value == null ? undefined : Math.round(Math.max(0, Math.min(1, value)) * 1000) / 10;
  return (
    <View style={{ flex: 1, gap: 9, borderRadius: 16, backgroundColor: color.surface, padding: 16 }}>
      <Text style={s.hint}>{label}</Text>
      <Text style={s.title}>{percent == null ? '—' : percent + '%'}</Text>
      <View style={{ backgroundColor: color.line, height: 5, borderRadius: 3 }}>
        <View style={{ backgroundColor: tint, width: `${percent ?? 0}%`, height: 5, borderRadius: 3 }} />
      </View>
      <Text style={s.small}>{note}</Text>
    </View>
  );
}

export function Resources({ vm, running }: {
  vm: Pick<Guest, 'cpu' | 'maxcpu' | 'mem' | 'maxmem'>; running: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={[s.row, { alignItems: 'stretch' }]}>
      <Meter label="CPU" value={running ? vm.cpu : undefined} tint={color.orange}
        note={vm.maxcpu ? t('cores', { count: vm.maxcpu }) : '—'} />
      <Meter label={t('memory')} value={running && vm.maxmem && vm.mem != null ? vm.mem / vm.maxmem : undefined}
        note={running ? memory(vm.mem) + ' / ' + memory(vm.maxmem) : memory(vm.maxmem)} tint={color.blue} />
    </View>
  );
}

import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { Expired, type Guest, message, Pve, statusOf, titleOf, type Action } from './pve';
import { confirmAction } from './trust';

export type Target = { vm: Guest; mode: 'console' | 'ssh' };
type Task = Action | Target['mode'];
export const actionNames = { start: '启动', shutdown: '关机', reboot: '重启', stop: '强制停止' };
const operation = {
  ...actionNames, console: '正在连接控制台', ssh: '正在读取状态',
};

function useWorkspaceState(client: Pve, logout: (notice?: string) => void) {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [refreshing, setRefreshing] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [target, setTarget] = useState<Target>();
  const [selectedId, select] = useState<number>();
  const selected = guests.find(vm => vm.vmid === selectedId);
  const pending = useRef<AbortController | null>(null);
  const refreshId = useRef(0);

  const report = useCallback((err: unknown) => {
    if (err instanceof Expired) logout(err.message);
    else setError(message(err));
  }, [logout]);

  const fetchGuests = useCallback(() => {
    if (pending.current) return;
    const id = ++refreshId.current;
    return client.guests().then(rows => {
      if (id === refreshId.current) {
        setGuests(rows);
        setError('');
      }
    }, err => {
      if (id === refreshId.current) report(err);
    }).finally(() => {
      if (id === refreshId.current) setRefreshing(false);
    });
  }, [client, report]);

  function refresh() {
    if (pending.current) return;
    setRefreshing(true);
    return fetchGuests();
  }

  useEffect(() => {
    void fetchGuests();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void fetchGuests();
    });
    return () => {
      sub.remove();
      refreshId.current = -1;
      pending.current?.abort();
    };
  }, [fetchGuests]);

  const update = useCallback((item: Guest) => {
    setGuests(list => list.map(g => g.vmid === item.vmid ? item : g));
  }, []);

  const inspect = useCallback(async (vm: Guest) => {
    if (pending.current) return;
    const id = ++refreshId.current;
    setRefreshing(true);
    setError('');
    try {
      const fresh = await client.current(vm);
      if (id === refreshId.current) update(fresh);
    } catch (err) {
      if (id === refreshId.current) report(err);
    } finally {
      if (id === refreshId.current) setRefreshing(false);
    }
  }, [client, report, update]);

  async function run(vm: Guest, task: Task) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    refreshId.current++;
    setRefreshing(false);
    setError('');
    const name = titleOf(vm);
    setBusy(name + ' · ' + operation[task]);
    const { signal } = controller;
    try {
      let item = await client.current(vm);
      if (signal.aborted) return;
      update(item);
      const status = statusOf(item);
      if (status !== 'running' && status !== 'stopped') throw new Error('实例状态暂不支持此操作，请刷新。');
      if (task === 'console' || task === 'ssh') {
        if (status === 'stopped') {
          if (!await confirmAction('启动 ' + name + '？', '实例已停止，启动成功后会自动打开连接。', '启动并连接') || signal.aborted) return;
          setBusy('正在启动 ' + name);
          item = await client.power(item, 'start', signal);
          if (signal.aborted) return;
          update(item);
        }
        const next = { vm: item, mode: task };
        setTarget(next);
        return next;
      }
      if ((task === 'start') !== (status === 'stopped')) {
        throw new Error('实例状态已改变，请重新选择操作。');
      }
      const label = actionNames[task];
      const tip = task === 'stop' ? '强制停止相当于断电，未保存的数据可能丢失。'
        : task === 'start' ? '启动后将继续停留在实例详情。' : '当前会话会断开，请先保存工作。';
      if (!await confirmAction(label + ' ' + name + '？', tip, '确认' + label, task !== 'start') || signal.aborted) return;
      item = await client.power(item, task, signal);
      if (!signal.aborted) update(item);
    } catch (e) {
      if (!signal.aborted) report(e);
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy('');
    }
  }

  return { client, logout, guests, refreshing, refresh, busy, error, run, target, selected, select, inspect };
}

const Auth = createContext<{
  login: (client: Pve) => void; notice?: string;
} | null>(null);
const Workspace = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export const useAuth = () => use(Auth)!;
export const useWorkspace = () => use(Workspace);
export type WorkspaceState = NonNullable<ReturnType<typeof useWorkspace>>;

function Connected({ children, client, logout }: {
  children: ReactNode; client: Pve; logout: (notice?: string) => void;
}) {
  const state = useWorkspaceState(client, logout);
  return <Workspace value={state}>{children}</Workspace>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [client, login] = useState<Pve>();
  const [notice, setNotice] = useState<string>();
  const logout = useCallback((reason?: string) => {
    login(undefined);
    setNotice(reason);
  }, []);
  return (
    <Auth value={{ login, notice }}>
      {client ? <Connected client={client} logout={logout}>{children}</Connected> : children}
    </Auth>
  );
}

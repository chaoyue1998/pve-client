import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AppState } from 'react-native';

import { AppError, Expired, type Guest, message, type Problem, problemOf, Pve, statusOf, titleOf, type Action } from './pve';
import { confirmAction, forgetPassword } from './trust';

export type Target = { vm: Guest; mode: 'console' | 'ssh' };
type Task = Action | Target['mode'] | 'enter';

function useWorkspaceState(client: Pve, logout: (notice?: Problem) => void) {
  const { t } = useTranslation();
  const [guests, setGuests] = useState<Guest[]>([]);
  const [refreshing, setRefreshing] = useState(true);
  const [problem, setProblem] = useState<Problem>();
  const error = problem == null ? '' : message(t, problem);
  const [operation, setOperation] = useState<{ name: string; task: Task | 'starting' }>();
  const busy = !operation ? '' : operation.task === 'starting' ? t('starting', { name: operation.name })
    : operation.name + ' · ' + t(`actions.${operation.task}`);
  const [target, setTarget] = useState<Target | { mode: 'shell'; node: string; container?: Guest }>();
  const [selectedId, select] = useState<number>();
  const selected = guests.find(vm => vm.vmid === selectedId);
  const pending = useRef<AbortController | null>(null);
  const refreshId = useRef(0);
  const connectedAt = useRef<number | null>(null);

  const recordConnection = useCallback(() => {
    connectedAt.current = Date.now();
  }, []);

  const takeConnectionTime = useCallback(() => {
    const time = connectedAt.current;
    connectedAt.current = null;
    return time;
  }, []);

  const report = useCallback((err: unknown) => {
    if (err instanceof Expired) logout(err.problem);
    else setProblem(problemOf(err));
  }, [logout]);

  const fetchGuests = useCallback(() => {
    if (pending.current) return;
    const id = ++refreshId.current;
    return client.guests().then(rows => {
      if (id === refreshId.current) {
        setGuests(rows);
        setProblem(undefined);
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
    setProblem(undefined);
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
    setProblem(undefined);
    const name = titleOf(vm);
    setOperation({ name, task });
    const { signal } = controller;
    try {
      let item = await client.current(vm);
      if (signal.aborted) return;
      update(item);
      const status = statusOf(item);
      if (status !== 'running' && status !== 'stopped') throw new AppError('unsupported');
      if (task === 'console' || task === 'ssh' || task === 'enter') {
        if (task === 'enter' && !client.canEnter(item)) throw new AppError('forbidden');
        if (status === 'stopped') {
          if (!await confirmAction(t('question', { action: t('actions.start'), name }),
            t('startConnectHint'), t('startConnect')) || signal.aborted) return;
          setOperation({ name, task: 'starting' });
          item = await client.power(item, 'start', signal);
          if (signal.aborted) return;
          update(item);
        }
        const next = task === 'enter'
          ? { mode: 'shell' as const, node: item.node, container: item }
          : { vm: item, mode: task };
        setTarget(next);
        return next;
      }
      if ((task === 'start') !== (status === 'stopped')) {
        throw new AppError('statusChanged');
      }
      const title = t('question', { action: t(`actions.${task}`), name });
      const tip = task === 'stop' ? t('stopHint') : task === 'start' ? t('startHint') : t('disconnectHint');
      if (!await confirmAction(title, tip, t(`confirmAction.${task}`), task !== 'start') || signal.aborted) return;
      item = await client.power(item, task, signal);
      if (!signal.aborted) update(item);
    } catch (e) {
      if (!signal.aborted) report(e);
    } finally {
      pending.current = null;
      if (!signal.aborted) setOperation(undefined);
    }
  }

  async function signOut() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const confirmed = await confirmAction(t('signOutQuestion'), t('signOutHint'), t('confirmSignOut'), true);
      if (!confirmed || controller.signal.aborted) return;
      await forgetPassword();
      if (!controller.signal.aborted) logout();
    } catch {
      Alert.alert(t('errors.forgetPassword'));
    } finally {
      pending.current = null;
    }
  }

  function openShell(node: string) {
    setTarget({ mode: 'shell', node });
  }

  return { client, logout, signOut, guests, refreshing, refresh, busy, error, run, target, openShell,
    selected, select, inspect, recordConnection, takeConnectionTime };
}

const Auth = createContext<{
  login: (client: Pve) => void; notice?: Problem;
} | null>(null);
const Workspace = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export const useAuth = () => use(Auth)!;
export const useWorkspace = () => use(Workspace);
export type WorkspaceState = NonNullable<ReturnType<typeof useWorkspace>>;

export function useConnectionStatus() {
  const recordConnection = useWorkspace()?.recordConnection;
  const [connected, setConnected] = useState(false);
  const onConnected = useCallback((ready: boolean) => {
    if (ready) recordConnection?.();
    setConnected(ready);
  }, [recordConnection]);
  return [connected, onConnected] as const;
}

function Connected({ children, client, logout }: {
  children: ReactNode; client: Pve; logout: (notice?: Problem) => void;
}) {
  const state = useWorkspaceState(client, logout);
  return <Workspace value={state}>{children}</Workspace>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [client, login] = useState<Pve>();
  const [notice, setNotice] = useState<Problem>();
  const logout = useCallback((reason?: Problem) => {
    login(undefined);
    setNotice(reason);
  }, []);
  return (
    <Auth value={{ login, notice }}>
      {client ? <Connected client={client} logout={logout}>{children}</Connected> : children}
    </Auth>
  );
}

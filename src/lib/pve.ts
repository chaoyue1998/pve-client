import type { TFunction } from 'i18next';

import type en from '@/locales/en.json';
import { transport } from './transport';

export type Guest = {
  type: 'qemu' | 'lxc';
  vmid: number;
  name?: string;
  node: string;
  status: string;
  qmpstatus?: string;
  template?: number;
  maxcpu?: number;
  maxmem?: number;
  cpu?: number;
  mem?: number;
  uptime?: number;
};
export type Action = 'start' | 'shutdown' | 'reboot' | 'stop';
export type HostAction = 'shutdown' | 'reboot';
export type Host = Pick<Guest, 'node' | 'maxcpu' | 'maxmem' | 'cpu' | 'mem' | 'uptime'> & {
  status: 'online' | 'offline' | 'unknown';
  guests: Guest[];
};

export function titleOf(vm: Guest) {
  return vm.name || (vm.type === 'qemu' ? 'VM ' : 'CT ') + vm.vmid;
}

export function statusOf(vm: Guest) {
  if (vm.qmpstatus === 'paused' || vm.qmpstatus === 'suspended') return 'paused';
  return vm.status;
}

export function statusLabel(t: TFunction, vm: Guest) {
  switch (statusOf(vm)) {
    case 'running': return t('running');
    case 'stopped': return t('stopped');
    case 'paused': return t('paused');
    default: return t('unknown');
  }
}

export function serverOrigin(input: string) {
  const address = input.trim().replace(/^https:\/\//i, '').replace(/\/$/, '');
  if (!/^(\[[a-f0-9:.]+\]|[a-z0-9._-]+)(:\d{1,5})?$/i.test(address)) {
    throw new AppError('address');
  }
  try {
    const url = new URL('https://' + address);
    if (!/:\d+$/.test(address)) url.port = '8006';
    if (!url.hostname || url.port === '0') throw new Error();
    return url.origin;
  } catch {
    throw new AppError('invalidAddress');
  }
}

export type Problem = keyof typeof en.errors | number;

export class AppError extends Error {
  constructor(readonly problem: Problem) {
    super(String(problem));
  }
}
export class Expired extends AppError {}

// Native errors can contain request parameters. Only show known, localized reasons.
export function problemOf(error: unknown): Problem {
  if (error instanceof AppError) return error.problem;
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case 'ERR_CERT_CHANGED': return 'certificate';
    case 'ERR_FINGERPRINT': return 'fingerprint';
    case 'ERR_REQUEST': return 'request';
    case 'ERR_CONSOLE_ADDRESS': return 'consoleAddress';
    case 'ERR_CONSOLE_DATA': return 'consoleData';
    case 'ERR_CONSOLE_SEND': return 'consoleSend';
    case 'ERR_CONSOLE_DISCONNECTED': return 'consoleDisconnected';
    default: return 'connection';
  }
}

export function message(t: TFunction, problem: Problem) {
  return typeof problem === 'number' ? t('httpError', { status: problem }) : t(`errors.${problem}`);
}

const enc = encodeURIComponent;
const path = (vm: Guest) => '/nodes/' + enc(vm.node) + '/' + vm.type + '/' + vm.vmid;
const wait = () => new Promise(resolve => setTimeout(resolve, 1000));

async function api<T>(origin: string, pin: string, route: string, headers: Record<string, string>,
                      body: string | null = null): Promise<T> {
  if (body !== null) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const response = await transport.request(origin + '/api2/json' + route, pin, headers, body);
  if (response.status === 401) {
    if (route === '/access/ticket') throw new AppError('login');
    throw new Expired('expired');
  }
  if (response.status === 403) throw new AppError('forbidden');
  if (response.status < 200 || response.status >= 300) {
    throw new AppError(response.status);
  }
  try {
    const { data } = JSON.parse(response.body);
    // PVE acknowledges host power commands with JSON null, without a task ID.
    if (data === null && body !== null && /^\/nodes\/[^/]+\/status$/.test(route)) return data;
    if (data == null) throw new Error();
    return data;
  } catch {
    throw new AppError('response');
  }
}

type Nic = { name: string; inet?: string; inet6?: string; 'ip-addresses'?: { 'ip-address': string }[] };

export class Pve {
  private constructor(readonly origin: string, readonly username: string, readonly pin: string,
                      private cookie: string, private csrf: string) {}

  static async login(origin: string, username: string, password: string, pin: string) {
    const auth = await api<{ticket: string; CSRFPreventionToken: string; NeedTFA?: boolean}>(
      origin, pin, '/access/ticket', {}, 'username=' + enc(username) + '&password=' + enc(password)
    );
    if (auth.NeedTFA || auth.ticket?.startsWith('PVE:!tfa!')) throw new AppError('tfa');
    if (!auth.ticket || !auth.CSRFPreventionToken) throw new AppError('ticket');
    return new Pve(origin, username, pin, 'PVEAuthCookie=' + enc(auth.ticket), auth.CSRFPreventionToken);
  }

  private request<T>(route: string, body: string | null = null) {
    const headers: Record<string, string> = { Cookie: this.cookie };
    if (body !== null) headers.CSRFPreventionToken = this.csrf;
    return api<T>(this.origin, this.pin, route, headers, body);
  }

  async guests() {
    const rows = await this.request<Guest[]>('/cluster/resources?type=vm');
    if (!Array.isArray(rows)) throw new AppError('guests');
    return rows.filter(vm => (vm.type === 'qemu' || vm.type === 'lxc') && !vm.template && vm.node
      && Number.isSafeInteger(vm.vmid)).sort((a, b) => a.vmid - b.vmid);
  }

  async hosts(): Promise<Host[]> {
    const [nodes, guests] = await Promise.all([
      this.request<Omit<Host, 'guests'>[]>('/nodes'), this.guests(),
    ]);
    if (!Array.isArray(nodes)) throw new AppError('hosts');
    return nodes.filter(host => host.node).map(host => ({
      ...host, guests: guests.filter(vm => vm.node === host.node && statusOf(vm) !== 'stopped'),
    })).sort((a, b) => a.node.localeCompare(b.node));
  }

  async hostPower(node: string, action: HostAction) {
    const result = await this.request<null>('/nodes/' + enc(node) + '/status', 'command=' + action);
    if (result !== null) throw new AppError('hostRequest');
  }

  async current(vm: Guest) {
    const state = await this.request<Guest & { cpus?: number }>(path(vm) + '/status/current');
    return {
      ...vm, status: state.status, qmpstatus: state.qmpstatus,
      cpu: state.cpu ?? vm.cpu, maxcpu: state.cpus ?? state.maxcpu ?? vm.maxcpu,
      mem: state.mem ?? vm.mem, maxmem: state.maxmem ?? vm.maxmem, uptime: state.uptime ?? vm.uptime,
    };
  }

  async power(vm: Guest, action: Action, signal: AbortSignal) {
    const upid = await this.request<string>(path(vm) + '/status/' + action, '');
    const node = /^UPID:([^:]+):/.exec(upid)?.[1];
    if (!node) throw new AppError('taskId');
    const deadline = Date.now() + 120_000;
    let finished = false;
    const expected = action === 'start' || action === 'reboot' ? 'running' : 'stopped';
    while (!signal.aborted && Date.now() < deadline) {
      if (!finished) {
        const task = await this.request<{status: string; exitstatus?: string}>(
          '/nodes/' + enc(node) + '/tasks/' + enc(upid) + '/status');
        if (task.status === 'stopped') {
          if (task.exitstatus !== 'OK') throw new AppError('task');
          finished = true;
        }
      }
      if (finished) {
        const result = await this.current(vm);
        if (statusOf(result) === expected) return result;
      }
      await wait();
    }
    throw new AppError('timeout');
  }

  private async proxy(base: string, kind: 'vncproxy' | 'termproxy') {
    const proxy = await this.request<{port: number; ticket: string; password?: string; user?: string}>(
      base + '/' + kind, kind === 'vncproxy' ? 'websocket=1' : '');
    if (!proxy.ticket || !proxy.port) throw new AppError(kind === 'vncproxy' ? 'consoleTicket' : 'shellOpen');
    const url = this.origin.replace(/^https:/, 'wss:') + '/api2/json' + base
      + '/vncwebsocket?port=' + enc(proxy.port) + '&vncticket=' + enc(proxy.ticket);
    return { ...proxy, url, cookie: this.cookie };
  }

  async console(vm: Guest) {
    const proxy = await this.proxy(path(vm), 'vncproxy');
    return { ...proxy, password: proxy.password || proxy.ticket };
  }

  canEnter(vm: Guest) {
    // PVE only opens an authenticated node login shell for root@pam.
    return this.username === 'root@pam' && vm.type === 'lxc' && Number.isSafeInteger(vm.vmid) && vm.vmid >= 100;
  }

  async nodeShell(node: string, container?: Guest) {
    if (container && (!this.canEnter(container) || container.node !== node)) throw new AppError('forbidden');
    const proxy = await this.proxy('/nodes/' + enc(node), 'termproxy');
    if (!proxy.user) throw new AppError('shellOpen');
    if (container && proxy.user !== this.username) throw new AppError('forbidden');
    return { url: proxy.url, cookie: proxy.cookie, login: proxy.user + ':' + proxy.ticket + '\n' };
  }

  async addresses(vm: Guest) {
    const interfaces = vm.type === 'qemu'
      ? (await this.request<{ result: Nic[] }>(path(vm) + '/agent/network-get-interfaces')).result
      : await this.request<Nic[]>(path(vm) + '/interfaces');
    const addresses = new Set<string>();
    for (const nic of interfaces) {
      if (nic.name === 'lo') continue;
      const ips = nic['ip-addresses']?.map(row => row['ip-address']) ?? [];
      for (const item of [...ips, nic.inet, nic.inet6]) {
        const ip = item?.split('/')[0];
        if (!ip || !/^[\da-f:.]+$/i.test(ip) || /^(127\.|169\.254\.|0\.|fe[89ab]|ff|::1$|::$)/i.test(ip)) continue;
        addresses.add(ip);
      }
    }
    return [...addresses].sort((a, b) => Number(a.includes(':')) - Number(b.includes(':')));
  }
}

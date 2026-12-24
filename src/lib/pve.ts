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

export function statusLabel(vm: Guest) {
  switch (statusOf(vm)) {
    case 'running': return '运行中';
    case 'stopped': return '已停止';
    case 'paused': return '已暂停';
    default: return '未知';
  }
}

export function serverOrigin(input: string) {
  const address = input.trim().replace(/^https:\/\//i, '').replace(/\/$/, '');
  if (!/^(\[[a-f0-9:.]+\]|[a-z0-9._-]+)(:\d{1,5})?$/i.test(address)) {
    throw new Error('请填写服务器域名或 IP，可附带端口。仅支持 HTTPS。');
  }
  try {
    const url = new URL('https://' + address);
    if (!/:\d+$/.test(address)) url.port = '8006';
    if (!url.hostname || url.port === '0') throw new Error();
    return url.origin;
  } catch {
    throw new Error('服务器地址或端口无效。');
  }
}

export class Expired extends Error {}
export function message(error: unknown) {
  if (error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)) {
    return error.message.slice(error.message.search(/[\u4e00-\u9fff]/), 240);
  }
  return '连接失败，请检查服务器地址、网络和本地网络权限。';
}

const enc = encodeURIComponent;
const path = (vm: Guest) => '/nodes/' + enc(vm.node) + '/' + vm.type + '/' + vm.vmid;
const wait = () => new Promise(resolve => setTimeout(resolve, 1000));

async function api<T>(origin: string, pin: string, route: string, headers: Record<string, string>,
                      body: string | null = null): Promise<T> {
  if (body !== null) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const response = await transport.request(origin + '/api2/json' + route, pin, headers, body);
  if (response.status === 401) {
    if (route === '/access/ticket') throw new Error('登录失败，请核对用户名、认证域和密码。');
    throw new Expired('登录已过期，请重新登录。');
  }
  if (response.status === 403) throw new Error('此账号没有执行该操作的权限。');
  if (response.status < 200 || response.status >= 300) {
    throw new Error('服务器未能完成操作（HTTP ' + response.status + '），请刷新确认状态。');
  }
  try {
    const { data } = JSON.parse(response.body);
    // PVE acknowledges host power commands with JSON null, without a task ID.
    if (data === null && body !== null && /^\/nodes\/[^/]+\/status$/.test(route)) return data;
    if (data == null) throw new Error();
    return data;
  } catch {
    throw new Error('服务器返回的数据无效，请确认地址指向 PVE。');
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
    if (auth.NeedTFA || auth.ticket?.startsWith('PVE:!tfa!')) throw new Error('该账号需要双因素认证，目前仅支持密码登录。');
    if (!auth.ticket || !auth.CSRFPreventionToken) throw new Error('未获取到完整的登录票据。');
    return new Pve(origin, username, pin, 'PVEAuthCookie=' + enc(auth.ticket), auth.CSRFPreventionToken);
  }

  private request<T>(route: string, body: string | null = null) {
    const headers: Record<string, string> = { Cookie: this.cookie };
    if (body !== null) headers.CSRFPreventionToken = this.csrf;
    return api<T>(this.origin, this.pin, route, headers, body);
  }

  async guests() {
    const rows = await this.request<Guest[]>('/cluster/resources?type=vm');
    if (!Array.isArray(rows)) throw new Error('未能读取实例列表。');
    return rows.filter(vm => (vm.type === 'qemu' || vm.type === 'lxc') && !vm.template && vm.node
      && Number.isSafeInteger(vm.vmid)).sort((a, b) => a.vmid - b.vmid);
  }

  async hosts(): Promise<Host[]> {
    const [nodes, guests] = await Promise.all([
      this.request<Omit<Host, 'guests'>[]>('/nodes'), this.guests(),
    ]);
    if (!Array.isArray(nodes)) throw new Error('未能读取宿主机列表。');
    return nodes.filter(host => host.node).map(host => ({
      ...host, guests: guests.filter(vm => vm.node === host.node && statusOf(vm) !== 'stopped'),
    })).sort((a, b) => a.node.localeCompare(b.node));
  }

  async hostPower(node: string, action: HostAction) {
    const result = await this.request<null>('/nodes/' + enc(node) + '/status', 'command=' + action);
    if (result !== null) throw new Error('未能确认宿主机是否接收了请求。');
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
    if (!node) throw new Error('未获得任务编号，请刷新确认状态。');
    const deadline = Date.now() + 120_000;
    let finished = false;
    const expected = action === 'start' || action === 'reboot' ? 'running' : 'stopped';
    while (!signal.aborted && Date.now() < deadline) {
      if (!finished) {
        const task = await this.request<{status: string; exitstatus?: string}>(
          '/nodes/' + enc(node) + '/tasks/' + enc(upid) + '/status');
        if (task.status === 'stopped') {
          if (task.exitstatus !== 'OK') throw new Error('操作未成功，请在 PVE 任务记录中查看原因。');
          finished = true;
        }
      }
      if (finished) {
        const result = await this.current(vm);
        if (statusOf(result) === expected) return result;
      }
      await wait();
    }
    throw new Error('等待任务超时，任务可能仍在执行。请刷新确认状态。');
  }

  async console(vm: Guest) {
    const proxy = await this.request<{port: number; ticket: string; password?: string}>(
      path(vm) + '/vncproxy', 'websocket=1');
    if (!proxy.ticket || !proxy.port) throw new Error('未获得控制台票据。');
    const url = this.origin.replace(/^https:/, 'wss:') + '/api2/json' + path(vm)
      + '/vncwebsocket?port=' + enc(proxy.port) + '&vncticket=' + enc(proxy.ticket);
    return { url, cookie: this.cookie, password: proxy.password || proxy.ticket };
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

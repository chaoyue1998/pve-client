import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ssh2 from 'ssh2';
import { WebSocketServer } from 'ws';
import { display } from './rfb.mjs';
import { nodeTerminal, startJumpHost } from './connections.mjs';
import { lxcTerminal } from './lxc.mjs';

const connections = process.argv[2] === 'connections';
const vncReconnect = process.argv[2] === 'vnc-reconnect';
const reconnect = process.argv[2] === 'lxc-reconnect';
const lxc = process.argv[2] === 'lxc' || reconnect;
const username = lxc ? 'root@pam' : 'demo@pve';
let shellTicket = connections ? 'PVEVNC:lab:ab::cd+/=' : null;
let shellNumber = 0;

const dir = mkdtempSync(join(tmpdir(), 'pve-test-'));
let tls;
try {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=pve.invalid', '-keyout', 'key', '-out', 'cert'], { cwd: dir, stdio: 'ignore' });
  tls = { key: readFileSync(join(dir, 'key')), cert: readFileSync(join(dir, 'cert')) };
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const ticket = `PVE:${username}:ab::abc+/=`;
const csrf = 'abc123:def+/=';
let vnc = `PVEVNC:${username}:cd::abc+/=`;
let vncNumber = 0;
const lab = {
  id: 'node/lab', node: 'lab', type: 'node', status: 'online',
  cpu: 0.375, maxcpu: 8, mem: 8 * 2 ** 30, maxmem: 32 * 2 ** 30, uptime: 273600,
};
const spare = {
  id: 'node/spare', node: 'spare', type: 'node', status: 'offline',
  cpu: 0, maxcpu: 4, mem: 0, maxmem: 16 * 2 ** 30, uptime: 0,
};
const machines = [
  { vmid: 101, type: 'qemu', name: 'Alpha', status: 'running' },
  { vmid: 102, type: 'lxc', name: 'Bravo', status: 'stopped' },
  { vmid: 103, type: 'qemu', name: 'Template', status: 'stopped', template: 1 },
  { vmid: 104, type: 'qemu', name: 'Offline', status: 'unknown' },
].map(vm => ({ ...vm, node: 'lab', id: vm.type + '/' + vm.vmid, maxcpu: 2, maxmem: 2147483648 }));
const tasks = new Map();
const events = [];
function stats(vm) {
  return vm.status === 'running'
    ? { ...vm, cpu: 0.25, mem: 1073741824, uptime: 93784 }
    : { ...vm, cpu: 0, mem: 0, uptime: 0 };
}
function record(event) {
  events.push(event);
  console.log(event);
}
function auth(req) {
  try {
    return decodeURIComponent(req.headers.cookie ?? '') === 'PVEAuthCookie=' + ticket;
  } catch {
    return false;
  }
}
const api = createServer(tls, async (req, res) => {
  const url = new URL(req.url, 'https://localhost');
  const path = decodeURIComponent(url.pathname);
  const hostAction = req.method === 'POST' && /^\/api2\/json\/nodes\/[^/]+\/status\/?$/.test(path);
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const form = new URLSearchParams(raw);
  function reply(data, status = 200) {
    if (hostAction && status !== 200) record('host command rejected');
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data }));
  }
  if (path === '/events') return reply(events);
  if (path === '/api2/json/access/ticket' && req.method === 'POST') {
    record('login');
    if (form.get('username') !== username || form.get('password') !== 'demo') return reply(null, 401);
    return reply({ username, ticket, CSRFPreventionToken: csrf });
  }
  if (!auth(req)) return reply(null, 401);
  if (req.method === 'POST' && req.headers.csrfpreventiontoken !== csrf) return reply(null, 403);
  if (path === '/api2/json/nodes' && req.method === 'GET') return reply([lab, spare]);
  if ((connections || lxc) && path === '/api2/json/nodes/lab/termproxy' && req.method === 'POST') {
    if (lxc) {
      record('lab termproxy');
      if (url.search || (raw && raw !== 'cmd=login')) return reply(null, 400);
      if (machines.find(vm => vm.vmid === 102).status !== 'running') return reply(null, 409);
      shellTicket = `PVEVNC:lab:${++shellNumber}::cd+/=`;
    }
    return reply({ user: username, port: 5902, ticket: shellTicket });
  }
  if (hostAction) {
    if (path !== '/api2/json/nodes/lab/status' || lab.status !== 'online') return reply(null, 409);
    const command = form.get('command');
    if (url.search || form.size !== 1 || !['reboot', 'shutdown'].includes(command)) return reply(null, 400);
    record('host lab ' + command);
    if (command === 'reboot') lab.uptime = 5;
    else {
      Object.assign(lab, { status: 'offline', cpu: 0, mem: 0, uptime: 0 });
      for (const vm of machines) if (vm.node === lab.node) vm.status = 'unknown';
    }
    return reply(null);
  }
  if (path === '/api2/json/cluster/resources' && url.searchParams.get('type') === 'vm') return reply(machines.map(stats));
  const task = tasks.get(path);
  if (task) {
    if (Date.now() < task.finish) return reply({ status: 'running' });
    task.vm.status = ['start', 'reboot'].includes(task.action) ? 'running' : 'stopped';
    if (task.action === 'reboot' && !task.checked) {
      record(task.vm.name + ' reboot completed');
      task.checked = true;
    }
    return reply({ status: 'stopped', exitstatus: 'OK' });
  }
  for (const vm of machines) {
    const base = '/api2/json/nodes/lab/' + vm.id;
    if (!path.startsWith(base + '/') || vm.template) continue;
    const method = path.slice(base.length + 1);
    if (req.method === 'GET') {
      if (method === 'status/current') return reply(stats(vm));
      if (vm.type === 'qemu' && method === 'agent/network-get-interfaces') {
        return reply({ result: [
          { name: 'lo', 'ip-addresses': [{ 'ip-address': '127.0.0.1' }] },
          { name: 'eth0', 'ip-addresses': [{ 'ip-address': 'fe80::2' }, { 'ip-address': '192.0.2.101' }] },
        ] });
      }
      if (vm.type === 'lxc' && method === 'interfaces') return reply([{ name: 'eth0', inet: '192.0.2.102/24' }]);
    }
    if (req.method === 'POST' && method === 'vncproxy' && vm.status === 'running' && form.get('websocket') === '1') {
      if (vncReconnect) {
        record(vm.name + ' vncproxy');
        vnc = `PVEVNC:${username}:${++vncNumber}::abc+/=`;
      }
      return reply({ port: '5901', ticket: vnc, user: username });
    }
    if (req.method === 'POST' && /^status\/(start|shutdown|reboot|stop)$/.test(method)) {
      const action = method.slice(7);
      record(vm.name + ' ' + action);
      const id = 'UPID:lab:12345678:12345678:12345678:' + action + ':' + vm.vmid + ':' + username + ':';
      tasks.set('/api2/json/nodes/lab/tasks/' + id + '/status', { vm, action, finish: Date.now() + 600 });
      return reply(id);
    }
  }
  reply(null, 404);
});
const wss = new WebSocketServer({ noServer: true });
if (vncReconnect) {
  createHttpServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/drop/1') return res.writeHead(404).end();
    if (vncNumber !== 1 || wss.clients.size !== 1) return res.writeHead(409).end();
    record('Alpha dropped');
    for (const ws of wss.clients) ws.terminate();
    setTimeout(() => {
      record('background wait ended');
      res.writeHead(204).end();
    }, 8000);
  }).listen(18444, '127.0.0.1');
}
api.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'https://localhost');
  if (shellTicket && url.pathname === '/api2/json/nodes/lab/vncwebsocket' && auth(req)
      && url.searchParams.get('port') === '5902' && url.searchParams.get('vncticket') === shellTicket
      && req.headers['sec-websocket-protocol'] === 'binary') {
    const currentTicket = shellTicket;
    if (lxc) shellTicket = null;
    return wss.handleUpgrade(req, socket, head, ws => {
      if (lxc) lxcTerminal(ws, currentTicket, record, reconnect);
      else nodeTerminal(ws, currentTicket, record);
    });
  }
  if (lxc && url.pathname === '/api2/json/nodes/lab/vncwebsocket') record('lab socket rejected');
  const vm = machines.find(vm => url.pathname === '/api2/json/nodes/lab/' + vm.id + '/vncwebsocket');
  if (vncReconnect) record('VNC upgrade');
  if (vm?.status !== 'running' || !auth(req) || url.searchParams.get('port') !== '5901'
      || url.searchParams.get('vncticket') !== vnc || req.headers['sec-websocket-protocol'] !== 'binary') return socket.destroy();
  wss.handleUpgrade(req, socket, head, ws => {
    if (vncReconnect) ws.on('close', () => record(vm.name + ' closed'));
    display(ws, vm.name, record, connections);
  });
});
api.listen(18443, '127.0.0.1', () => console.log('PVE 127.0.0.1:18443', new X509Certificate(tls.cert).fingerprint256));

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const hostKey = privateKey.export({ format: 'pem', type: 'pkcs1' });
const fingerprint = createHash('sha256').update(ssh2.utils.parseKey(hostKey).getPublicSSH())
  .digest('base64').replace(/=+$/, '');
const ssh = new ssh2.Server({ hostKeys: [hostKey] }, client => {
  client.on('error', () => {});
  client.on('authentication', ctx => {
    if (ctx.method === 'password' && ctx.username === 'demo' && ctx.password === 'demo') ctx.accept();
    else ctx.reject(['password']);
  });
  client.on('session', accept => {
    const session = accept();
    session.on('pty', (accept, reject, info) => {
      if (info.rows && info.cols) { record('SSH PTY'); accept(); } else reject();
    });
    session.on('window-change', accept => accept?.());
    session.on('shell', accept => {
      const stream = accept();
      stream.write('\x1b[32mGhostty SSH ready\x1b[0m\r\n$ ');
      stream.on('data', chunk => {
        for (const byte of chunk) {
          const key = { 3: 'Ctrl+C', 4: 'Ctrl+D', 9: 'Tab', 12: 'Ctrl+L' }[byte];
          if (key) { record('SSH ' + key); stream.write(key + ' OK\r\n$ '); }
        }
      });
    });
  });
});
if (!lxc) ssh.listen(12222, '127.0.0.1', () => console.log('SSH 127.0.0.1:12222 SHA256:' + fingerprint));
if (connections) startJumpHost(record);

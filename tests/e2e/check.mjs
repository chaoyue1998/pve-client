import { deepStrictEqual } from 'node:assert';
import https from 'node:https';

https.get('https://127.0.0.1:18443/events', { rejectUnauthorized: false }, res => {
  let body = '';
  res.on('data', chunk => { body += chunk; });
  res.on('end', () => {
    if (process.argv[2] === 'vnc-reconnect') {
      deepStrictEqual(JSON.parse(body).data, [
        'login', 'Alpha vncproxy', 'VNC upgrade', 'Alpha frame', 'Alpha Tab',
        'Alpha dropped', 'Alpha closed', 'background wait ended',
        'Alpha vncproxy', 'VNC upgrade', 'Alpha frame', 'Alpha Tab', 'Alpha closed',
      ]);
      console.log('Alpha stayed connected, reconnected once after a drop and stayed closed after disconnect.');
      return;
    }
    const reconnect = process.argv[2] === 'lxc-reconnect';
    if (process.argv[2] === 'lxc' || reconnect) {
      const events = JSON.parse(body).data;
      deepStrictEqual(events.slice(0, 4), ['login', 'Bravo start', 'lab termproxy', 'lab shell']);
      deepStrictEqual(events.slice(4, 6).sort(), ['Bravo enter', 'lab resize']);
      deepStrictEqual(events[6], 'Bravo Ctrl+C');
      if (reconnect) {
        deepStrictEqual(events.slice(7, 11), ['lab dropped', 'lab closed', 'lab termproxy', 'lab shell']);
        deepStrictEqual(events.slice(11, 13).sort(), ['Bravo attach', 'lab resize']);
      }
      deepStrictEqual(events.slice(reconnect ? 13 : 7), ['Bravo Ctrl+C', 'Bravo exit', 'lab closed']);
      console.log(reconnect ? 'Bravo resumed on the original socket and exited.' : 'Bravo stayed connected and exited.');
      return;
    }
    if (process.argv[2] === 'hosts') {
      deepStrictEqual(JSON.parse(body).data, ['login', 'host lab reboot', 'host lab shutdown']);
      console.log('Exactly one lab reboot and one lab shutdown were submitted, in order.');
      return;
    }
    if (process.argv[2] === 'keyboard') {
      deepStrictEqual(JSON.parse(body).data, ['login']);
      console.log('Exactly one login was submitted.');
      return;
    }
    if (process.argv[2] === 'keep-login') {
      deepStrictEqual(JSON.parse(body).data, ['login', 'login', 'login']);
      console.log('Exactly three PVE logins were submitted.');
      return;
    }
    if (process.argv[2] === 'tablet') {
      deepStrictEqual(JSON.parse(body).data, [
        'login', 'Alpha frame', 'Alpha pointer', 'Alpha Tab',
      ]);
      console.log('Tablet input reached one uninterrupted console session.');
      return;
    }
    if (process.argv[2] === 'power') {
      deepStrictEqual(JSON.parse(body).data, [
        'login', 'Alpha stop', 'Alpha start', 'Alpha reboot', 'Alpha reboot completed',
      ]);
      console.log('Power events match. No cancelled action was submitted.');
      return;
    }
    deepStrictEqual(JSON.parse(body).data, [
      'login', 'Alpha frame', 'Alpha pointer', 'Alpha Tab', 'Bravo start',
      'Bravo shutdown', 'SSH PTY', 'SSH Ctrl+C',
    ]);
    console.log('Console, power and SSH events match.');
  });
});

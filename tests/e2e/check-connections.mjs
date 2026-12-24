import { deepStrictEqual, ok } from 'node:assert';
import https from 'node:https';

https.get('https://127.0.0.1:18443/events', { rejectUnauthorized: false }, async res => {
  let body = '';
  for await (const chunk of res) body += chunk;
  const events = JSON.parse(body).data;
  const pointer = events.filter(event => typeof event === 'object');
  const presses = pointer.slice(0, 4);
  deepStrictEqual(presses.map(p => p.buttons), [1, 0, 4, 0]);
  ok(presses.every(p => p.x > 120 && p.x < 240 && p.y >= 0 && p.y < 120));
  const direct = pointer.slice(4);
  deepStrictEqual(direct.map(p => p.buttons), [1, 0]);
  ok(direct.every(p => p.x >= 0 && p.x < 120 && p.y >= 0 && p.y < 120));
  deepStrictEqual(events.filter(e => typeof e === 'string' && e !== 'jump closed'), [
    'login', 'Alpha frame', 'Alpha pointer', 'jump to Alpha', 'SSH PTY', 'SSH Ctrl+C',
    'lab shell', 'lab resize', 'lab Ctrl+C', 'lab closed',
  ]);
  deepStrictEqual(events.filter(e => e === 'jump closed'), ['jump closed']);
  console.log('Relative pointer, left/right releases, SSH jump and node shell verified.');
});

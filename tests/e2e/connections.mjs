import { createHash, generateKeyPairSync } from 'node:crypto';
import { connect } from 'node:net';
import ssh2 from 'ssh2';

// The only eligible destination is the existing loopback fake SSH server.
export function startJumpHost(record) {
  const hostKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ format: 'pem', type: 'pkcs1' });
  new ssh2.Server({ hostKeys: [hostKey] }, client => {
    client.on('error', () => {});
    client.on('authentication', ctx => {
      if (ctx.method === 'password' && ctx.username === 'jump' && ctx.password === 'bridge') ctx.accept();
      else ctx.reject(['password']);
    });
    client.on('tcpip', (accept, reject, info) => {
      if (info.destIP !== '192.0.2.101' || info.destPort !== 22) return reject();
      record('jump to Alpha');
      const channel = accept();
      const target = connect(12222, '127.0.0.1');
      target.on('error', () => channel.destroy());
      channel.on('error', () => target.destroy());
      channel.on('close', () => target.destroy());
      channel.pipe(target).pipe(channel);
    });
    client.on('close', () => record('jump closed'));
  }).listen(12223, '127.0.0.1', () => {
    const fingerprint = createHash('sha256').update(ssh2.utils.parseKey(hostKey).getPublicSSH()).digest('base64');
    console.log('Jump 127.0.0.1:12223 SHA256:' + fingerprint.replace(/=+$/, ''));
  });
}

export function nodeTerminal(socket, ticket, record) {
  let authenticated = false;
  let sized = false;
  socket.on('message', bytes => {
    const text = bytes.toString();
    if (!authenticated) {
      if (text !== 'demo@pve:' + ticket + '\n') return socket.close(1008);
      authenticated = true;
      record('lab shell');
      socket.send(Buffer.from('O'));
      socket.send(Buffer.from('KNode shell ready\r\n$ '));
    } else if (/^1:[1-9]\d*:[1-9]\d*:$/.test(text)) {
      if (!sized) record('lab resize');
      sized = true;
    } else if (text === '0:1:\x03' && sized) {
      record('lab Ctrl+C');
      socket.send(Buffer.from('Ctrl+C OK\r\n$ '));
    } else if (text !== '2') {
      socket.close(1002);
    }
  });
  socket.on('close', () => record('lab closed'));
}

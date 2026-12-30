export function lxcTerminal(socket, ticket, record) {
  const send = text => socket.send(Buffer.from(text));
  const prompt = '\x1b[?2004hroot@bravo:~# ';
  let authenticated = false;
  let sized = false;
  let entered = false;
  let line = '';
  socket.on('message', bytes => {
    const frame = bytes.toString();
    if (!authenticated) {
      if (frame !== 'root@pam:' + ticket + '\n') return socket.close(1008);
      authenticated = true;
      record('lab shell');
      send('O');
      send('KLinux lab 6.8.12-1-pve #1 SMP PREEMPT_DYNAMIC PMX x86_64\r\n');
      send('Welcome to the Proxmox Virtual Environment.\r\n\r\n\x1b[?2004hroot@la');
      send('b:~# ');
      return;
    }
    if (frame === '2') return;
    if (/^1:[1-9]\d*:[1-9]\d*:$/.test(frame)) {
      if (!sized) record('lab resize');
      sized = true;
      return;
    }
    const data = /^0:(\d+):([\s\S]*)$/.exec(frame);
    if (!data || Number(data[1]) !== Buffer.byteLength(data[2])) return socket.close(1002);
    const input = data[2];
    if (!entered) {
      line += input;
      if (/^ *exec \/bin\/sh -c 'printf "\\036"; exec \/usr\/sbin\/pct enter 102 --keep-env 0' \|\| exit(?:\r\n?|\n)$/.test(line)) {
        send('\r\n\r\x1b[Kroot@lab:~# ');
        send('\r\x1b[Kroot@lab:~# ');
        record('Bravo enter');
        entered = true;
        send(line.slice(0, 23) + '\r\n' + line.slice(23).trimEnd() + '\r\n\x1b[?2004l\r');
        send('\x1e');
        send(prompt);
        line = '';
      } else if (line.length > 128 || /[^\x20-\x7e]/.test(line)) {
        record('lab input rejected');
        socket.close(1008);
      }
      return;
    }
    const key = input.length === 1 && { '\x03': 'Ctrl+C', '\x0c': 'Ctrl+L', '\t': 'Tab' }[input];
    if (sized && key) {
      record('Bravo ' + key);
      line = '';
      send(key + ' OK\r\n' + prompt);
      return;
    }
    line += input;
    if (line === '\x04' || /^exit(?:\r\n?|\n)$/.test(line)) {
      record('Bravo exit');
      send('exit\r\n');
      socket.close(1000);
    } else if (!'exit'.startsWith(line)) {
      socket.close(1008);
    }
  });
  socket.on('close', () => record('lab closed'));
}

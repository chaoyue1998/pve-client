let session;

function terminalCommand(line, resume) {
  const match = /^ *exec \/bin\/sh -c 's=\/run\/dtach\/pve-client-102-([^;]+); ([\x20-\x7e]+)' \|\| exit(?:\r\n?|\n)$/.exec(line);
  if (!match) return;
  const [, id, script] = match;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return;
  const mode = resume ? '-a' : '-c';
  if (!script.includes('printf "\\035"; /usr/bin/dtach ' + mode + ' "$s" -r winch -z -e ^_')
      || !script.includes('printf "\\036EXIT\\036"') || script.match(/\bdtach -/g)?.length !== 1
      || /\bs=/.test(script)) return;
  if (resume) {
    if (!script.includes('[ -S "$s" ]') || !script.includes('printf "\\034"') || /\bpct\b/.test(script)) return;
  } else {
    const enter = 'exec /usr/sbin/pct enter 102 --keep-env 0';
    if (!script.includes('[ -x /usr/bin/dtach ]') || !script.includes('printf "\\036"; ' + enter + ';')
        || !script.slice(script.indexOf('/usr/bin/dtach -c')).includes(enter + "'")) return;
  }
  return id;
}

export function lxcTerminal(socket, ticket, record, interrupt) {
  const send = text => socket.send(Buffer.from(text));
  const prompt = '\x1b[?2004hroot@bravo:~# ';
  let authenticated = false;
  let sized = false;
  let entered = false;
  let line = '';
  let drop;
  const resume = Boolean(session);
  socket.on('message', (bytes, isBinary) => {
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
    if (frame === '2') {
      if (!isBinary) {
        record('lab heartbeat rejected');
        return socket.close(1002);
      }
      console.log('lab heartbeat');
      return;
    }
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
      if (line.length <= 2048 && /^[\x20-\x7e]*$/.test(line)) return;
      const id = terminalCommand(line, resume);
      if (!id || (resume && session !== id)) {
        record('lab input rejected');
        return socket.close(1008);
      }
      session = id;
      send('\r\n\r\x1b[Kroot@lab:~# ');
      send('\r\x1b[Kroot@lab:~# ');
      record(resume ? 'Bravo attach' : 'Bravo enter');
      entered = true;
      send(line.slice(0, 23) + '\r\n' + line.slice(23).trimEnd() + '\r\n\x1b[?2004l\r');
      send('\x1d\x1b[H');
      send('\x1b[J');
      if (!resume) send(prompt);
      line = '';
      return;
    }
    const key = input.length === 1 && { '\x03': 'Ctrl+C', '\x0c': 'Ctrl+L', '\t': 'Tab' }[input];
    if (sized && key) {
      record('Bravo ' + key);
      line = '';
      send(key + ' OK\r\n' + prompt);
      if (interrupt && !resume && key === 'Ctrl+C') {
        drop = setTimeout(() => {
          record('lab dropped');
          socket.terminate();
        }, 3000);
      }
      return;
    }
    line += input;
    if (line === '\x04' || /^exit(?:\r\n?|\n)$/.test(line)) {
      record('Bravo exit');
      send('exit\r\n[EOF - dtach terminating]\r\n\x1eEX');
      send('IT\x1e');
      socket.close(1000);
    } else if (!'exit'.startsWith(line)) {
      socket.close(1008);
    }
  });
  socket.on('close', () => {
    clearTimeout(drop);
    record('lab closed');
  });
}

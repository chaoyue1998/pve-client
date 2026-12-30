function quote(script: string) {
  return "'" + script.replaceAll("'", "'\\''") + "'";
}

export function lxcCommand(vmid: number, token: string, resume: boolean) {
  const enter = `/usr/sbin/pct enter ${vmid} --keep-env 0`;
  const socket = `/run/dtach/pve-client-${vmid}-${token}`;
  const watch = [
    'n=0',
    'while sleep 10 && [ -S "$s" ]; do if [ "$(stat -c %a "$s")" = 700 ]; then n=0; else n=$((n+1)); fi',
    '[ "$n" -lt 90 ] || break',
    'done',
    'grep -Fxzq "$s" /proc/$PPID/cmdline && kill -TERM "$PPID"',
  ].join('; ');
  const child = `(${watch}) </dev/null >/dev/null 2>&1 & exec ${enter}`;
  const check = resume
    ? '[ -S "$s" ] || { printf "\\034"; exit; }'
    : `[ -x /usr/bin/dtach ] && [ -d /run/dtach ] || { printf "\\036"; exec ${enter}; }`;
  const options = '"$s" -r winch -z -e ^_';
  const attach = resume ? `-a ${options}` : `-c ${options} /bin/sh -c ${quote(child)}`;
  const script = [
    `s=${socket}`, 'export s', check, 'printf "\\035"',
    `/usr/bin/dtach ${attach} && { rm -f "$s"; printf "\\036EXIT\\036"; }`,
  ].join('; ');
  return `exec /bin/sh -c ${quote(script)} || exit`;
}

import RFB from '@novnc/novnc';
import { trackpad } from './trackpad';

const send = (type, data) => window.ReactNativeWebView.postMessage(JSON.stringify({ type, data }));

// Adapt noVNC's raw channel to the same pinned native transport as the PVE API.
const channel = {
  binaryType: 'arraybuffer', protocol: 'binary', readyState: WebSocket.CONNECTING,
  onopen: null, onmessage: null, onerror: null, onclose: null,
  send(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    send('send', btoa(text));
  },
  close() {
    channel.readyState = WebSocket.CLOSED;
    send('close');
  },
};

const symbols = {
  Tab: 0xff09, Esc: 0xff1b, Enter: 0xff0d, Backspace: 0xff08, Del: 0xffff,
  '←': 0xff51, '↑': 0xff52, '→': 0xff53, '↓': 0xff54,
};
const screen = document.getElementById('screen');
let rfb, pad;
window.receive = (type, value) => {
  if (type === 'init') {
    rfb = new RFB(screen, channel, { credentials: { password: value } });
    rfb.scaleViewport = true;
    rfb.showDotCursor = true;
    rfb.addEventListener('connect', () => send('connected'));
    rfb.addEventListener('disconnect', () => send('close'));
    rfb.addEventListener('credentialsrequired', () => send('error'));
    rfb.addEventListener('securityfailure', () => send('error'));
    send('ready');
  } else if (type === 'open') {
    channel.readyState = WebSocket.OPEN;
    channel.onopen();
  } else if (type === 'data') {
    const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
    channel.onmessage({ data: bytes.buffer });
  } else if (type === 'zoom') {
    rfb.scaleViewport = !value;
    rfb.clipViewport = value;
    rfb.dragViewport = !!value && !pad;
  } else if (type === 'trackpad') {
    pad?.close();
    pad = value ? trackpad(screen.querySelector('canvas')) : undefined;
    rfb.dragViewport = rfb.clipViewport && !pad;
  } else if (type === 'rightClick') {
    pad?.rightClick();
  } else if (type === 'key') {
    if (value === 'Ctrl+Alt+Del') rfb.sendCtrlAltDel();
    else if (symbols[value]) rfb.sendKey(symbols[value]);
  } else if (type === 'text') {
    for (const ch of value) {
      const code = ch.codePointAt(0);
      rfb.sendKey(ch === '\n' ? symbols.Enter : code < 256 ? code : 0x01000000 + code);
    }
  }
};
send('loaded');

import { Buffer } from 'node:buffer';

// RFC 6143, RFB 3.8. The HTTPS fixture already checks both tickets.
// Offer SecurityType None and raw true-colour rectangles on this loopback socket.
const version = Buffer.from('RFB 003.008\n');
const width = 240;
const height = 120;
const format = Buffer.from([32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 0, 8, 16, 0, 0, 0]);

function serverInit(name) {
  const packet = Buffer.alloc(24 + name.length);
  packet.writeUInt16BE(width, 0);
  packet.writeUInt16BE(height, 2);
  format.copy(packet, 4);
  packet.writeUInt32BE(name.length, 20);
  packet.write(name, 24);
  return packet;
}

function colourBars(pixelFormat, clicked, tab) {
  const packet = Buffer.alloc(16 + width * height * 4);
  packet.writeUInt16BE(1, 2);
  packet.writeUInt16BE(width, 8);
  packet.writeUInt16BE(height, 10);
  const colours = [
    clicked ? [255, 255, 255] : [250, 80, 40],
    tab ? [60, 240, 135] : [255, 195, 30],
    [40, 100, 240],
  ];
  const row = Buffer.alloc(width * 4);
  colours.forEach(([r, g, b], index) => {
    const rgb = (r << pixelFormat[10]) | (g << pixelFormat[11]) | (b << pixelFormat[12]);
    const pixel = Buffer.alloc(4);
    if (pixelFormat[2]) pixel.writeUInt32BE(rgb);
    else pixel.writeUInt32LE(rgb);
    row.fill(pixel, index * row.length / 3, (index + 1) * row.length / 3);
  });
  return packet.fill(row, 16);
}

export function display(socket, name, record, auditPointer = false) {
  let buttons = 0;
  let buffer = Buffer.alloc(0);
  let stage = 0;
  let pixels = format;
  let clicked = false;
  let tab = false;
  socket.send(version);
  socket.on('message', (chunk) => {
    // WebSocket frames do not necessarily align with RFB messages.
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length) {
      const type = buffer[0];
      let length = [12, 1, 1][stage];
      if (stage === 3) {
        if (type === 2 && buffer.length < 4) return;
        length = type === 2 ? 4 + 4 * buffer.readUInt16BE(2) : { 0: 20, 3: 10, 4: 8, 5: 6 }[type];
        if (!length) return socket.close(1002, 'unexpected RFB message');
      }
      if (buffer.length < length) return;
      const packet = buffer.subarray(0, length);
      buffer = buffer.subarray(length);
      if (auditPointer && stage === 3 && type === 5 && packet[1] !== buttons) {
        buttons = packet[1];
        record({ buttons, x: packet.readUInt16BE(2), y: packet.readUInt16BE(4) });
      }
      if (stage === 0) {
        if (!packet.equals(version)) return socket.close(1002, 'expected RFB 3.8');
        socket.send(Buffer.from([1, 1]));
        stage++;
      } else if (stage === 1) {
        if (type !== 1) return socket.close(1002, 'unexpected RFB security type');
        socket.send(Buffer.alloc(4));
        stage++;
      } else if (stage === 2) {
        socket.send(serverInit(name));
        stage++;
      } else if (type === 0) {
        pixels = packet.subarray(4);
        if (pixels[0] !== 32 || !pixels[3]) return socket.close(1002, 'expected 32 bpp true colour');
      } else if (type === 3 && !packet[1]) {
        record(name + ' frame');
        socket.send(colourBars(pixels, clicked, tab));
      } else if (type === 5 && (packet[1] & 1) && !clicked) {
        if (packet.readUInt16BE(2) >= width || packet.readUInt16BE(4) >= height) {
          return socket.close(1002, 'pointer outside framebuffer');
        }
        record(name + ' pointer');
        clicked = true;
        socket.send(colourBars(pixels, clicked, tab));
      } else if (type === 4 && packet[1] && packet.readUInt32BE(4) === 0xff09) {
        record(name + ' Tab');
        tab = true;
        socket.send(colourBars(pixels, clicked, tab));
      }
    }
  });
}

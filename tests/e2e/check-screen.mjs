import { deepStrictEqual } from 'node:assert';
import { readFileSync } from 'node:fs';
import png from 'pngjs';

// The RFB fixture fills the width in portrait on phones and landscape on tablets.
// Sample inside each stripe, away from interpolation at edges and the centre cursor.
function sample(path) {
  const { data, width, height } = png.PNG.sync.read(readFileSync(path));
  return [1 / 6, 0.45, 5 / 6].map(x => {
    const offset = (Math.floor(height / 2) * width + Math.floor(x * width)) * 4;
    return [...data.subarray(offset, offset + 3)];
  });
}

deepStrictEqual(sample(process.argv[2]), [[250, 80, 40], [255, 195, 30], [40, 100, 240]]);
deepStrictEqual(sample(process.argv[3]), [[255, 255, 255], [60, 240, 135], [40, 100, 240]]);
console.log('Both screenshots match the expected RFB colours.');

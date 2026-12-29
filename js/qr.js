// Draws the QR code phones scan to join, here on this device, so the room's link
// is never sent to anyone else. It only does what a short link needs: bytes,
// medium error correction, sizes 1 to 6 (up to 106 characters).

// [blocks, data bytes per block, check bytes per block] for sizes 1 to 6.
const SIZES = [[1, 16, 10], [1, 28, 16], [1, 44, 26], [2, 32, 18], [2, 43, 24], [4, 27, 16]];

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Multiplication in the number system the error correction works in. */
function times(a, b) {
  let out = 0;
  for (let i = 7; i >= 0; i--) {
    out = (out << 1) ^ ((out >>> 7) * 0x11d);
    out ^= ((b >>> i) & 1) * a;
  }
  return out;
}

/** The check bytes that let a scanner repair a smudged block. */
export function checkBytes(data, count) {
  const divisor = new Array(count).fill(0);
  divisor[count - 1] = 1;
  let root = 1;
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < count; j++) divisor[j] = times(divisor[j], root) ^ (divisor[j + 1] ?? 0);
    root = times(root, 2);
  }
  const rest = new Array(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift();
    rest.push(0);
    divisor.forEach((d, i) => { rest[i] ^= times(d, factor); });
  }
  return rest;
}

/** The text packed into blocks, with check bytes, in the order they are drawn. */
function codewords(bytes, [blocks, perBlock, checks]) {
  let bits = '';
  const put = (value, length) => { bits += value.toString(2).padStart(length, '0'); };
  put(4, 4); // "these are bytes"
  put(bytes.length, 8);
  bytes.forEach((byte) => put(byte, 8));
  const room = blocks * perBlock * 8;
  put(0, Math.min(4, room - bits.length));
  if (bits.length % 8) put(0, 8 - (bits.length % 8));
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = bits.match(/.{8}/g).map((byte) => parseInt(byte, 2));
  const split = Array.from({ length: blocks }, (_, b) => data.slice(b * perBlock, (b + 1) * perBlock));
  const repair = split.map((block) => checkBytes(block, checks));
  const weave = (lists, length) => Array.from({ length }, (_, i) => lists.map((list) => list[i])).flat();
  return [...weave(split, perBlock), ...weave(repair, checks)];
}

/** Which size and mask sit beside the corner squares, with its own check bits. */
function formatBits(mask) {
  let rest = mask; // medium error correction is 00, so only the mask is left
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  return ((mask << 10) | rest) ^ 0x5412;
}

/** How hard a pattern would be to scan: long runs, solid squares, false corners. */
function penalty(grid) {
  const size = grid.length;
  const lines = [...grid, ...grid.map((_, x) => grid.map((row) => row[x]))].map((line) => line.map(Number).join(''));
  let score = 0;
  for (const line of lines) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    score += 40 * (line.match(/(?=10111010000|00001011101)/g)?.length ?? 0);
  }
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const on = grid[y][x];
      if (on) dark += 1;
      if (x && y && on === grid[y][x - 1] && on === grid[y - 1][x] && on === grid[y - 1][x - 1]) score += 3;
    }
  }
  return score + 10 * Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5);
}

/** Rows of true (dark) and false (light) squares. */
export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = SIZES.findIndex(([blocks, perBlock]) => bytes.length <= blocks * perBlock - 2) + 1;
  if (!version) throw new Error('That link is too long for the QR code.');
  const size = 17 + 4 * version;
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, on) => { grid[y][x] = !!on; fixed[y][x] = true; };

  // The dashed lines, the three big corner squares and the small one.
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, ring !== 2 && ring !== 4);
      }
    }
  }
  if (version > 1) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  const format = (mask) => {
    const value = formatBits(mask);
    const bit = (i) => (value >>> i) & 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0); // keeps those squares free of data

  // The data snakes up and down in pairs of columns from the right.
  const data = codewords(bytes, SIZES[version - 1]);
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (fixed[y][x] || i >= data.length * 8) continue;
        grid[y][x] = !!((data[i >>> 3] >>> (7 - (i & 7))) & 1);
        i += 1;
      }
    }
  }

  // Try each mask and keep the easiest one to scan.
  const flip = (mask) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x];
    }
  };
  const scores = MASKS.map((_, mask) => {
    flip(mask);
    format(mask);
    const score = penalty(grid);
    flip(mask);
    return score;
  });
  const best = scores.indexOf(Math.min(...scores));
  flip(best);
  format(best);
  return grid;
}

/** The code as a picture, with the white border scanners need. */
export function qrSvg(text, label = 'QR code to join') {
  const grid = qrMatrix(text);
  const size = grid.length + 8;
  const path = grid.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('');
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${path}"/></svg>`;
}

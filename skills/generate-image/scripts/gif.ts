// Reads every frame of a GIF, because Bun.Image decodes only the first one.

const MAX_TOTAL_PIXELS = 2 ** 27; // About 500 frames at 512x512.

export interface Animation {
  width: number;
  height: number;
  // Each frame is the whole canvas, four bytes per pixel.
  frames: { data: Uint8Array; delayMs: number }[];
}

export function decodeGif(bytes: Uint8Array): Animation {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint16(6, true);
  const height = view.getUint16(8, true);
  let offset = 13;
  const readPalette = (packed: number) => {
    if (!(packed & 0x80)) return undefined;
    const length = 3 * 2 ** ((packed & 7) + 1);
    return bytes.subarray(offset, (offset += length));
  };
  // Data comes in blocks of up to 255 bytes, each after its length.
  const readBlocks = () => {
    const blocks: Uint8Array[] = [];
    for (let length = bytes[offset++]; length > 0; length = bytes[offset++]) {
      blocks.push(bytes.slice(offset, (offset += length)));
    }
    return Bun.concatArrayBuffers(blocks, Infinity, true);
  };

  const globalPalette = readPalette(bytes[10]);
  const canvas = new Uint8Array(width * height * 4);
  const frames: Animation["frames"] = [];
  let control = { disposal: 0, delayMs: 0, clearIndex: -1 };
  while (offset < bytes.length) {
    const block = bytes[offset++];
    if (block === 0x3b) break;
    if (block === 0x21) {
      const label = bytes[offset++];
      const data = readBlocks();
      if (label === 0xf9) {
        control = {
          disposal: (data[0] >> 2) & 7,
          delayMs: (data[1] | (data[2] << 8)) * 10,
          clearIndex: data[0] & 1 ? data[3] : -1,
        };
      }
      continue;
    }
    if (block !== 0x2c) throw new Error("The GIF is damaged.");
    if ((frames.length + 1) * width * height > MAX_TOTAL_PIXELS) {
      throw new Error("The GIF is too large.");
    }

    const [left, top, frameWidth, frameHeight] = [0, 2, 4, 6].map((at) =>
      view.getUint16(offset + at, true),
    );
    const packed = bytes[offset + 8];
    offset += 9;
    const palette = readPalette(packed) ?? globalPalette;
    if (!palette) throw new Error("The GIF has no colors.");
    const codeSize = bytes[offset++];
    const indexes = decompress(readBlocks(), codeSize, frameWidth * frameHeight);
    const before = control.disposal === 3 ? canvas.slice() : undefined;
    const rows = rowOrder(frameHeight, (packed & 0x40) !== 0);
    const visit = (draw: (pixel: number, index: number) => void) => {
      for (let y = 0; y < Math.min(frameHeight, height); y += 1) {
        for (let x = 0; x < frameWidth; x += 1) {
          const [canvasX, canvasY] = [left + x, top + rows[y]];
          if (canvasX >= width || canvasY >= height) continue;
          draw((canvasY * width + canvasX) * 4, indexes[y * frameWidth + x]);
        }
      }
    };
    visit((pixel, index) => {
      if (index === control.clearIndex) return;
      canvas.set(palette.subarray(index * 3, index * 3 + 3), pixel);
      canvas[pixel + 3] = 255;
    });
    frames.push({ data: canvas.slice(), delayMs: control.delayMs });
    if (before) canvas.set(before);
    else if (control.disposal === 2) visit((pixel) => canvas.fill(0, pixel, pixel + 4));
    control = { disposal: 0, delayMs: 0, clearIndex: -1 };
  }
  return { width, height, frames };
}

// LZW: every code stands for a known run of pixels, and each new run is the previous
// one plus a pixel.
function decompress(data: Uint8Array, codeSize: number, count: number) {
  const clear = 1 << codeSize;
  const prefix = new Uint16Array(4096);
  const last = new Uint8Array(4096);
  for (let code = 0; code < clear; code += 1) last[code] = code;
  const output = new Uint8Array(count);
  const run = new Uint8Array(4097);
  let [size, next, previous, first] = [codeSize + 1, clear + 2, -1, 0];
  let [bits, buffered, written] = [0, 0, 0];
  for (const byte of data) {
    bits |= byte << buffered;
    buffered += 8;
    while (buffered >= size) {
      const code = bits & ((1 << size) - 1);
      bits >>>= size;
      buffered -= size;
      if (code === clear) {
        [size, next, previous] = [codeSize + 1, clear + 2, -1];
        continue;
      }
      if (code === clear + 1 || written >= count) return output;
      if (code > next || (code === next && previous < 0)) {
        throw new Error("The GIF is damaged.");
      }
      let length = 0;
      let current = code;
      if (code === next) {
        run[length++] = first;
        current = previous;
      }
      for (; current > clear; current = prefix[current]) run[length++] = last[current];
      run[length++] = first = last[current];
      while (length > 0 && written < count) output[written++] = run[--length];
      if (previous >= 0 && next < 4096) {
        prefix[next] = previous;
        last[next] = first;
        next += 1;
        if (next === 1 << size && size < 12) size += 1;
      }
      previous = code;
    }
  }
  return output;
}

function rowOrder(height: number, interlaced: boolean) {
  const rows = Array.from({ length: height }, (_, y) => y);
  if (!interlaced) return rows;
  const pass = (start: number, step: number) =>
    rows.filter((y) => y % step === start);
  return [...pass(0, 8), ...pass(4, 8), ...pass(2, 4), ...pass(1, 2)];
}

/**
 * Perceptual similarity primitives (V3 Part 11) — deterministic, local, and
 * cheap enough for thousands of comparisons. NO paid vision models.
 *
 * Two complementary fingerprints:
 *  - dHash (64-bit difference hash) of a 9×8 grayscale thumbnail of the
 *    ACTUAL render: catches tone/structure/block similarity.
 *  - layout fingerprint: a 6×9 occupancy grid quantized from DOM element
 *    boxes — "same boxes, same hierarchy, same image regions stay similar
 *    even when the words change" (text content abstracted away).
 */

export type GrayMatrix = number[][]; // 9 rows × 8 cols, 0..255

export function dHashFromGray(gray: GrayMatrix): string {
  let bits = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const left = gray[row]?.[col] ?? 0;
      const right = gray[row]?.[col + 1] ?? 0;
      bits += left > right ? '1' : '0';
    }
  }
  // hex for compact storage
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

export function hammingHex(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

/** 0..1 where 1 = pixel-identical thumbnails. */
export function perceptualSimilarity(a: string, b: string): number {
  return 1 - hammingHex(a, b) / 64;
}

// ---------------------------------------------------------------------------
// Layout fingerprint (geometry only — text abstracted)
// ---------------------------------------------------------------------------

export interface BoxInput {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: string; // headline | body | cta | financial | content | image
}

export const FP_COLS = 6;
export const FP_ROWS = 9;

/**
 * Quantize DOM boxes into a normalized occupancy grid (cols×rows bits per
 * kind group: text zones vs image zones) plus area ratios. Two creatives
 * with the same box layout but different words produce identical grids.
 */
export function layoutFingerprint(
  boxes: BoxInput[],
  canvas = { width: 1000, height: 1500 },
): { grid: string; textAreaRatio: number; imageAreaRatio: number; occupancyRatio: number } {
  const textCells = new Set<number>();
  const imageCells = new Set<number>();
  let textArea = 0;
  let imageArea = 0;
  for (const box of boxes) {
    const isImage = box.kind === 'image';
    if (isImage) imageArea += box.width * box.height;
    else textArea += box.width * box.height;
    for (let r = 0; r < FP_ROWS; r++) {
      for (let c = 0; c < FP_COLS; c++) {
        const cellX = (c * canvas.width) / FP_COLS;
        const cellY = (r * canvas.height) / FP_ROWS;
        const cellW = canvas.width / FP_COLS;
        const cellH = canvas.height / FP_ROWS;
        const overlapX = Math.max(
          0,
          Math.min(box.x + box.width, cellX + cellW) - Math.max(box.x, cellX),
        );
        const overlapY = Math.max(
          0,
          Math.min(box.y + box.height, cellY + cellH) - Math.max(box.y, cellY),
        );
        if (overlapX > 0 && overlapY > 0 && overlapX * overlapY > cellW * cellH * 0.15) {
          (isImage ? imageCells : textCells).add(r * FP_COLS + c);
        }
      }
    }
  }
  let bits = '';
  for (let i = 0; i < FP_COLS * FP_ROWS; i++) bits += textCells.has(i) ? '1' : '0';
  for (let i = 0; i < FP_COLS * FP_ROWS; i++) bits += imageCells.has(i) ? '1' : '0';
  const canvasArea = canvas.width * canvas.height;
  const occupied = new Set([...textCells, ...imageCells]).size;
  return {
    grid: parseInt(bits, 2)
      .toString(16)
      .padStart(Math.ceil(bits.length / 4), '0'),
    textAreaRatio: Math.round((textArea / canvasArea) * 100) / 100,
    imageAreaRatio: Math.round((imageArea / canvasArea) * 100) / 100,
    occupancyRatio: Math.round((occupied / (FP_COLS * FP_ROWS)) * 100) / 100,
  };
}

export interface LayoutFingerprintValue {
  grid: string;
  textAreaRatio: number;
  imageAreaRatio: number;
  occupancyRatio: number;
}

/** 0..1 where 1 = identical box geometry. */
export function layoutSimilarity(a: LayoutFingerprintValue, b: LayoutFingerprintValue): number {
  const gridSim = 1 - hammingHex(a.grid, b.grid) / (FP_COLS * FP_ROWS * 2);
  const ratioSim =
    1 -
    (Math.abs(a.textAreaRatio - b.textAreaRatio) +
      Math.abs(a.imageAreaRatio - b.imageAreaRatio) +
      Math.abs(a.occupancyRatio - b.occupancyRatio)) /
      3;
  return Math.max(0, Math.min(1, gridSim * 0.7 + ratioSim * 0.3));
}

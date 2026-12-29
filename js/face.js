// A player's photo and signature. Both are small pictures kept beside their
// name in the database, so they never pass through the game rules.

/** Only ever show pictures that were embedded by this game, never web addresses. */
export const safeImage = (value) => (typeof value === 'string' && value.startsWith('data:image/') ? value : '');

/** Square crop from the middle of a photo, small enough to send quickly. */
export async function squarePhoto(file, size = 200) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d').drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** The signature with its empty margins cut off, or null if nothing is drawn. */
export function trimmedSignature(pad) {
  const { width, height } = pad;
  const pixels = pad.getContext('2d').getImageData(0, 0, width, height).data;
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!pixels[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const w = right - left + 1;
  const h = bottom - top + 1;
  const scale = Math.min(1, 360 / w, 140 / h);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(w * scale));
  out.height = Math.max(1, Math.round(h * scale));
  out.getContext('2d').drawImage(pad, left, top, w, h, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

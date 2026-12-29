// Photo and signature, saved on the phone under the same keys as Jeopardy,
// so anyone who has played once arrives with theirs already filled in.
import { safeImage, squarePhoto, trimmedSignature } from '../js/face.js';

const key = (name) => `bj-face:${name.toLowerCase()}`;

export const pictures = (source) => Object.fromEntries(['photo', 'sign']
  .filter((k) => safeImage(source?.[k]))
  .map((k) => [k, source[k]]));

export const savedFace = (name) => {
  try { return pictures(JSON.parse(localStorage.getItem(key(name)))); } catch { return {}; }
};

export const keepFace = (name, face) => {
  try { localStorage.setItem(key(name), JSON.stringify(face)); } catch { /* private browsing */ }
};

// The same markup every time, so a game update never wipes a half-drawn name.
export const editor = `<section class="me">
  <img id="facephoto" alt="Your photo" hidden>
  <label class="btn">Add a photo<input type="file" accept="image/*" id="photofile" class="offscreen"></label>
  <p>Sign your name with your finger</p>
  <canvas id="pad" width="600" height="220" aria-label="Signature pad"></canvas>
  <button type="button" class="btn small" id="clearpad">Clear signature</button>
</section>`;

/** Puts the saved photo and signature back into the editor. */
export function fillEditor(face) {
  const photo = document.querySelector('#facephoto');
  if (!photo) return;
  if (face.photo) { photo.src = face.photo; photo.hidden = false; }
  const pad = document.querySelector('#pad');
  if (pad.dataset.ready || !face.sign) return;
  pad.dataset.ready = 'yes';
  const image = new Image();
  image.onload = () => {
    const scale = Math.min(2, pad.width / image.width, pad.height / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    pad.getContext('2d').drawImage(image, (pad.width - w) / 2, (pad.height - h) / 2, w, h);
  };
  image.src = face.sign;
}

/** Wires up the editor inside root. save(key, value) gets 'photo' or 'sign'. */
export function listenForFace(root, save, warn) {
  let pen = null;
  const point = (event) => {
    const pad = event.target;
    const box = pad.getBoundingClientRect();
    return [(event.clientX - box.left) * (pad.width / box.width), (event.clientY - box.top) * (pad.height / box.height)];
  };
  root.addEventListener('change', async (event) => {
    if (event.target.id !== 'photofile' || !event.target.files[0]) return;
    try {
      warn('');
      await save('photo', await squarePhoto(event.target.files[0]));
    } catch {
      warn('That picture could not be used. Try another one.');
    }
  });
  root.addEventListener('click', (event) => {
    if (event.target.id !== 'clearpad') return;
    const pad = document.querySelector('#pad');
    pad.getContext('2d').clearRect(0, 0, pad.width, pad.height);
    save('sign', null);
  });
  root.addEventListener('pointerdown', (event) => {
    if (event.target.id !== 'pad') return;
    event.preventDefault();
    event.target.setPointerCapture?.(event.pointerId);
    event.target.dataset.ready = 'yes';
    pen = event.target.getContext('2d');
    Object.assign(pen, { strokeStyle: '#fff', lineWidth: 13, lineCap: 'round', lineJoin: 'round' });
    const [x, y] = point(event);
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + 0.1, y); // so a single tap leaves a dot
    pen.stroke();
  });
  root.addEventListener('pointermove', (event) => {
    if (!pen || event.target.id !== 'pad') return;
    pen.lineTo(...point(event));
    pen.stroke();
  });
  const lift = (event) => {
    if (!pen || event.target.id !== 'pad') return;
    pen = null;
    save('sign', trimmedSignature(event.target));
  };
  root.addEventListener('pointerup', lift);
  root.addEventListener('pointercancel', lift);
}

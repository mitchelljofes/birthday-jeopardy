// The buzzer for a wrong answer, and the sounds that go with confetti, balloons
// and applause. They are worked out here rather than loaded from files.

const noise = () => Math.random() * 2 - 1;
const random = (low, high) => low + Math.random() * (high - low);
const sine = (cycles) => Math.sin(2 * Math.PI * cycles);

/** Mixes `seconds` of `wave(t)` into the track, starting `at` seconds in. */
function add(track, rate, at, seconds, wave) {
  const start = Math.floor(at * rate);
  const end = Math.min(track.length, start + Math.floor(seconds * rate));
  for (let i = start; i < end; i++) track[i] += wave((i - start) / rate);
}

/** Noise narrowed to around one pitch, which is what gives a clap its slap. */
function slap(rate, pitch) {
  const w = (2 * Math.PI * pitch) / rate;
  const alpha = Math.sin(w) / 2.4;
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
  return () => {
    const x = noise();
    const y = (alpha * (x - x2) + 2 * Math.cos(w) * y1 - (1 - alpha) * y2) / (1 + alpha);
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  };
}

/** Sets the loudest moment to `peak`. */
function level(track, peak) {
  const loudest = track.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  if (loudest) for (let i = 0; i < track.length; i++) track[i] *= peak / loudest;
  return track;
}

/** Each takes a sample rate and returns the samples of one sound. */
export const SOUNDS = {
  /** The game-show "no": two low, rough notes that clash. */
  buzzer(rate) {
    const track = new Float32Array(Math.floor(0.75 * rate));
    let soft = 0;
    add(track, rate, 0, 0.75, (t) => {
      const rough = Math.sign(sine(116 * t)) + Math.sign(sine(123 * t));
      soft += (rough - soft) * Math.min(1, 12000 / rate); // takes the harsh edge off
      return soft * Math.min(1, t / 0.01, (0.75 - t) / 0.08);
    });
    // Lower than the others: a steady tone sounds far louder than claps and pops.
    return level(track, 0.35);
  },

  /** A roomful of hands that swells and dies away. */
  applause(rate) {
    const track = new Float32Array(Math.floor(2.5 * rate));
    for (let i = 0; i < 220; i++) {
      const at = random(0, 2.3);
      const swell = Math.min(1, 0.25 + at * 3) * Math.min(1, (2.3 - at) / 0.9);
      const hand = slap(rate, random(900, 2600));
      const force = swell * random(0.4, 1);
      add(track, rate, at, 0.06, (t) => hand() * force * Math.exp(-t / 0.009));
    }
    return level(track, 0.8);
  },

  /** A party popper, then a sprinkle of sparkle. */
  confetti(rate) {
    const track = new Float32Array(Math.floor(1.9 * rate));
    for (const [at, force] of [[0, 1], [0.17, 0.6]]) {
      add(track, rate, at, 0.12, (t) => noise() * force * Math.exp(-t / 0.018));
      add(track, rate, at, 0.3, (t) => sine(60 * t + 3 * (1 - Math.exp(-t / 0.03))) * force * Math.exp(-t / 0.07));
    }
    for (let i = 0; i < 30; i++) {
      const at = random(0.2, 1.5);
      const pitch = random(2200, 5200);
      add(track, rate, at, 0.3, (t) => sine(pitch * t) * 0.16 * Math.min(1, t / 0.004) * Math.exp(-t / 0.07));
    }
    return level(track, 0.7);
  },

  /** Bouncy rising bloops, one after another. */
  balloons(rate) {
    const track = new Float32Array(Math.floor(2.1 * rate));
    for (let i = 0; i < 8; i++) {
      const at = i * 0.2 + random(0, 0.07);
      const pitch = random(260, 520);
      // Climbs to a bit over twice the starting pitch, like something lifting off.
      add(track, rate, at, 0.3, (t) => sine(pitch * (t + 2.6 * t * t)) * Math.min(1, t / 0.015) * Math.exp(-t / 0.09));
    }
    return level(track, 0.6);
  },
};

let context = null;

/**
 * Browsers stay silent until someone taps or clicks the page, so this listens
 * for that. With `ask`, a button says so until it happens (the TV is rarely touched).
 */
export function listenForSound(ask) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (context || !Audio) return;
  context = new Audio();
  const wake = () => { if (context.state !== 'running') context.resume(); };
  for (const type of ['click', 'keydown', 'pointerup', 'touchend']) document.addEventListener(type, wake, true);
  if (!ask) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn primary soundask';
  button.textContent = '🔊 Click for sound';
  const show = () => { button.hidden = context.state === 'running'; };
  context.addEventListener('statechange', show);
  show();
  document.body.append(button);
}

/** Plays nothing if the page is still silent, so a sound never arrives late. */
export function playSound(name) {
  if (context?.state !== 'running') return;
  const samples = SOUNDS[name](context.sampleRate);
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
}

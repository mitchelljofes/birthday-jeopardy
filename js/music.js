// The thinking music for Final Jeopardy: an original little tune, worked out here
// rather than loaded from a file. It stays silent until someone asks for it.

import { FINAL_SECONDS } from './game.js';

const BEAT = FINAL_SECONDS / 48; // twelve bars of four
const sine = (cycles) => Math.sin(2 * Math.PI * cycles);
/** Semitones above or below the A over middle C. */
const hertz = (semitones) => 440 * 2 ** (semitones / 12);

// One entry per bar: the bass note, then the melody as [beat, semitone].
const BARS = [
  [-19, [[0, -7], [1, -4], [2, 0], [2.5, -2], [3, -4]]],
  [-26, [[0, -2], [1.5, 1], [3, -2]]],
  [-19, [[0, 0], [1, -4], [2, -7], [3.5, -4]]],
  [-24, [[0, -5], [1, -8], [2, -5]]],
  [-19, [[0, -7], [1, -4], [2, 0], [2.5, 3], [3, 5]]],
  [-26, [[0, 1], [1.5, -2], [3, 1]]],
  [-21, [[0, 3], [1, -2], [2, -5], [3, -2]]],
  [-28, [[0, -4], [1, 0], [2, 3], [3, 0]]],
  [-23, [[0, 5], [1, 1], [2, -4], [3, 1]]],
  [-26, [[0, -2], [1, 1], [2, 5], [3, 1]]],
  [-24, [[0, 4], [1, 0], [2, -5], [2.5, -8], [3, -5], [3.5, 0]]],
  [-19, [[0, 5], [1, 0], [2, 5], [3, 17]]],
];

/** The samples of the whole tune, FINAL_SECONDS long. */
export function tune(rate) {
  const track = new Float32Array(Math.floor(FINAL_SECONDS * rate));
  const add = (at, seconds, wave) => {
    const start = Math.floor(at * rate);
    const end = Math.min(track.length, start + Math.floor(seconds * rate));
    for (let i = start; i < end; i++) {
      const t = (i - start) / rate;
      // The short fades at both ends stop each note clicking.
      track[i] += wave(t) * Math.min(1, t / 0.005, (end - i) / (0.02 * rate));
    }
  };
  BARS.forEach(([bass, melody], bar) => {
    const from = bar * 4 * BEAT;
    for (const beat of [0, 2]) {
      const low = hertz(bass + (beat ? 7 : 0));
      add(from + beat * BEAT, 0.9, (t) => sine(low * t) * 0.7 * Math.exp(-t / 0.3));
    }
    // A clock-like tick and tock.
    for (let beat = 0; beat < 4; beat++) {
      const wood = beat % 2 ? 1150 : 1500;
      add(from + beat * BEAT, 0.08, (t) => sine(wood * t) * 0.3 * Math.exp(-t / 0.012));
    }
    for (const [beat, note] of melody) {
      const f = hertz(note);
      add(from + beat * BEAT, 0.6, (t) => (sine(f * t) + 0.3 * sine(2 * f * t) + 0.1 * sine(3 * f * t)) * 0.6 * Math.exp(-t / 0.22));
    }
  });
  const loudest = track.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  for (let i = 0; i < track.length; i++) track[i] *= 0.4 / loudest;
  return track;
}

// One note for each seat, so a buzz can be told apart by ear.
const BUZZ_NOTES = [-12, -9, -7, -5, -2, 0, 3, 5];

/** A short, bright buzz in the note belonging to that seat. */
export function buzzTone(rate, seat) {
  const track = new Float32Array(Math.floor(0.4 * rate));
  const f = hertz(BUZZ_NOTES[Math.max(0, seat) % BUZZ_NOTES.length]);
  for (let i = 0; i < track.length; i++) {
    const t = i / rate;
    const wave = sine(f * t) + sine(3 * f * t) / 3 + sine(5 * f * t) / 5;
    track[i] = 0.4 * wave * Math.min(1, t / 0.005, (0.4 - t) / 0.08);
  }
  return track;
}

export function musicPlayer(win = window) {
  const Audio = win.AudioContext || win.webkitAudioContext;
  let context = null;
  let buffer = null;
  let source = null;
  let playing = null; // which countdown the tune belongs to
  let on = false;

  const stop = () => {
    source?.stop();
    source = null;
    playing = null;
  };

  return {
    available: !!Audio,
    get on() { return on; },
    /** Call from a click: browsers stay silent until then. */
    toggle() {
      on = !on;
      if (on) {
        context ??= new Audio();
        context.resume();
      } else stop();
    },
    /** Plays the part of the tune that fits the time left, once per countdown. */
    play(endsAt, now) {
      if (!on || playing === endsAt) return;
      stop();
      const left = (endsAt - now) / 1000;
      if (left <= 0) return;
      if (!buffer) {
        const samples = tune(context.sampleRate);
        buffer = context.createBuffer(1, samples.length, context.sampleRate);
        buffer.copyToChannel(samples, 0);
      }
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.start(0, Math.max(0, FINAL_SECONDS - left));
      playing = endsAt;
    },
    /** Sounds once when someone buzzes in, and leaves any music running. */
    buzz(seat) {
      if (!on) return;
      const samples = buzzTone(context.sampleRate, seat);
      const hit = context.createBuffer(1, samples.length, context.sampleRate);
      hit.copyToChannel(samples, 0);
      const voice = context.createBufferSource();
      voice.buffer = hit;
      voice.connect(context.destination);
      voice.start();
    },
    stop,
  };
}

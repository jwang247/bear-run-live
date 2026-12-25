import {stageMedia} from './game.mjs';

// One cadence for the canvas, the encoder and Studio's 45 Hz video output.
export const VIDEO_FPS = 45;

// An audio packet alone isn't evidence that the canvas is still rendering.
export const outputTimeoutMs=1200;
export const nativeGraceMs=5000;
// Only the child process with a live private pipe gets this longer window.
export const pipeGraceMs=15000;
export function outputFresh(last,now){
  return Number.isFinite(last) && now>=last && now-last<outputTimeoutMs;
}

// Preview only. Draw on a display refresh, never on an independent 33 ms
// timer. Tolerate fractional timestamps at 60 Hz and skip alternate refreshes
// at 120 Hz. After a slow frame, draw once at the current time.
export function previewClock(paint,request=requestAnimationFrame){
  let last=-Infinity;
  function frame(stamp){
    request(frame);
    if(stamp-last<1000/60-1)return;
    last=stamp;
    paint(stamp);
  }
  request(frame);
}

export function motionClock() {
  let time, previousIndex, previousDraw, round, paused, warmup;
  return function sample(state, received, now, frameIndex) {
    const warming=!!state.lobby;
    const base=warming?state.lobby.time:state.now;
    const stopped=state.paused||(state.source?.connected===false&&!stageMedia(state));
    const age = Math.max(0, (now - received) / 1000);
    const target = base + (stopped ? 0 : Math.min(.32, age));
    const audioStep = Number.isInteger(frameIndex) && Number.isInteger(previousIndex)
      && frameIndex > previousIndex;
    const step = audioStep ? (frameIndex - previousIndex) / VIDEO_FPS
      : Math.max(0, (now - previousDraw) / 1000);
    const predicted = time + step;
    if (time === undefined || stopped || paused || state.round !== round || warming!==warmup ||
        step > .32 || Math.abs(target - predicted) > .18) {
      time = target;
    } else {
      // Absorb small timing errors gradually. A delayed packet must never
      // rewind a stride or make the runner jump an extra frame.
      const adjustment = Math.min(.001, Math.max(-.001, (target - predicted) * .08));
      time = Math.min(base + .32, Math.max(base, time, predicted + adjustment));
    }
    previousIndex = frameIndex;
    previousDraw = now;
    round = state.round;
    paused = stopped;
    warmup = warming;
    return time;
  };
}

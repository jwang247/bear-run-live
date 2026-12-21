// One cadence for the canvas, the encoder and Studio's 45 Hz video output.
export const VIDEO_FPS = 45;

// An audio packet alone isn't evidence that the canvas is still rendering.
export const outputTimeoutMs=1200;
export function outputFresh(last,now){
  return Number.isFinite(last) && now>=last && now-last<outputTimeoutMs;
}

export function motionClock() {
  let time, previousIndex, previousDraw, round, paused;
  return function sample(state, received, now, frameIndex) {
    const age = Math.max(0, (now - received) / 1000);
    const target = state.now + (state.paused ? 0 : Math.min(.32, age));
    const audioStep = Number.isInteger(frameIndex) && Number.isInteger(previousIndex)
      && frameIndex > previousIndex;
    const step = audioStep ? (frameIndex - previousIndex) / VIDEO_FPS
      : Math.max(0, (now - previousDraw) / 1000);
    const predicted = time + step;
    if (time === undefined || state.paused || paused || state.round !== round ||
        step > .32 || Math.abs(target - predicted) > .18) {
      time = target;
    } else {
      // Absorb small timing errors gradually. A delayed packet must never
      // rewind a stride or make the runner jump an extra frame.
      const adjustment = Math.min(.001, Math.max(-.001, (target - predicted) * .08));
      time = Math.min(state.now + .32, Math.max(state.now, time, predicted + adjustment));
    }
    previousIndex = frameIndex;
    previousDraw = now;
    round = state.round;
    paused = state.paused;
    return time;
  };
}

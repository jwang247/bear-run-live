import { drawBear } from './bears.mjs';
import { oval, box, grad, TAU } from './field.mjs';
import { STEP_SECONDS } from './game.mjs';

// Local artwork faces right. Ground, occupants and accessories all share the
// same mirror transform, so they stay together as the runner takes a bend.
const ink = '#592718', gold = '#ffd74a', light = '#fff6b5';
const paths = new Map();
function shape(c, d, fill, stroke = ink, width = 1.6) {
  let path = paths.get(d);
  if (!path) {
    path = new Path2D(d);
    paths.set(d, path);
  }
  if (fill) { c.fillStyle = fill; c.fill(path); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(path); }
}
function sides(c, draw) {
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    draw(sign);
    c.restore();
  }
}
function glint(c, x, y, r, t) {
  c.save();
  c.translate(x, y);
  const size = r * (.68 + .32 * Math.sin(t * 7));
  c.scale(size, size);
  shape(c, 'M0 -1 Q.12 -.13 .78 0 Q.12 .13 0 1 Q-.12 .13 -.78 0 Q-.12 -.13 0 -1Z', '#fffde6', '#ffd248', .17);
  c.restore();
}
function jewel(c, x, y, radius, fill) {
  oval(c, x, y, radius, radius, ink);
  oval(c, x, y, radius * .76, radius * .76, fill);
  oval(c, x - radius * .24, y - radius * .29, radius * .23, radius * .2, '#fff9d6');
}
function paw(c, x, y, white, r = 2.9) {
  oval(c, x, y, r + .9, r + .7, ink);
  oval(c, x, y, r, r - .2, white ? '#fffaf3' : '#e6b090');
}

function wheel(c, x, t) {
  c.save();
  c.translate(x, 23);
  oval(c, 0, 0, 13, 13, '#211929');
  oval(c, 0, 0, 11.2, 11.2, '#3a3340');
  oval(c, 0, 0, 9.3, 9.3, gold);
  oval(c, 0, 0, 7.6, 7.6, '#3d2d38');
  c.rotate(t * 6.1);
  for (let i = 0; i < 5; i++) {
    shape(c, 'M-1.5 -1 L-1 -8 L2.7 -7 L.9 0Z', '#fff2bd', null);
    c.rotate(TAU / 5);
  }
  jewel(c, 0, 0, 3.5, '#f39b14');
  c.restore();
}

function tycoon(c, white, t) {
  oval(c, 1, 34.5, 56, 3.4, '#59261339');
  // The suspension moves independently of the wheels.
  c.save();
  c.translate(0, Math.sin(2 * Math.PI * t / STEP_SECONDS) * .54);
  const body = grad(c, 3, 29, '#fff9a8', '#ffdc34', '#ffb307', '#e47a0d');
  const steel = '#211c2c';
  shape(c, 'M-55 15 L-54 2 L-40 0 L-35 -11 Q-34 -14 -29 -13 L-15 -7 L-7 12 L19 10 L28 17Z', '#6f2930');
  shape(c, 'M-54 9 L-57 1 L-60 1 L-60 -3 L-38 -3 L-36 1 L-49 2 L-47 8Z', gold);
  shape(c, 'M-42 5 Q-41 -7 -35 -9 L-31 -8 L-32 8Z', '#df4943', ink, 1.2);

  c.save();
  c.translate(-10, -6);
  drawBear(c, 0, 0, 57, {white, pose: 'stand', time: t});
  // Tuxedo, silk lapels, collar and bow tie.
  shape(c, 'M-19 24 Q-20 11 -12 8 Q-2 11 12 8 Q19 10 23 18 L16 25Z', '#29283a', steel);
  shape(c, 'M-9 9 L0 22 L9 9 Q0 11 -9 9Z', '#fffffa', null);
  shape(c, 'M-12 9 L-15 13 L-10 14 L-11 17 L0 24 L-8 9 M12 9 L15 13 L10 14 L11 17 L0 24 L8 9', '#545064', steel, 1);
  shape(c, 'M-5 10 L0 12 L5 10 L5 15 L0 13 L-5 15Z', '#e64332', ink, .9);
  // Two separate reflective lenses keep the bear's original cheeks and mouth.
  c.translate(0, white ? -5.5 : -4.3);
  shape(c, 'M-21 -4 Q-2 -6 0 -3 Q3 -6 21 -4 L21 -1 L19 -1 Q18 7 11 7 Q4 7 2 -1 L-2 -1 Q-4 7 -11 7 Q-18 7 -19 -1 L-21 -1Z', steel, '#19121d', 1.2);
  shape(c, 'M-10 -2 L-14 2 M-6 -2 L-8 .2 M13 -2 L9 2 M16 -2 L14 .3', null, '#b5d8ec', 1.25);
  c.restore();

  shape(c, 'M10 18 L16 5 M11 5 L19 10', null, steel, 3.4);
  shape(c, 'M-3 11 Q5 6 10 8 L11 13 L-3 16Z', '#29283a', steel, 1);
  paw(c, 10.7, 8.7, white);
  shape(c, 'M18 12 L12 -7 Q11 -10 15 -8 L32 11Z', '#97e5ef', '#40283a', 1.8);
  shape(c, 'M15 -6 L21 7', null, 'white', 1.7);
  shape(c, 'M-57 22 Q-60 12 -55 5 Q-47 2 -33 5 L-22 11 L12 11 L25 7 Q51 8 58 15 L60 23 L57 28 L-52 28Z', body, ink, 2);
  shape(c, 'M-55 9 L-47 9 L-44 13 L-56 13Z', '#ff4443', ink, 1.2);
  shape(c, 'M-19 14 L-15 22 L10 22 L21 12 L14 14Z', '#ffcf2c', '#bd680a', 1.25);
  shape(c, 'M-26 6 L-21 11 H8 M28 9 Q46 10 51 13 M-8 16 H6', null, '#ffffbf', 2);
  shape(c, 'M-13 25 H13 L17 21 L11 28 H-14Z M49 23 L60 20 L59 26 L46 27Z', '#51303a', null);
  shape(c, 'M47 13 L58 15 L58 18 L52 18Z', '#f0ffff', ink, 1.2);
  shape(c, 'M-21 15 L-14 16 L-11 21 L-18 20Z', '#563136', null);
  box(c, 10, 7.2, 11, 5.3, 2.5, '#f5a615', ink, 1.3);
  paw(c, -20, 11, white, 3.2);
  c.restore();
  wheel(c, -35, t);
  wheel(c, 33, t);
  glint(c, 44, 9, 6, t);
  glint(c, -45, -15, 6.4, t + .4);
  glint(c, 24, -18, 4.8, t + .2);
}

function porter(c, x, y, size, white, t, phase) {
  c.save();
  c.translate(x, y);
  c.scale(size / 26, size / 26);
  drawBear(c, 0, 0, 26, {white, pose:'run', time: t + phase, strideTime:t + phase});
  shape(c, 'M-8 -9 Q0 -12 8 -9 L9 -7 Q0 -9 -9 -7Z', '#ec3235', ink, .9);
  shape(c, 'M-8 -9 L-11 -11 L-9 -7 L-12 -5 L-7 -6Z', '#fb4d32', ink, .8);
  shape(c, 'M-6 3 Q0 6 6 3 L5 9 L-5 9Z', '#dc3625', ink, .9);
  shape(c, 'M-4 5 L0 8 L4 5', null, gold, 1.4);
  c.restore();
}

function sovereign(c, white, t) {
  drawBear(c, 0, 2, 47, {pose: 'stand', white, time: t});
  // Gold ceremonial robe with crossed red collar and a coiled dragon badge.
  shape(c, 'M-13 9 Q-20 10 -21 20 L-10 22 L0 20 L10 22 L21 20 Q20 10 13 9 L9 8 Q0 11 -9 8Z',
    grad(c, 8, 23, '#fff993', '#ffcd17', '#eb7900'), ink, 1.4);
  shape(c, 'M-9 8 L0 14 L9 8 M-14 11 L-12 18 M14 11 L12 18', null, '#b42b18', 2);
  oval(c, 0, 17.3, 5.1, 4.7, '#d4301a');
  shape(c, 'M-2 15 Q3 12 3 17 Q3 21 -1 20 Q-4 19 -2 17 L.5 17 M0 15 L-1 13', null, light, 1.4);
  paw(c, -15.3, 18.5, white, 2.6);
  paw(c, 15.3, 18.5, white, 2.6);
  // A winged imperial cap, jade seal and hanging gold beads.
  shape(c, 'M-14 -17 Q-13 -27 0 -27 Q13 -27 14 -17 Q0 -20 -14 -17Z', '#492438', ink, 1.5);
  shape(c, 'M-19 -27 L-14 -31 H14 L19 -27 L16 -24 H-16Z', '#452439', '#521f17', 1.4);
  shape(c, 'M-17 -26 H17 M-12 -18 Q0 -21 12 -18', null, gold, 2.1);
  for (const i of [-2,-1,0,1,2]) {
    const x = i * 7.5;
    const end = -20 + Math.abs(i) * 1.8;
    const swing = Math.sin(t * 6 + i * .2) * .7;
    c.beginPath(); c.moveTo(x, -26); c.lineTo(x + swing, end);
    c.lineWidth = 1.2; c.strokeStyle = '#ffc92e'; c.stroke();
    oval(c, x + swing, end, 1.4, 1.4, light);
  }
  jewel(c, 0, -20.5, 3.4, '#19cbb0');
}

function emperor(c, white, t) {
  const phase = t * Math.PI / STEP_SECONDS;
  const lift = Math.sin(phase * 2) * 1.32;
  oval(c, 0, 40, 52, 6.8, '#5b231a30');
  for (const sign of [-1, 1]) {
    oval(c, sign * 51, 28, 10.5, 2.7, '#5b231a40');
    oval(c, sign * 34, 45, 12, 2.8, '#5b231a40');
    porter(c, sign * 51, 15, 24, white, t, sign < 0 ? STEP_SECONDS : 0);
  }
  c.save();
  c.translate(0, lift);
  box(c, -62, 17, 124, 4.6, 2.3, '#c33b16', ink, 1.5);
  shape(c, 'M-60 18 H60', null, '#ffbc45', 1.2);
  for (const sign of [-1, 1]) {
    paw(c, sign * 46, 19.6, white, 2.2);
    jewel(c, 60 * sign, 19.3, 3.2, gold);
  }
  // Lacquered box, canopy and raised silk curtains.
  box(c, -31, -32, 62, 60, 5, '#9d1522', ink, 2.2);
  box(c, -26, -28, 52, 52, 6, '#6b1422', '#ffbf37', 1.8);
  sides(c, sign => {
    shape(c, 'M10 -29 L30 -31 L30 20 L20 20 L25 1 Q13 -4 10 -29Z',
      grad(c, -29, 20, '#fa6854', '#df1724', '#ab0f21'), ink, 1.1);
    shape(c, 'M17 -28 Q17 -14 26 0 L24 15 M28 -29 V18', null, '#ff7b46', 1.5);
    box(c, 21, -3, 11, 4.5, 1.7, gold, ink, 1);
    c.save();
    c.translate(35, -28);
    c.rotate(.07 + .12 * Math.sin(phase + sign));
    shape(c, 'M0 0 V8 M-2 14 L-3 22 M0 15 V24 M2 14 L3 22', null, '#9a3017', 2.2);
    shape(c, 'M0 1 V8 M-2 14 L-3 21 M0 15 V23 M2 14 L3 21', null, gold, 1.2);
    box(c, -4.6, 5, 9.2, 11, 4.2, '#ff4224', ink, 1.35);
    box(c, -3.4, 4.7, 6.8, 2.2, 1, gold);
    box(c, -3.4, 14, 6.8, 2.2, 1, gold);
    oval(c, -1.8, 9.7, 1, 2.2, '#ffc88d');
    c.restore();
  });
  shape(c, 'M-39 -36 Q-31 -28 -12 -41 Q0 -45 12 -41 Q31 -28 39 -36 Q38 -26 26 -26 H-26 Q-38 -26 -39 -36Z',
    grad(c, -44, -26, '#ff9657', '#ec3324', '#932017'), ink, 2);
  shape(c, 'M-37 -33 Q-27 -29 -13 -37 M37 -33 Q27 -29 13 -37 M-7 -40 L-15 -30 M7 -40 L15 -30 M0 -40 V-30',
    null, gold, 1.7);
  shape(c, 'M-37 -32 Q-34 -28 -26 -28 H26 Q34 -28 37 -32', null, '#ffe370', 2.4);
  jewel(c, 0, -44.2, 3.8, gold);
  sovereign(c, white, t);
  box(c, -30, 21, 60, 10, 3, '#be1f21', ink, 1.6);
  box(c, -32, 19.8, 64, 3.8, 1.6, '#ffca25', ink, 1.2);
  shape(c, 'M-23 28 H-14 L-10 25 H-5 M23 28 H14 L10 25 H5', null, gold, 1.6);
  jewel(c, 0, 26.8, 4.4, '#1bb8a1');
  shape(c, 'M-18 30 L-21 36 H21 L18 30', '#a71f1b', ink, 1.2);
  glint(c, -43, -23, 5.3, t);
  glint(c, 43, -36, 5.2, t + .5);
  c.restore();
  for (const sign of [-1,1]) porter(c, sign * 34, 31, 27, white, t, sign > 0 ? STEP_SECONDS : 0);
  c.save();
  c.translate(0, lift);
  box(c, -46, 34, 92, 4.5, 2.2, '#bc371b', ink, 1.6);
  shape(c, 'M-44 35 H44', null, gold, 1.3);
  for (const sign of [-1, 1]) {
    jewel(c, sign * 45, 36.3, 3.1, gold);
    paw(c, sign * 29, 36.8, white, 2.4);
    paw(c, sign * 39, 36.8, white, 2.4);
  }
  c.restore();
}

// Half-extents of the complete animated artwork, including porters and shadows.
export const rideExtents = {
  emperor: {half:65, h:50},
  tycoon: {half:63, h:39},
};

export function drawRide(c, kind, x, y, dir, white, t, scale = 1) {
  if (kind !== 'emperor' && kind !== 'tycoon') return;
  c.save();
  c.translate(x, y);
  c.scale(dir < 0 ? -scale : scale, scale);
  c.lineCap = c.lineJoin = 'round';
  if (kind === 'emperor') emperor(c, white, t);
  else tycoon(c, white, t);
  c.restore();
}

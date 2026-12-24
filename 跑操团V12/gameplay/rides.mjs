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
function glint(c, x, y, r, t, rim = '#ffd248') {
  c.save();
  c.translate(x, y);
  const size = r * (.68 + .32 * Math.sin(t * 7));
  c.scale(size, size);
  shape(c, 'M0 -1 Q.12 -.13 .78 0 Q.12 .13 0 1 Q-.12 .13 -.78 0 Q-.12 -.13 0 -1Z', '#fffde6', rim, .17);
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

const midnight='#221b49',ice='#aafaff';
function wheel(c, x, t) {
  c.save();
  c.translate(x, 23);
  oval(c, 0, 0, 13, 13, '#141126');
  oval(c, 0, 0, 11, 11, '#5369ef');
  oval(c, 0, 0, 10, 10, '#58f1ff');
  oval(c, 0, 0, 8.7, 8.7, midnight);
  // Directional forged spokes rotate with the tyre, the rim highlight stays put.
  c.save();
  c.rotate(t*6.1);
  for(let i=0;i<5;i++){
    shape(c,'M-1 0 Q-4 -4 0 -9 L3 -8 Q0 -5 1 0Z','#ffce4b',null);
    c.rotate(TAU/5);
  }
  c.restore();
  shape(c,'M-9 -5 Q-6 -11 3 -10',null,'#fffef9',1.7);
  jewel(c,0,0,3.5,'#ff9d20');
  c.restore();
}

function driver(c, white, t) {
  c.save();
  c.translate(-10,-7);
  drawBear(c,0,0,57,{white,pose:'stand',time:t});
  // Midnight jacket and a silk bow above the door sill.
  shape(c,'M-19 24 Q-20 11 -12 8 Q-2 11 12 8 Q19 10 23 18 L16 25Z','#212139',midnight);
  shape(c,'M-9 8 L0 21 L9 8 Q0 11 -9 8Z','#fffef7',null);
  shape(c,'M-12 9 L-15 12 L-10 13 L-11 16 L0 23 L-8 9 M12 9 L15 12 L10 13 L11 16 L0 23 L8 9','#575776',midnight,1);
  shape(c,'M-5 10 L0 12 L5 10 L5 15 L0 13 L-5 15Z','#ed263d',ink,.9);
  jewel(c,0,12.5,1.8,gold);
  c.translate(0,white?-5.5:-4.3);
  // The moving glints are attached to the lenses, even through suspension travel.
  shape(c,'M-21 -4 Q-2 -6 0 -3 Q3 -6 21 -4 L21 -1 L19 -1 Q18 7 11 7 Q4 7 2 -1 L-2 -1 Q-4 7 -11 7 Q-18 7 -19 -1 L-21 -1Z',
    grad(c,-5,7,'#5346b7','#110f29','#291e49'),'#19121d',1.4);
  const sweep=2.3*Math.sin(t*3);
  c.translate(sweep,0);
  shape(c,'M-10 -2 L-14 2 M-6 -2 L-8 .2 M12 -2 L8 2 M15 -2 L13 .3',null,ice,1.6);
  c.restore();
}

function tycoon(c, white, t) {
  const pulse=Math.sin(t*6);
  oval(c,0,34.6,57,3.6,'#1c104679');
  oval(c,0,33,52+3*pulse,3.3,'#4e26ffb8');
  oval(c,0,32,47,2.5,'#4bf5ff');
  // Cooled chrome, luminous sill and a swept carbon wing.
  c.save();
  c.translate(0,Math.sin(TAU*t/STEP_SECONDS)*.66);
  shape(c,'M-55 15 L-54 2 L-40 0 L-35 -11 Q-34 -14 -29 -13 L-15 -7 L-7 12 L19 10 L28 17Z',midnight);
  shape(c,'M-54 8 L-57 -2 L-61 -3 L-61 -8 L-40 -6 L-35 -1 L-50 -1 L-46 6Z','#4741c6',midnight);
  shape(c,'M-60 -7 L-41 -5 M-56 -2 L-53 4',null,ice,1.9);
  shape(c,'M-42 5 Q-41 -7 -35 -9 L-31 -8 L-32 8Z','#b82457',midnight,1.2);
  driver(c,white,t);
  shape(c,'M10 18 L16 5 M11 5 L19 10',null,midnight,3.4);
  shape(c,'M-3 11 Q5 6 10 8 L11 13 L-3 16Z','#29283a',midnight,1);
  paw(c,10.7,8.7,white);
  shape(c,'M18 12 L12 -7 Q11 -10 15 -8 L32 11Z',grad(c,-8,11,ice,'#67d4ff','#443ec4'),midnight,1.8);
  shape(c,'M15 -6 L21 7',null,'white',1.7);
  const body=grad(c,3,30,'#e0ffff','#668bff','#5845ee','#8829d7','#30135f');
  shape(c,'M-59 23 L-56 6 Q-49 1 -34 4 L-21 10 L14 10 L29 6 Q49 7 58 15 L61 24 L57 29 H-54Z',body,midnight,2);
  shape(c,'M-56 9 L-46 9 L-42 14 L-57 14Z','#ff256d',midnight,1.3);
  shape(c,'M-54 11 H-47',null,'#ffeedf',1.4);
  shape(c,'M-22 14 L-7 16 L-15 26 L-20 24Z M49 21 L59 20 L60 25 L46 26Z',midnight,null);
  shape(c,'M-11 24 L0 17 L18 13 L9 22Z','#1c40ac',null);
  shape(c,'M-27 7 L-21 10 H8 M28 8 Q44 9 52 13 M-19 27 H16 M48 27 L59 25',null,ice,2);
  shape(c,'M-13 23 L0 16 L20 12 L7 17 L13 17 L-3 22 L1 19Z','#69f6ff',null);
  shape(c,'M47 13 L58 15 L59 19 L52 18Z','#f0ffff',midnight,1.2);
  box(c,10,6.4,11,5.3,2.5,'#7f55ff',midnight,1.3);
  paw(c,-20,10.5,white,3.2);
  // A golden comet rides the star trail on the door.
  shape(c,'M-4 12 L-2 16 L3 17 L-1 20 L0 25 L-4 22 L-9 25 L-8 20 L-12 17 L-7 16Z',gold,midnight,1.1);
  glint(c,55,16,6,t,'#56faff');
  c.restore();
  wheel(c,-35,t);
  wheel(c,33,t);
  glint(c,39,7,5,t+.4);
  glint(c,-44,-21+2*pulse,7.4,t+.28,ice);
  glint(c,22,-20-2*pulse,6.8,t+.15);
  // Curving starlight leaves the nose, staying inside the wing mirrors.
  c.save();
  c.translate(42+Math.cos(t*5)*3,-5+2*pulse);
  shape(c,'M-14 -5 Q-4 -5 1 1 M-5 -6 L-2 -5',null,ice,1.8);
  glint(c,1,1,5.7,t+.29,'#54eafa');
  c.restore();
}

function porter(c, x, y, size, white, t, phase) {
  c.save();
  c.translate(x, y);
  c.scale(size / 26, size / 26);
  drawBear(c, 0, 0, 26, {white, pose:'run', time: t + phase, strideTime:t + phase});
  shape(c, 'M-8 -9 Q0 -12 8 -9 L9 -7 Q0 -9 -9 -7Z', '#ec3235', ink, .9);
  shape(c, 'M-8 -9 L-11 -11 L-9 -7 L-12 -5 L-7 -6Z', '#fb4d32', ink, .8);
  shape(c, 'M-7 -8 Q0 -10 7 -8', null, gold, 1);
  shape(c, 'M-6 3 Q0 6 6 3 L5 9 L-5 9Z', '#dc3625', ink, .9);
  shape(c, 'M-4 5 L0 8 L4 5', null, gold, 1.4);
  c.restore();
}

function sovereign(c, white, t) {
  drawBear(c, 0, 2, 47, {pose: 'stand', white, time: t});
  // Gold ceremonial robe with crossed red collar and a coiled dragon badge.
  shape(c, 'M-13 9 Q-20 10 -21 20 L-10 22 L0 20 L10 22 L21 20 Q20 10 13 9 L9 8 Q0 11 -9 8Z',
    grad(c, 8, 23, '#fff993', '#ffcd17', '#eb7900'), ink, 1.4);
  shape(c, 'M-10 8 L0 14 L10 8 M-14 11 L-12 18 M14 11 L12 18', null, '#b42b18', 2);
  sides(c,()=>{
    shape(c,'M6 15 Q8 12 10 14 Q12 16 9 17 M14 12 L18 15',null,light,1.65);
  });
  oval(c, 0, 16.4, 5.4, 5.3, '#b2230e');
  shape(c, 'M-3 15 Q-3 13 0 13 Q4 13 3 17 Q2 20 -2 19 Q-4 17 -1 16 H.4 L0 15 M-2 14 L-3 12', null, light, 1.45);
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

// The two gilded ridge dragons frame the canopy without covering the rider.
function roofDragon(c){
  const gilding=grad(c,-44,-26,'#fffcb1','#ffcd23','#f2990e');
  shape(c,'M10 -36 Q19 -35 25 -34 L20 -41 L32 -36 L30 -44 L38 -38 L40 -43 L45 -37 L51 -37 Q54 -34 51 -30 L41 -30 Q32 -23 24 -27 L13 -30Z',
    gilding,ink,1.65);
  shape(c,'M25 -31 Q29 -28 34 -31 M35 -35 L41 -37 M48 -34 L50 -34',null,ink,1.5);
  shape(c,'M35 -33 C40 -26 47 -29 51 -24 Q48 -29 41 -29',gold,'#aa4612',1.1);
  oval(c,40,-34.3,1.7,1.9,ink);
  oval(c,40.6,-34.9,.6,.6,light);
  shape(c,'M41 -30 Q44 -26 49 -29 M21 -35 L23 -32',null,light,1.7);
}

function pennant(c,phase,sign){
  c.save();
  c.scale(sign,1);
  c.translate(53,6);
  c.rotate(.08+.048*Math.sin(phase+sign));
  shape(c,'M0 0 V-26',null,ink,2.5);
  shape(c,'M0 -24 Q-6 -28 -12 -24 V-5 L-7 -9 L-1 -6Z',
    grad(c,-24,-5,'#ff5530','#bf1124','#ed271f'),ink,1.5);
  shape(c,'M-2 -21 Q-6 -24 -11 -21 M-11 -9 L-7 -12 L-2 -9',null,gold,1.5);
  shape(c,'M-6 -21 L-3 -17 L-6 -13 L-9 -17Z',light,null);
  jewel(c,0,-26,2.8,gold);
  c.restore();
}

function emperor(c, white, t) {
  const phase = t * Math.PI / STEP_SECONDS;
  const lift = Math.sin(phase * 2) * 1.32;
  oval(c, 0, 40, 52, 6.8, '#5b231a30');
  for (const sign of [-1, 1]) {
    oval(c, sign * 51, 28, 10.5, 2.7, '#5b231a40');
    oval(c, sign * 34, 45, 12, 2.8, '#5b231a40');
    pennant(c,phase,sign);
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
    c.rotate(.13 * sign + .14 * Math.sin(phase + sign));
    shape(c, 'M0 0 V8 M-2 14 L-3 22 M0 15 V24 M2 14 L3 22', null, '#9a3017', 2.2);
    shape(c, 'M0 1 V8 M-2 14 L-3 21 M0 15 V23 M2 14 L3 21', null, gold, 1.2);
    box(c, -4.6, 5, 9.2, 11, 4.2, '#ff4224', ink, 1.35);
    box(c, -3.4, 4.7, 6.8, 2.2, 1, gold);
    box(c, -3.4, 14, 6.8, 2.2, 1, gold);
    oval(c, -1.8, 9.7, 1, 2.2, '#ffc88d');
    jewel(c,0,16.5,2.3,'#0fe6b0');
    c.restore();
  });
  shape(c, 'M-39 -36 Q-31 -28 -12 -41 Q0 -45 12 -41 Q31 -28 39 -36 Q38 -26 26 -26 H-26 Q-38 -26 -39 -36Z',
    grad(c, -44, -26, '#ff9657', '#ec3324', '#932017'), ink, 2);
  shape(c, 'M-37 -33 Q-27 -29 -13 -37 M37 -33 Q27 -29 13 -37 M-7 -40 L-15 -30 M7 -40 L15 -30 M0 -40 V-30',
    null, gold, 1.7);
  shape(c, 'M-37 -32 Q-34 -28 -26 -28 H26 Q34 -28 37 -32', null, '#ffe370', 2.4);
  sides(c,()=>roofDragon(c));
  jewel(c, 0, -43.6, 4.4, gold);
  sovereign(c, white, t);
  box(c, -30, 21, 60, 10, 3, '#be1f21', ink, 1.6);
  box(c, -32, 19.8, 64, 3.8, 1.6, '#ffca25', ink, 1.2);
  shape(c, 'M-21 30 L-23 36 H23 L21 30', '#9a111d', ink, 1.2);
  sides(c,()=>{
    shape(c,'M4 24 L16 24 Q24 23 24 27 Q24 30 20 30 Q17 30 17 28 L14 28 L9 32 L4 32Z',
      gold,'#9c401b',1.2);
    shape(c,'M8 29 L13 26 L21 26',null,'#fffbd6',1.25);
  });
  jewel(c, 0, 27.5, 6.2, gold);
  jewel(c, 0, 27.5, 4.2, '#1bb8a1');
  glint(c, -56, -33, 6.3, t);
  glint(c, 56, -36, 7, t + .5);
  glint(c, 3, 25, 4.6, t+.21);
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

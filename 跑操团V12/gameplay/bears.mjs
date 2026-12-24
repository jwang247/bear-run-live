import {STEP_SECONDS} from './game.mjs'
import {campStyle} from './nametags.mjs'

// 一二 / 布布. Shapes use a 100-unit rig, with (0,0) at the centre of a standing bear.
const ink = '#462019'
const ivory = '#fafaf8'
const cocoa = '#e6b090'
const hood = '#63ca90'
const darkGreen = '#33996e'
const berry = '#e7525e'
const tau = 2 * Math.PI
const clamp = n => Math.max(0, Math.min(1, n))
const smooth = p => (p = clamp(p), p * p * (3 - 2 * p))
const geometry = new Map()

// All strings passed here are fixed outlines. Reuse paths across frames and runners.
function path(c, d, fill, weight = 2.5, stroke = ink) {
  let p = geometry.get(d)
  if (!p) {
    p = new Path2D(d)
    geometry.set(d, p)
  }
  if (fill) {
    c.fillStyle = fill
    c.fill(p)
  }
  if (weight) {
    c.lineWidth = weight
    c.strokeStyle = stroke
    c.stroke(p)
  }
}

function oval(c, x, y, rx, ry, color, edge = 0) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, tau)
  c.fillStyle = color
  c.fill()
  if (edge) {
    c.strokeStyle = ink
    c.lineWidth = edge
    c.stroke()
  }
}

function flag(c, phase, color = '#fa4947') {
  c.save()
  c.translate(38, 17)
  c.rotate(0.21 + 0.055 * Math.sin(phase))
  path(c, 'M0 12 V-58', null, 5.5)
  path(c, 'M0 12 V-58', null, 1.9, '#ffda79')
  path(c, 'M2 -54 Q16 -55 34 -43 Q16 -42 2 -33 Z', color)
  oval(c, 0, -58, 3.5, 3.5, '#ffe272', 2)
  oval(c, 13, -43, 3.4, 2.5, ivory)
  oval(c, 10, -47, 1.2, 1.3, ivory)
  oval(c, 13, -48, 1.2, 1.3, ivory)
  oval(c, 16, -47, 1.2, 1.3, ivory)
  c.restore()
}

function umbrella(c, white, warm, team) {
  c.save()
  c.translate(3, warm ? -.6 : -4)
  const color = team?.bright ?? (white ? '#ff7e8a' : '#5ec5f1')
  path(c, 'M12 -45 L33 26 Q35 35 28 32', null, 4)
  path(c, 'M12 -45 L33 26 Q35 35 28 32', null, 1.7, ivory)
  path(c, 'M0 -51 L0 -62', null, 4)
  path(c, 'M-51 -29 C-45 -67 42 -74 52 -32 Q39 -40 26 -30 Q12 -40 -1 -30 Q-14 -39 -27 -28 Q-40 -36 -51 -29 Z', color)
  path(c, 'M-27 -28 Q-23 -52 0 -59 Q-9 -52 -1 -30 Q-14 -39 -27 -28 M26 -30 Q21 -53 0 -59 Q37 -56 52 -32 Q39 -40 26 -30', '#fff4c4', 1.5)
  c.restore()
}

// Separate silhouettes keep 一二's closed jaw, neck ribbon and dark paws
// distinct from 布布's open cheek line, double ears and plain legs.
const yier = {
  skin: ivory, edge: '#450e08', cheek: '#efb5aa',
  cheekX: 26, cheekY: 2.1, eyeX: 15, eyeY: -8.15, mouthY: -7.7,
  face: 'M-36 -4.8 C-41 -35 -21 -48.2 0 -48.2 C22 -48.2 41 -35 36.3 -4.7 C38.7 3.2 35.3 10.7 25.6 12.4 C13 15.3 -13 15.3 -25.6 12.4 C-35 10.7 -38.7 3.2 -36 -4.8 Z',
  arm: 'M21 13 C29 21 32 32 23 31.3 L19 20',
  feet: 'M-18.6 43.6 Q-19.6 49.4 -13.8 49.5 Q-8.7 49.7 -8 45 Z M18.6 43.6 Q19.6 49.4 13.8 49.5 Q8.7 49.7 8 45 Z',
  body: 'M-20.2 18.6 C-24 30 -24 35 -19.3 41.4 C-18.5 46 -17.4 46.5 -13 46.5 Q-8.9 46.7 -7.5 43 Q0 43.7 7.5 43 C8.7 46.4 10.5 46.6 14.3 46.5 Q18 46.4 18.9 41.5 C24 35.5 23.8 29.6 20.1 18.6',
}
const bubu = {
  skin: cocoa, edge: '#462119', cheek: '#ffcd95',
  cheekX: 27.55, cheekY: 3.65, eyeX: 15.95, eyeY: -6, mouthY: -4.45,
  face: 'M-22.4 14.85 C-35.6 13.2 -42.3 6.3 -39 -4 C-43.4 -31 -23.6 -48.5 0 -48.5 C23.6 -48.5 43 -30.6 39 -3.4 C42.3 6.6 35.4 13.3 22 15',
  arm: 'M23.7 14.3 C30.3 23 32.9 32.5 23 33 L19 20',
  body: 'M-21.8 22.6 C-24.3 31.5 -22.4 36.8 -20.4 45.2 C-19.6 49.8 -15.9 49.3 -11 49.3 C-6.5 49.2 -6 47 -5.6 42.8 Q0 43.1 5.6 42.8 C6.4 48.2 7.3 49.4 11.7 49.3 C16.9 49.6 19.3 49.2 20.1 45 C22.5 35.7 23.7 30.6 21 22.6',
}

function leg(c, a, side, angle, lift) {
  const {skin, model, line, white} = a
  c.save()
  c.translate(side * 12, 34 - lift)
  c.rotate(angle)
  if (white) path(c, 'M-6.4 10 C-6.7 18 6.4 18 6.5 10 Z', model.edge, 0)
  const foot = white
    ? 'M-7 -2 Q-8 6 -5.9 10 Q-4 13.4 2 12 Q7 12 7.1 8 L7 -2'
    : 'M-7 -2 C-8 12 -7 15 -1 15 C6 15 7 13 7.1 8 L7 -2'
  path(c, foot, skin, line, model.edge)
  c.restore()
}

function arm(c, a, side, swing) {
  const {model, line, coat, snow, paired} = a
  c.save()
  c.scale(side, 1)
  c.translate(18.2, 18)
  c.rotate(-swing)
  if (paired) c.scale(1, 1.3)
  // Cover the shoulder hinge at both extremes of the arm swing.
  if (side>0 && a.behind) {
    path(c,'M-5 1 Q-3 -7 4 -2',coat,line,model.edge)
  } else {
    oval(c,0,0,5.3,5.2,coat)
  }
  path(c,'M-5 1 C-6 12 -4 17 2 17 C11 16 7 4 4 -2',coat,line,model.edge)
  if (side<0 && swing<.8) path(c,'M4 -2 Q3 -4 2 -6',null,line,model.edge)
  if (snow) path(c,'M-4 11 Q2 14 7 10',null,2.7,ivory)
  c.restore()
}

// Three 40-beat sets on the same 490 ms pulse as the starting-line music.
// Settle on both feet for the last 1.2 seconds before the whistle.
function warmPose(time) {
  const beat = (Math.max(time,0) % 60) / .49
  const b = beat < 120 ? beat % 40 : 0
  const reach = .5 - .5 * Math.cos(b * Math.PI / 2)
  const stretch = b < 8 ? reach : 0
  const side = b >= 8 && b < 24 ? (b % 8 < 4 ? 1 : -1) * reach : 0
  const step = b >= 24 ? Math.sin(b * Math.PI) : 0
  const march = step * Math.abs(step)
  return {
    stretch, side, march,
    tilt: .102 * side - .052 * march,
    nod: -.98 * stretch + .48 * Math.abs(side) - .83 * Math.abs(march),
    gazeX: 1.85 * side - .72 * march,
    gazeY: -1.2 * stretch,
    smile: stretch > .79
  }
}

// Draw from the shoulder through the elbow to a round paw. Keeping the paw
// in front of the outer cheek makes a raised arm readable at 32 pixels.
function warmArm(c, a, side) {
  const {stretch, side:lean, march} = a.warm
  const lift = stretch + Math.max(0, -side * lean) + .82 * Math.max(0, -side * march)
  const back = Math.max(0, side * march)
  const upper = 1.14 + .78 * lift - .15 * back
  const lower = -.22 + 2.88 * lift - .32 * Math.max(0, side * lean) + 1.35 * back
  // Unfold the forearm into view near the top of the stretch.
  const unfold = smooth((lift-.66)/.34)
  const ex = (10 + 4 * unfold) * Math.sin(upper), ey = (10 + 4 * unfold) * Math.cos(upper)
  const x = ex + (11 + 5 * unfold) * Math.sin(lower), y = ey + (11 + 5 * unfold) * Math.cos(lower)
  c.save()
  c.translate(lean * 1.6 - march * 1.4, 0)
  c.scale(side, 1)
  c.translate(17.6, 16.5)
  c.beginPath()
  c.moveTo(0, 0)
  c.quadraticCurveTo(ex, ey, x, y)
  c.strokeStyle = a.model.edge
  c.lineWidth = 12 + 2 * a.line
  c.stroke()
  c.strokeStyle = a.coat
  c.lineWidth = 12
  c.stroke()
  oval(c, 0, 0, 6 + a.line * .6, 6 + a.line * .6, a.coat)
  c.translate(x, y)
  if (a.snow) {
    c.rotate(-lower)
    path(c,'M-5 -4 Q0 -1 5 -4',null,2.8,ivory)
  } else if (unfold > 0) {
    oval(c,0,1,3.5*unfold,2.75*unfold,a.model.cheek)
    for (const i of [-1,0,1]) oval(c,i*2.8,i*i-3,1.05*unfold,1.15*unfold,a.model.cheek)
  }
  c.restore()
}

function warmStance(c,a) {
  // The supporting foot stays at the same ground contact. Bring only the
  // other knee forward and show the underside of the paw as the toe lifts.
  const side = Math.sign(a.warm.march)
  const amount = Math.abs(a.warm.march)
  for (const foot of [-1,1]) {
    const rise = Math.max(0,foot * a.warm.march)
    leg(c,a,foot,-foot * .44 * rise,10 * rise)
  }
  path(c,'M-19 9 C-27 36 -21 43 0 42 C21 43 27 36 19 9',a.coat,a.line,a.model.edge)
  if (amount < .001) return
  c.save()
  c.globalAlpha *= smooth(amount / .54)
  c.translate(side * (12 + amount * 4.4), 42.5 - amount * 11)
  c.rotate(-side * amount * .36)
  oval(c,0,0,7.1,7.4,a.skin,a.line)
  if (amount > .08) oval(c,0,2,4.6,3.6 * smooth((amount-.08)/.6),a.white ? a.model.edge : a.model.cheek)
  c.restore()
}

function body(c, a) {
  const {model, line, white, costume, snow, leader, coat, stand, nap, fall, dance, photo, coach,
    kick, wave, paired, step, rain} = a
  const planted = stand || photo || coach
  const resting = stand && !leader && !rain && !a.acting
  if (costume) {
    path(c, 'M-18 28 Q-32 37 -44 18 L-35 19 L-32 13 L-27 22 L-20 17 L-12 35 Q-44 51 -44 18 Q-28 29 -18 28', darkGreen)
  }
  if (resting) {
    for (const side of [-1,1]) {
      c.save()
      c.scale(side,1)
      path(c,model.arm,coat,line,model.edge)
      c.restore()
    }
  } else if (a.behind) {
    arm(c,a,1,.56+step*.83)
  }
  const stride = kick + (a.flight ? .36 * wave : dance ? .48 * wave : 0)
  if (a.warm) {
    warmStance(c,a)
  } else if (planted) {
    if (white) path(c,model.feet,model.edge,0)
    // Join the open upper torso to the lower head without an outline across the neck.
    path(c,white ? 'M-20 20 L-22.1 9 H22.1 L20 20 Z' : 'M-21.5 24 L-24.4 9 H24.4 L20.8 24 Z',coat,0)
    path(c,model.body,coat,line,model.edge)
    if (!resting) {
      path(c,white?'M-20.2 18.6 L-19 12 M20.1 18.6 L19 12':'M-21.8 22.6 L-20 12 M21 22.6 L20 12',null,line,model.edge)
    }
  } else {
    leg(c,a,1,fall ? -1.8 : nap ? -.5 : -.12-stride,Math.max(0,-stride)*4)
    path(c,'M-19 9 C-29 36 -20 43 0 42 Q32 43 19 9',coat,line,model.edge)
    leg(c,a,-1,fall ? -1.02 : nap ? .24 : .12+stride,Math.max(0,stride)*4)
  }
  if (costume) oval(c, 0, 28, 10, 11, '#fff0ae')
  if (white && !snow && !a.back) {
    c.save()
    c.translate(a.turn * .38, 0)
    c.rotate(step*.07)
    path(c,'M-22 12 Q0 24 22 12 L15 9 H-15 Z', model.edge, 0)
    path(c,'M-3.8 16 C-11 24 -2.8 27 0 21.4 C3 27 11 24 3.8 16 Z',model.edge,0)
    c.restore()
  }
  if (snow) {
    path(c,'M-10 15 L-17 30 L-9 33 L-3 20',a.team?.rim ?? berry,1.8)
    path(c,'M-23 12 Q1 17 21 11 L23 18 Q10 24 -23 20 Z',a.team?.rim ?? berry,1.8)
    oval(c,4,28,1.8,1.8,ink)
    oval(c,4,35,1.8,1.8,ink)
  }
  if (a.back) oval(c,0,30,7,6,model.edge)
  if (leader) flag(c,a.phase,a.team?.rim)
  if (resting || a.warm || a.showingOff || a.charmed) return
  const left=a.hop ? .7+1.52*a.hop.arc : a.flight ? 1.65+wave*.24 : paired ? 1.57 : dance ? 1.42+wave*.74 : photo ? 1.88+wave*.26 : nap ? -.4
    : fall ? 2.13 : coach ? 1.24+wave*.1 : .53-step*.91
  const right=a.hop ? .7+1.52*a.hop.arc : a.flight ? 1.65-wave*.24 : leader||rain ? 1.42 : paired ? 1.58 : dance ? 1.5-wave*.74 : nap ? -.35
    : fall ? 2.31 : coach ? 1.89+.16*wave : photo ? .36 : .18
  if (!a.behind) arm(c,a,1,a.acting?.right ?? right)
  arm(c,a,-1,a.acting?.left ?? left)
}

function blinking(time,white) { return Math.cos(time*2.25+(white?1:2))>.994 }
function face(c,a) {
  const {model:m,white,coach,photo,nap,fall,chase,dance,stand,wave,time,turn,small} = a
  // Keep the features low and nearly front-facing even on the horizontal lanes.
  const acting=a.acting
  const blink = (acting || (!stand && !dance && !photo)) && blinking(time,white)
  for (const side of [-1,1]) {
    const cheekX=side*m.cheekX+turn*.62
    const cheekR=white?7.2:7.35
    oval(c,cheekX,m.cheekY,cheekR,cheekR,m.cheek)
    c.save()
    c.translate(side*m.eyeX+turn,m.eyeY+(acting?.gazeY??0))
    c.scale(side,1)
    if (fall) path(c,'M3 -4 L-3 0 L3 4',null,2.5,m.edge)
    else if (a.charmed) {
      path(c,'M0 6 C-3 4 -10 -1 -6 -5 Q-3 -8 0 -4 Q3 -8 6 -5 C10 -1 3 4 0 6 Z','#ff286d',1.1,'#9b1646')
      oval(c,-3,-3.3,1.2,1.1,ivory)
    }
    else if (a.showingOff && side>0 && Math.cos(time*5)>.08)
      path(c,'M-3.8 0 Q0 -5.3 4.7 1',null,2.7,m.edge)
    else if (acting?.smile) path(c,'M-4 1 Q0 -5.5 4 1',null,2.35,m.edge)
    else if (acting?.wide && !blink) {
      oval(c,0,0,4.15,4.55,m.edge)
      oval(c,-1.2,-1.55,1.05,1.05,ivory)
    }
    else if (nap) path(c,'M-4 0 Q0 5 4 0',null,2.3,m.edge)
    else if (!acting && photo && wave<-.25) path(c,'M-4 1 Q0 -5 4 1',null,2.3,m.edge)
    else if (blink) path(c,'M-3 0 L3 0',null,2.3,m.edge)
    else oval(c,0,0,3.62+small*.28,3.62+small*.28,m.edge)
    if (chase) path(c,'M-4 -5 L4 -9',null,2.35,m.edge)
    c.restore()
  }
  c.save()
  c.translate(turn,m.mouthY)
  if (chase || (coach && a.whistle)) {
    c.rotate(wave*.12)
    path(c,'M-3 0 L3 0 L4 2 C13 10 2 16 -3 10 Q-6 6 -3 0 Z','#60bcf0',1.7)
    path(c,'M-1 1 L2 5 L5 5 M1 5 V7',null,1.4)
  } else if (acting?.mouth>0 && !fall) {
    const open=acting.mouth
    c.scale(acting.wide ? .76 : 1,.24+open*.86)
    path(c,'M-5 0 Q0 1.2 5 0 C5.6 11 -5.6 11 -5 0 Z','#9d3e3d',1.6,m.edge)
    oval(c,0,5.45,2.85,1.62,'#ff9194')
  } else if (dance || fall || (!acting && (a.flight || a.hop))) {
    path(c,'M-5 0 Q0 2 5 0 C6 11 -6 11 -5 0 Z','#ff7376',2)
  } else {
    // Neither character has a separate nose. The dip of the mouth sits below the eyes.
    c.scale((white?1:.94)+small*.12,1+small*.28)
    path(c,'M-3.85 0 C-4.45 2.4 -1.83 2.86 0 .4 C1.83 2.86 4.45 2.4 3.85 0',null,1.27+small*.58,m.edge)
    if (nap) {
      const s=3.5+1.2*wave
      oval(c,3+s,2+s,s,s,'#def7ffdc',1.1)
    }
  }
  c.restore()
  if (dance) {
    c.save()
    c.translate(0,m.eyeY)
    path(c,'M-32 -9 H-4 Q0 -7 4 -9 H32 L30 0 C29 11 7 13 5 0 L4 -4 H-4 L-5 0 C-7 13 -29 11 -30 0 Z','#222139',2)
    path(c,'M-15 -6 L-22 3 M-9 -6 L-14 0 M23 -6 L16 3 M28 -6 L24 0',null,2.4,'#dfedff')
    c.restore()
  }
}

// Pin the ribbon to the tilted head. The front paws move independently
// of the running cycle so the same pose reads in close-up and on the track.
function ribbon(c) {
  c.save()
  c.translate(22,-37)
  c.rotate(.36)
  for(const side of [-1,1]){
    c.save()
    c.scale(side,1)
    path(c,'M1 1 Q17 -14 16 -5 Q20 14 1 4 Z','#f33774',2,'#8c2044')
    path(c,'M6 1 Q9 -1 12 0',null,2,'#ff92b0')
    c.restore()
  }
  path(c,'M0 6 C-12 -3 -4 -7 0 -3 C4 -7 12 -3 0 6 Z','#ffed8a',1.6,'#9c3953')
  c.restore()
}

function charmPaws(c,a) {
  const pulse=.5+.5*Math.sin(a.time*5)
  for(const s of [-1,1]){
    c.save()
    c.scale(s,1)
    const x=a.showingOff?11:9, y=a.showingOff?17-4*pulse:12
    c.beginPath()
    c.moveTo(18,22)
    c.quadraticCurveTo(23,31,x,y)
    c.lineCap='round'
    c.lineWidth=12+2*a.line
    c.strokeStyle=a.model.edge
    c.stroke()
    c.lineWidth=12
    c.strokeStyle=a.coat
    c.stroke()
    c.restore()
  }
  if(a.showingOff){
    c.save()
    c.translate(0,16-pulse*4)
    c.scale(1+pulse*.16,1+pulse*.16)
    path(c,'M0 9 C-18 -2 -6 -12 0 -5 C6 -12 18 -2 0 9 Z','#ff3168',1.8,'#9b1646')
    oval(c,-4,-4,1.75,1.15,ivory)
    c.restore()
  }
}

function head(c,a) {
  const {model,white,skin,line,costume,snow,rain,photo,coach,nap,dance,fall,chase,wave,step} = a
  c.save()
  if (a.warm) c.translate(a.warm.side * 3.4 - a.warm.march * 2.7,0)
  c.translate(0, nap ? 0 : -a.bounce*.16)
  if (a.acting) {
    // Rotate about the neck, so a nod moves the ears, chin and eyes together.
    c.translate(0,12+(a.acting.nod??0))
    c.rotate(a.acting.tilt??0)
    c.translate(0,-12)
  }
  c.rotate(photo ? wave*.065 : dance ? wave*.17 : coach && !a.warm ? wave*.026 : fall ? -.27 : step*.036)
  if (rain) umbrella(c,white,a.warm,a.team)
  if (costume) {
    path(c,'M-39 -18 L-53 -22 L-42 -32 L-47 -42 L-29 -43 L-31 -56 L-13 -51 L-6 -63 L7 -51 L22 -55 L28 -41 Z','#ffbd53')
    path(c,'M-10 18 C-61 17 -52 -58 0 -54 C54 -56 58 19 15 18',hood,2.7)
    c.scale(.91,.91)
  } else {
    for (const side of [-1,1]) {
      const x=side*27.2*(a.flight ? .38+.62*Math.abs(Math.cos(a.yaw)) : 1)
      if (white) oval(c,x,-42,8,7.9,model.edge)
      else {
        oval(c,x,-40,9.93,9.93,model.edge)
        oval(c,x,-40,9.93-line,9.93-line,skin)
        oval(c,x,-40,5.8,5.8,model.edge)
      }
    }
  }
  // 布布 has a continuous head and body. Keep its neck free of joint marks.
  if (!white && !costume && !snow) path(c,'M-22 10 L-17 16 H17 L22 10 Z',skin,0)
  path(c,model.face,skin,line,model.edge)
  if (costume) {
    path(c,'M-21 -44 L-16 -36 L-12 -47 M-5 -49 L0 -39 L6 -49 M13 -47 L18 -37 L22 -43',ivory,1.9)
    oval(c,-12,-51,2.5,2.5,ink)
    oval(c,12,-51,2.5,2.5,ink)
  } else if (snow) {
    path(c,'M-36 -31 Q-31 -56 2 -53 Q33 -54 37 -28 Q6 -42 -36 -31 Z',a.team?.rim ?? berry)
    path(c,'M-38 -34 Q-8 -46 36 -33 L39 -23 Q0 -33 -39 -24 Z',ivory)
    oval(c,-7,-56,7,7,ivory,2.2)
  } else if(a.team && !rain) {
    // Keep the band above the eyebrows. The knot follows the head, not the
    // camera, so the viewer keeps their own colours during a lane change.
    const {rim,ink:seam}=a.team
    path(c,'M-31 -28 Q-43 -33 -51 -24 L-44 -24 L-46 -19 Q-39 -25 -29 -23 Z',rim,1.8,seam)
    path(c,'M-33 -31 Q-2 -41 33 -31 L37 -22 Q0 -30 -37 -22 Z',rim,1.6,seam)
    path(c,'M-33 -27 Q0 -35 33 -27',null,1.8,ivory)
    oval(c,-34,-26,4.4,4.5,rim,1.3)
  }
  if (a.showingOff) ribbon(c)
  if (!a.flight) face(c,a)
  else if (!a.back) {
    // Turn the face around the head rather than flipping the whole sprite.
    c.save()
    c.translate(Math.sin(a.yaw)*26,0)
    c.scale(Math.max(.04,Math.cos(a.yaw)),1)
    face(c,a)
    c.restore()
  }
  if (coach && a.whistle) {
    // Keep the whistle accents inside the gap between the start-line labels.
    c.translate(a.warm ? 42.5+wave : 43+wave*2,-6)
    if (a.warm) c.scale(.68,.79)
    path(c,'M0 -1 L11 -14 L16 -8 L2 1 Z M3 5 L19 3 L19 10 L3 8 Z','#ffdf22',1.9)
  } else if (chase) {
    path(c,'M-30 -23 C-47 -4 -23 -4 -30 -23 Z','#68d5ff',1.7)
  }
  c.restore()
}
// Draw each shared stride or warm-up pose once per frame, retaining the
// original individual blink timing and direction.
export function teamPainter() {
  const tiles=new Map()
  return (ctx,x,y,size,opts)=>{
    const warming=opts.warmup && opts.pose==='stand'
    if (opts.showingOff || (!warming && opts.pose!=='run') || opts.leader || size>36 || !Number.isFinite(opts.strideTime))
      return drawBear(ctx,x,y,size,opts)
    const uniform=opts.camp==='yi'?32:opts.camp==='bu'?64:0
    const key=uniform+Number(!!opts.white)+2*Number(!!opts.paired)+4*Number(blinking(opts.time,opts.white))+(warming?8:0)+(opts.boosted?16:0)
    let slot=tiles.get(key)
    if (!slot) {
      const tile=document.createElement('canvas')
      tile.width=tile.height=144
      const brush=tile.getContext('2d')
      brush.scale(2,2)
      slot={tile,brush}
      tiles.set(key,slot)
    }
    if (slot.t!==opts.strideTime || slot.size!==size || slot.weather!==opts.weather || slot.costume!==opts.costume) {
      slot.brush.clearRect(0,0,72,72)
      drawBear(slot.brush,36,36,size,{...opts,dir:1})
      slot.t=opts.strideTime;slot.size=size;slot.weather=opts.weather;slot.costume=opts.costume
    }
    if (opts.dir<0) {
      ctx.save()
      ctx.scale(-1,1)
      ctx.drawImage(slot.tile,-x-36,y-36,72,72)
      ctx.restore()
    } else ctx.drawImage(slot.tile,x-36,y-36,72,72)
  }
}

// time is in seconds. Normalized progress controls the tumble and recovery.
export function drawBear(ctx, x, y, size, opts = {}) {
  const {white = false, time = 0, dir = 1, pose = 'run', costume = false, weather = 'sun',
    paired = false, leader = false, progress = 0} = opts
  const coach = pose === 'coach'
  const chase = pose === 'chase'
  const hop = pose === 'jump' ? opts.hop : null
  const flight = pose === 'flight'
  const yaw = flight ? opts.yaw||0 : 0
  const dance = pose === 'dance'
  const nap = pose === 'sleep'
  const fall = pose === 'slip'
  const photo = pose === 'photo'
  const stand = pose === 'stand'
  const warm = opts.warmup && (stand || coach) ? warmPose(opts.strideTime ?? time) : null
  const moving = pose === 'run' || chase
  const phase = chase ? time * tau * 2.55 : (opts.strideTime ?? time) * Math.PI / STEP_SECONDS
  const step = moving ? Math.sin(phase) : 0
  const wave = Math.sin(time * (nap ? 3 : flight ? 11 : dance ? 8.5 : 4.7))
  const bounce = warm ? 0 : moving ? step * step * 3.7 : dance ? wave * wave * 8.8 : wave * .6
  const p = clamp(progress)
  const lean = fall ? smooth(p / .25) * smooth((1 - p) / .28) : 0
  const rain = weather === 'rain' && !nap && !fall && !flight
  const snow = weather === 'snow' && !costume
  const model = white ? yier : bubu
  const skin = model.skin
  const small = clamp((105 - size) / 72)
  const line = 1.56 + small * .88
  const acting = warm ?? (opts.charmed ? {gazeX:4,gazeY:opts.gazeY,tilt:.10+.025*wave}
    : opts.showingOff ? {tilt:.18*Math.sin(time*5),nod:1.3*wave,mouth:.51}
    : opts.acting)
  const turn = acting?.gazeX ?? (chase ? 4 : moving ? 2.9 : 0)
  const whistle = Math.cos(time * 3.7) > .03 && (!warm || warm.stretch < .3 && Math.abs(warm.side)<.2)
  const team = campStyle[opts.camp]
  const coat = costume ? hood : snow ? (team?.bright ?? (white ? '#fd818a' : '#71baf2')) : skin
  const a = {model, team, line, small, turn, whistle, time, charmed:opts.charmed, showingOff:opts.showingOff, phase, step, wave, bounce, acting, warm, kick: hop ? .68*hop.arc : step * .89, white, skin, coat, hop,
    costume, paired: paired && moving, leader: leader && !nap && !fall,
    rain, snow, behind: moving && !opts.showingOff && !paired && !rain && !leader,
    coach, photo, chase, stand, dance, fall, nap, flight, yaw, back:flight && Math.cos(yaw)<0}
  const c = ctx
  c.save()
  c.translate(x, y)
  c.scale((dir < 0 ? -1 : 1) * size / 100, size / 100)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  if (nap) {
    c.translate(-3, 9 + wave)
    c.rotate(-Math.PI / 2 + .045)
  } else if (fall) {
    c.translate(0, 9 * lean - 15 * Math.sin(Math.PI * Math.min(1, p / .4)))
    c.rotate(-lean * (1.34 + Math.sin(phase * 2) * .06))
  } else {
    c.translate(dance ? 7 * wave : 0, -bounce)
    c.rotate(dance ? -.15 * wave : chase ? .28 : moving ? .052 : 0)
  }
  if (hop) c.scale(1+.14*hop.bend,1-.17*hop.bend+.05*hop.arc)
  if (flight) c.scale(1-.18*Math.sin(yaw)**2,1)
  body(c, a)
  head(c, a)
  if(a.showingOff || a.charmed) charmPaws(c,a)
  if (warm) {
    warmArm(c,a,1)
    warmArm(c,a,-1)
  }
  c.restore()
}

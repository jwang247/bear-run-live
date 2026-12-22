'use strict';
const byId = id => document.getElementById(id);
const profile = byId('profile'), script = byId('script'), transcript = byId('transcript');
const device = byId('device'), record = byId('record'), level = byId('level');
const canvas = byId('wave'), ctx = canvas.getContext('2d');
let info, current = {}, connected = false, pending = false, revision = 0;
let original, activeKey, clip = '', wave, timer, errorTimer;
const selected = () => info?.profiles.find(p => p.id === profile.value);
const virtual = () => !!device.value && device.value === info?.virtual;

async function request(action, args = {}) {
  const result = await fetch('/api', {
    method: 'POST', headers: {'Content-Type':'application/json','X-Studio':'1'},
    body: JSON.stringify({action, ...args}), cache:'no-store',
    signal: AbortSignal.timeout(12000)
  });
  const reply = await result.json();
  if (reply.error || !result.ok) throw new Error(reply.error || '请求未完成');
  return reply;
}
function warn(err) {
  const node = byId('error');
  node.hidden = false;
  node.textContent = err instanceof TypeError || err instanceof DOMException
    ? '本机连接中断，请确认试听工具仍在运行。' : err.message;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => { node.hidden = true; }, 5000);
}
function draw(data = []) {
  const hash = data.join(',');
  if (hash === wave) return;
  wave = hash;
  const {width, height} = canvas;
  ctx.clearRect(0, 0, width, height);
  const n = data.length || 128, dx = width / n;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.min(4, dx * .63);
  ctx.strokeStyle = data.length ? '#90e6c6' : '#6b8d85';
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (data[i] || 0) ** .6 * (height / 2 - 3);
    ctx.moveTo((i+.5)*dx, height/2 - a);
    ctx.lineTo((i+.5)*dx, height/2 + a + .25);
  }
  ctx.stroke();
}
const time = v => Number.isFinite(v) ? v.toFixed(2)+' s' : '—';
const rate = v => (v/1000).toFixed(1).replace(/\.0$/,'')+' kHz';
function metrics(m) {
  const rows = {
    '输入字数': m.chars ?? '—', '首段生成': time(m.first), '完整合成': time(m.total),
    '样音时长': time(m.seconds), '播放延迟': time(m.playDelay),
    '峰值内存': Number.isFinite(m.peakMB) ? (m.peakMB/1000).toFixed(2)+' GB' : '—'
  };
  const list = byId('metrics');
  if (!list.children.length) {
    for (const name of Object.keys(rows)) {
      const item = document.createElement('div');
      const term = document.createElement('dt');
      term.textContent = name;
      item.append(term, document.createElement('dd'));
      list.append(item);
    }
  }
  Object.values(rows).forEach((v, i) => { list.children[i].lastChild.textContent = v; });
  const result = [];
  if (m.outputRate) result.push('输出 '+rate(m.outputRate));
  if (Number.isFinite(m.correlation)) result.push('回录相关系数 '+m.correlation.toFixed(3));
  if (Number.isFinite(m.xruns)) result.push('中断 '+m.xruns+' 次');
  byId('result').textContent = result.join(' · ');
  byId('result').hidden = !result.length;
}
function controls() {
  const locked = !connected || pending || current.busy;
  const blocked = locked || current.muted;
  const noVoice = !selected();
  profile.disabled = locked || noVoice;
  script.disabled = locked || noVoice;
  transcript.disabled = locked || original === undefined;
  byId('edit').disabled = locked || noVoice;
  byId('count').textContent = [...script.value].length + ' / 100';
  byId('generate').disabled = blocked || noVoice || !script.value.trim()
    || (original !== undefined && !transcript.value.trim());
  for (const btn of byId('examples').children) {
    btn.disabled = blocked || noVoice;
    btn.setAttribute('aria-pressed', String(activeKey === btn.dataset.key));
  }
  byId('refreshDevices').disabled = locked;
  device.disabled = locked;
  level.disabled = record.disabled = locked;
  byId('tone').disabled = blocked || !virtual();
  byId('play').disabled = blocked || !current.ready || !device.value;
  byId('stop').disabled = !info || (!current.busy && !current.ready && !pending);
  byId('mute').disabled = !info;
  byId('mute').setAttribute('aria-pressed', String(!!current.muted));
  byId('mute').querySelector('span').textContent = current.muted ? '取消静音' : '静音';
  byId('mute').querySelector('use').setAttribute('href', current.muted ? '#muted' : '#speaker');
}
function render(state) {
  current = state;
  connected = true;
  if (!state.busy && !state.ready) clip = '';
  byId('status').textContent = state.status;
  document.body.classList.toggle('busy', state.busy);
  const m = state.metrics || {};
  byId('duration').textContent = time(m.seconds);
  byId('clip').textContent = state.caption || clip || (state.ready ? '已载入本机样音' : '尚未载入样音');
  byId('rate').textContent = m.rate ? rate(m.rate) : '';
  draw(state.wave);
  metrics(m);
  controls();
}
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(poll, current.busy ? 330 : 1800);
}
async function poll() {
  const ticket = revision;
  try {
    const state = await request('state');
    if (ticket === revision) render(state);
  } catch {
    if (ticket === revision) {
      connected = false;
      byId('status').textContent = '本机连接中断，正在重连…';
      controls();
    }
  } finally {
    if (ticket === revision) schedule();
  }
}
async function command(action, payload = {}, title) {
  const ticket = ++revision;
  pending = true;
  clearTimeout(timer);
  byId('error').hidden = true;
  controls();
  try {
    const state = await request(action, payload);
    if (ticket !== revision) return;
    if (title !== undefined) clip = title;
    render(state);
  } catch (err) {
    if (ticket === revision) warn(err);
  } finally {
    if (ticket === revision) {
      pending = false;
      controls();
      schedule();
    }
  }
}
function updateOutput() {
  record.checked = false;
  byId('playLabel').textContent = virtual() ? '送出声音' : '播放';
  byId('routing').hidden = byId('matePanel').hidden = !virtual();
  byId('mateResult').textContent = '只核对输入设备，不读取声音或控制开播。';
  byId('outputHint').textContent = !device.value
    ? '本机试听请选择耳机或扬声器。虚拟麦克风请选择 '+info.virtual+'。'
    : virtual() ? '仅送到虚拟麦克风，接入该设备的应用可收到声音。'
    : '请确认设备未静音。音量设置在下一次播放时生效。';
  controls();
}
function devices(names) {
  const previous = device.value;
  device.replaceChildren(new Option('请选择输出设备',''), ...names.map(n => new Option(n,n)));
  device.value = names.includes(previous) ? previous : '';
  if (previous && !device.value) warn(new Error('原设备已断开，请重新选择。'));
  updateOutput();
}
function changeVoice() {
  original = undefined;
  transcript.value = '';
  byId('review').hidden = true;
  byId('edit').textContent = '校对逐字稿';
  byId('edit').setAttribute('aria-expanded','false');
  activeKey = undefined;
  const keys = selected()?.samples || [];
  byId('examples').replaceChildren();
  for (const [key, [label, text]] of Object.entries(info.examples)) {
    const btn = document.createElement('button');
    btn.dataset.key = key;
    const sample = keys.includes(key);
    btn.title = sample ? '载入样音 · '+text : '填入台词 · '+text;
    if (sample) btn.append(byId('generate').querySelector('svg').cloneNode(true));
    btn.append(label);
    btn.onclick = () => {
      script.value = text;
      activeKey = key;
      if (sample) command('sample',{profile:profile.value,key},'示例 · '+label);
      controls();
    };
    byId('examples').append(btn);
  }
  byId('exampleHint').textContent = keys.length
    ? '点击带声波的例句载入已有样音，再选设备播放。'
    : '选择例句或自填台词，然后点击「合成新样音」。';
  controls();
}
byId('edit').onclick = async () => {
  const id = profile.value;
  const open = byId('review').hidden;
  if (open && original === undefined) {
    try {
      const data = await request('transcript',{profile:id});
      if (id !== profile.value || original !== undefined) return;
      transcript.value = original = data.transcript;
    } catch (err) { return warn(err); }
  }
  byId('review').hidden = !open;
  byId('edit').textContent = open ? '收起逐字稿' : '校对逐字稿';
  byId('edit').setAttribute('aria-expanded',String(open));
  controls();
};
byId('generate').onclick = () => {
  const text = script.value.trim();
  const data = {profile: profile.value, text};
  if (original !== undefined && transcript.value !== original) data.transcript = transcript.value;
  activeKey = undefined;
  command('generate',data,'合成 · '+text);
};
byId('refreshDevices').onclick = async () => {
  try { devices((await request('devices')).devices); }
  catch (err) { warn(err); }
};
byId('mateCheck').onclick = async () => {
  const node = byId('mateResult');
  byId('mateCheck').disabled = true;
  node.textContent = '正在核对伴侣使用的输入设备…';
  try {
    const outcome = await request('companion');
    node.textContent = outcome.message;
  } catch {
    node.textContent = '检测未完成，请重试。';
  } finally { byId('mateCheck').disabled = false; }
};
byId('play').onclick = () => command('play',{revision:current.revision,device:device.value,level:+level.value,record:virtual() && record.checked});
byId('tone').onclick = () => command('tone',{device:device.value,level:+level.value});
byId('stop').onclick = () => command('stop',{},'');
byId('mute').onclick = () => command('mute',{muted:!current.muted},'');
level.oninput = () => { byId('percent').textContent = level.value+'%'; };
device.onchange = updateOutput;
profile.onchange = changeVoice;
script.oninput = () => { activeKey = undefined; controls(); };
transcript.oninput = controls;

// An explicit companion link selects only the virtual route. It never starts playback.
function selectCompanion() {
  if (!info || pending || current.busy) return;
  const target = location.hash === '#mate';
  device.value = target ? info.virtual : '';
  updateOutput();
  if (!target) return;
  if (virtual()) byId('mateCheck').click();
  else warn(new Error('未检测到 BlackHole 2ch，请检查设备后刷新列表。'));
}
window.addEventListener('hashchange', selectCompanion);

async function init() {
  try {
    info = await request('init');
    byId('model').textContent = info.model;
    profile.replaceChildren(...info.profiles.map(p => new Option(p.label+' · '+p.duration+' 秒',p.id)));
    if (!info.profiles.length) profile.add(new Option('没有可用的参考录音',''));
    script.value = info.examples.half?.[1] || '';
    changeVoice();
    devices(info.devices);
    if (location.hash === '#mate') selectCompanion();
    await poll();
  } catch (err) {
    byId('status').textContent = '暂时无法连接，正在重试…';
    setTimeout(init,2500);
  }
}
init();

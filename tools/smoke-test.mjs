// Offline smoke test. Only the in-process preview's loopback port is used.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:http';

function checkWave(bytes, name) {
  assert.ok(bytes.length > 44 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WAVE', name + ' 不是有效的 WAV');
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, name + ' 文件不完整');
}

async function testVoice() {
  const { LocalVoice } = await import('../跑操团V12/local-voice.mjs');
  const voice = new LocalVoice({ timeoutMs: process.platform === 'darwin' ? 120000 : 30000 });
  const close = () => voice.close();
  process.once('exit', close);
  try {
    let previous;
    for (const speaker of ['一二', '布布']) {
      const encoded = await voice.render(speaker, '你好，欢迎来熊熊客厅！');
      assert.ok(encoded, speaker + ' 合成失败，请检查本机 Python、语音模型和依赖是否还原完整');
      const wav = Buffer.from(encoded, 'base64');
      checkWave(wav, speaker);
      assert.equal(wav.toString('ascii', 12, 16), 'fmt ');
      assert.equal(wav.readUInt32LE(16), 16);
      assert.equal(wav.readUInt16LE(20), 1); // PCM
      assert.equal(wav.readUInt16LE(22), 1);
      assert.equal(wav.readUInt32LE(24), 24000);
      assert.equal(wav.readUInt16LE(34), 16);
      assert.equal(wav.toString('ascii', 36, 40), 'data');
      assert.equal(wav.readUInt32LE(40), wav.length - 44);
      const samples = (wav.length - 44) / 2;
      assert.ok(Number.isInteger(samples) && samples >= 2400 && samples <= 16 * 24000);
      let audible = 0;
      for (let i = 44; i < wav.length; i += 2) if (Math.abs(wav.readInt16LE(i)) > 160) audible++;
      assert.ok(audible > 250, speaker + ' 音频接近静音');
      assert.ok(!previous?.equals(wav), '两位角色的音频完全相同');
      previous = wav;
      console.log(speaker + ' · ' + (samples / 24000).toFixed(2) + ' 秒 · 24 kHz 单声道 PCM');
    }
  } finally {
    close();
    process.off('exit', close);
  }
}

const host = '127.0.0.1';
async function read(port, path, mime, status = 200) {
  // No proxy, redirect, browser, or connection to an existing stage.
  const request = get({ host, port, path, agent: false, signal: AbortSignal.timeout(10000) });
  const [response] = await once(request, 'response');
  const chunks = [];
  for await (const chunk of response) chunks.push(chunk);
  assert.equal(response.statusCode, status, path + ' HTTP 状态异常');
  assert.equal(response.headers['content-type']?.split(';')[0], mime, path + ' 内容类型异常');
  const data = Buffer.concat(chunks);
  assert.ok(data.length, path + ' 文件为空');
  return data;
}

async function testStage() {
  const { createStage, releaseId } = await import('../跑操团V12/stage-feed.mjs');
  const stage = createStage({ preview: true, localPanel: false, mirror: false });
  try {
    stage.server.listen(0, host);
    await once(stage.server, 'listening');
    const { port } = stage.server.address();
    const status = JSON.parse(await read(port, '/status', 'application/json'));
    assert.equal(status.app, 'yierbubu-message-stage');
    assert.equal(status.release, releaseId);
    assert.equal(status.preview, true);
    assert.equal(status.mirror, false);
    assert.equal(status.encoder, null);
    assert.equal(status.clients, 0);
    assert.equal(status.commentary.mode, 'local');
    assert.equal(status.commentary.used, 0);
    await read(port, '/stage.flv', 'application/json', 403);
    const home = (await read(port, '/', 'text/html')).toString();
    assert.match(home, /<canvas\b[^>]*width="1080"[^>]*height="1920"/);
    assert.equal(status.director.input,'preview');
    assert.equal(status.director.ready,true);
    for (const name of ['phone-stage','host-desk','host-display', 'paint', 'room', 'venues', 'dialogue-lines', 'smooth-clock']) {
      await read(port, '/' + name + '.mjs', 'text/javascript');
    }
    for (const path of ['/dialogue.wav', '/audio/yi.wav', '/audio/er.wav']) {
      checkWave(await read(port, path, 'audio/wav'), path);
    }
    const music = await read(port, '/audio/running.mp3', 'audio/mpeg');
    assert.ok(music.length > 1024 && (music.toString('ascii', 0, 3) === 'ID3' ||
      (music.readUInt16BE(0) & 0xffe0) === 0xffe0), '跑操背景音乐格式异常');
    const icon = await read(port, '/gifts/water.png', 'image/png');
    assert.equal(icon.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.match((await read(port, '/gifts/heart.svg', 'image/svg+xml')).toString(), /<svg\b/);
    console.log(status.release + ' · 临时试玩端口 ' + port + ' · 1080 × 1920 · 声画素材正常');
  } finally {
    await stage.stop();
    assert.equal(stage.server.listening, false);
  }
}

for (const [name, test] of [['本机试玩', testStage], ['本机奶音', testVoice]]) {
  try {
    await test();
    console.log('[通过] ' + name);
  } catch (error) {
    console.error('[失败] ' + name + ' · ' + error.message);
    process.exitCode = 1;
  }
}

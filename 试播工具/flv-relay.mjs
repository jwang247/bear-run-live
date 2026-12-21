const empty = Buffer.alloc(0);
const maxHeaderBytes = 64 * 1024;
const maxTagBytes = 8 * 1024 * 1024;
const maxConfigBytes = 512 * 1024;
const maxGopBytes = 4 * 1024 * 1024;
const maxGopTags = 2048;
const maxQueuedBytes = 8 * 1024 * 1024;

export class FlvRelay {
  #clients = new Set();
  #pending = empty;
  #header;
  #metadata;
  #videoConfig;
  #audioConfig;
  #hasVideo = false;
  #gop = [];
  #gopBytes = 0;
  #bytesIn = 0;
  #tags = 0;
  #error = null;
  #videoTimestamp = null;

  get videoTimestamp() { return this.#videoTimestamp; }

  push(buffer) {
    if (!Buffer.isBuffer(buffer)) throw new TypeError('Expected an FLV Buffer');
    if (!buffer.length || this.#error) return;
    this.#bytesIn += buffer.length;
    const data = this.#pending.length ? Buffer.concat([this.#pending, buffer]) : buffer;
    let offset = 0;

    if (!this.#header && data.length >= 9) {
      const headerSize = data.readUInt32BE(5);
      if (data.toString('ascii', 0, 3) !== 'FLV' || data[3] !== 1 || headerSize < 9 || headerSize > maxHeaderBytes) {
        return this.#fail('Invalid FLV header');
      }
      if (data.length >= headerSize + 4) {
        if (data.readUInt32BE(headerSize) !== 0) return this.#fail('Invalid initial FLV tag size');
        offset = headerSize + 4;
        this.#header = Buffer.from(data.subarray(0, offset));
        this.#hasVideo = Boolean(data[4] & 1);
      }
    }

    while (this.#header && data.length - offset >= 11) {
      const payloadSize = data.readUIntBE(offset + 1, 3);
      const tagSize = 11 + payloadSize;
      if (tagSize > maxTagBytes) return this.#fail('FLV tag exceeds the size limit');
      if (data.length - offset < tagSize + 4) break;
      if (data.readUInt32BE(offset + tagSize) !== tagSize) return this.#fail('Invalid FLV tag size');
      const end = offset + tagSize + 4;
      this.#accept(Buffer.from(data.subarray(offset, end)), payloadSize);
      offset = end;
    }
    this.#pending = offset === data.length ? empty : Buffer.from(data.subarray(offset));
  }

  attach(req, res) {
    if (this.#error) {
      res.writeHead(503);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'video/x-flv',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.flushHeaders();
    const client = { res, active: false };
    const detach = () => this.#clients.delete(client);
    this.#clients.add(client);
    res.once('close', detach);
    res.once('error', detach);
    this.#start(client);
  }

  reset() {
    this.#closeClients();
    this.#pending = empty;
    this.#header = this.#metadata = this.#videoConfig = this.#audioConfig = undefined;
    this.#hasVideo = false;
    this.#videoTimestamp = null;
    this.#clearGop();
    this.#bytesIn = this.#tags = 0;
    this.#error = null;
  }

  status() {
    let activeClients = 0;
    for (const client of this.#clients) if (client.active) activeClients++;
    return {
      ready: this.#gop.length > 0,
      clients: this.#clients.size,
      activeClients,
      bytesIn: this.#bytesIn,
      tags: this.#tags,
      gopBytes: this.#gopBytes,
      error: this.#error,
    };
  }

  #accept(tag, payloadSize) {
    this.#tags++;
    const type = tag[0] & 31;
    const audio = type === 8 && payloadSize > 0;
    const video = type === 9 && payloadSize > 0;
    const aac = audio && (tag[11] >>> 4) === 10;
    const avc = video && (tag[11] & 15) === 7;
    const aacConfig = aac && payloadSize >= 2 && tag[12] === 0;
    const avcConfig = avc && payloadSize >= 2 && tag[12] === 0;
    const audioData = audio && (!aac || (payloadSize >= 2 && tag[12] === 1));
    const videoData = video && (!avc || (payloadSize >= 2 && tag[12] === 1));
    const keyframe = videoData && (tag[11] >>> 4) === 1 && (!avc || this.#videoConfig);

    // H.264 configuration, audio and replaying an old tag cannot prove
    // video is advancing. FLV stores its high timestamp byte separately.
    if (videoData && avc && payloadSize > 5 && this.#videoConfig && (keyframe || this.#gop.length)) {
      const stamp = tag.readUIntBE(4, 3) + tag[7] * 0x1000000;
      const delta = (stamp - this.#videoTimestamp) >>> 0;
      if (this.#videoTimestamp === null || (delta > 0 && delta < 0x80000000)) this.#videoTimestamp = stamp;
    }

    if (type === 18 && tag.length <= maxConfigBytes) this.#metadata = tag;
    if (avcConfig && tag.length <= maxConfigBytes) {
      if (this.#videoConfig && !samePayload(this.#videoConfig, tag)) this.#clearGop();
      this.#videoConfig = tag;
    }
    if (aacConfig && tag.length <= maxConfigBytes) {
      if (this.#audioConfig && !samePayload(this.#audioConfig, tag)) this.#clearGop();
      this.#audioConfig = tag;
    }
    if (keyframe || (!this.#hasVideo && audioData && (!aac || this.#audioConfig))) {
      this.#clearGop();
      this.#cache(tag);
    } else if (this.#gop.length && (audioData || videoData)) {
      this.#cache(tag);
    }

    for (const client of this.#clients) {
      if (client.active) this.#write(client, tag);
      else this.#start(client);
    }
  }

  #cache(tag) {
    if (this.#gop.length >= maxGopTags || this.#gopBytes + tag.length > maxGopBytes) {
      this.#clearGop();
      return;
    }
    this.#gop.push(tag);
    this.#gopBytes += tag.length;
  }

  #clearGop() {
    this.#gop = [];
    this.#gopBytes = 0;
  }

  #start(client) {
    if (!this.#gop.length) return;
    client.active = true;
    const setup = [this.#header, this.#metadata, this.#videoConfig, this.#audioConfig];
    for (const tag of [...setup.filter(Boolean), ...this.#gop]) {
      if (!this.#write(client, tag)) break;
    }
  }

  #write(client, buffer) {
    const { res } = client;
    if (res.destroyed || res.writableEnded || res.writableLength + buffer.length > maxQueuedBytes) {
      this.#clients.delete(client);
      res.destroy();
      return false;
    }
    res.write(buffer);
    return true;
  }

  #closeClients() {
    const clients = this.#clients;
    this.#clients = new Set();
    for (const { res } of clients) res.end();
  }

  #fail(message) {
    this.reset();
    this.#error = message;
  }
}

function samePayload(left, right) {
  return left.subarray(11, -4).equals(right.subarray(11, -4));
}

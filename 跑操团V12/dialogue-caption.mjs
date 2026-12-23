// Shared caption pagination and labels. The track HUD handles warm-up and race.
const palettes = {
  '一二': { ink: '#871339', tint: '#ffe1eb', rim: '#e52b62' },
  '布布': { ink: '#074780', tint: '#dbf3ff', rim: '#0875c9' },
};
const font = ' "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
const clamp = n => Math.max(0, Math.min(1, n));

// Split once when a reply arrives, never in the video frame callback. Keep
// Chinese punctuation, quoted commands and short numbers together where possible.
const words = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', {granularity:'word'}) : null;
export function captionParts(text) {
  const chars = Array.from(text), parts = [];
  if (chars.length <= 12) return [text];
  const boundaries = words && new Set(Array.from(words.segment(text), word => word.index));
  let start = 0;
  while (chars.length - start > 12) {
    const left = chars.length - start;
    const ideal = left / Math.ceil(left / 12);
    let best = 12, cost = Infinity;
    for (let n = 3; n <= Math.min(12, left - 3); n++) {
      const prev = chars[start + n - 1], next = chars[start + n];
      let score = Math.abs(n - ideal);
      if (boundaries && !boundaries.has(start + n)) score += 3;
      if (/[，。！？、…～]/u.test(prev)) score -= 4;
      if (/[「“]/u.test(next) || /[」”]/u.test(prev)) score -= 2;
      if (/[，。！？、…～」”]/u.test(next) || /[「“]/u.test(prev)) score += 20;
      if (/\d/.test(prev) && /\d/.test(next)) score += 20;
      if (score < cost) { best = n; cost = score; }
    }
    parts.push(chars.slice(start, start + best).join(''));
    start += best;
  }
  parts.push(chars.slice(start).join(''));
  return parts;
}

export function captionLabel(caption) {
  if (caption.presenter && caption.speaker === '主持人') return 'AI';
  if (caption.duet) return '';
  if (caption.kind === 'ai') return 'AI';
  if (caption.kind === 'local') return caption.thanks ? '致谢' : caption.welcome ? '欢迎' : '问答';
  return '';
}

export function drawPhotoCaption(ctx, caption) {
  if (!caption || !Object.hasOwn(palettes, caption.speaker) ||
      typeof caption.text !== 'string' || !caption.text.trim()) return;
  const { speaker, text } = caption;
  const label = captionLabel(caption);
  const { ink, tint, rim } = palettes[speaker];
  const p = Number.isFinite(caption.progress) ? clamp(caption.progress) : .5;
  const opacity = Math.min(1, p * 15, (1 - p) * 12);
  if (!opacity) return;

  ctx.save();
  // Match the photo's camera, independent of the canvas CSS size.
  ctx.setTransform(1.52,0,0,1.52,129.6,232);
  ctx.globalAlpha *= opacity;
  ctx.font = '800 22px' + font;
  // A single readable line, with no typewriter effect or clipped punctuation.
  const lineWidth = label ? 248 : Math.min(356, Math.max(136, Math.ceil(ctx.measureText(text).width)));
  const tagWidth = label ? 78 : 64;
  const width = lineWidth + tagWidth + 18, x = (540 - width) / 2;
  const y = 749, height = 42;
  const center = y + height / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height/2);
  ctx.fillStyle = '#fffdf4';
  ctx.shadowColor = '#55371355';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = rim;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#35251d';
  ctx.fillText(text, x + tagWidth + 8 + lineWidth / 2, center + 1, lineWidth);
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, tagWidth, height - 6, height / 2 - 3);
  ctx.fillStyle = tint;
  ctx.fill();

  // The paw and name colours echo the two runners' name tags.
  ctx.fillStyle = ink;
  if (label) {
    ctx.font = '800 14px' + font;
    ctx.fillText(label, x + 21, center + 1, 29);
    ctx.font = '900 18px' + font;
    ctx.fillText(speaker, x + 57, center + 1, 36);
    ctx.restore();
    return;
  }
  const paw = x + 16;
  ctx.beginPath();
  ctx.ellipse(paw, center + 3, 5.7, 4.4, 0, 0, 2 * Math.PI);
  ctx.fill();
  for (const i of [-1.5, -.5, .5, 1.5]) {
    ctx.beginPath();
    ctx.ellipse(paw + i * 4.2, center - 5.5 + Math.abs(i) * 1.8, 1.75, 2.5, i * .24, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.font = '900 18px' + font;
  ctx.fillText(speaker, x + 44, center + 1, 36);
  ctx.restore();
}

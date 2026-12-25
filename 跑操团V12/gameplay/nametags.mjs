import {box,clamp,fontSpec,text} from './field.mjs';

const graphemes=new Intl.Segmenter('zh',{granularity:'grapheme'});
const memo=new Map();
export const campStyle={
  yi:{label:'一二派',cheer:'一二加油',ink:'#871339',tint:'#ffe1eb',rim:'#e52b62',
    bright:'#ff729c',road:['#fa7294','#ff9eb7','#f77096']},
  bu:{label:'布布派',cheer:'布布加油',ink:'#074780',tint:'#dbf3ff',rim:'#0875c9',
    bright:'#43c8ff',road:['#47a4eb','#83ccff','#4caded']},
};

// Split at whole graphemes nearest the visual midpoint, including emoji and
// combining marks. Keep measurements out of the animation loop.
export function fitName(c,name,limit,size,rows=2,height=Infinity) {
  const key=[limit,size,rows,height,name].join('|');
  if (memo.has(key)) return memo.get(key);
  c.font=fontSpec(size);
  const measure=s=>c.measureText(s).width;
  const width=measure(name);
  const lines=[];
  if (width<=limit*1.16 || rows===1) lines.push(name);
  else {
    const parts=Array.from(graphemes.segment(name),p=>p.segment);
    const sums=[0];
    for (const part of parts) sums.push(sums.at(-1)+measure(part));
    let start=0;
    for (let left=Math.min(rows,parts.length,Math.ceil(width/limit));left>1;left--) {
      const target=sums[start]+(sums.at(-1)-sums[start])/left;
      let end=start+1;
      while (end<=parts.length-left && Math.abs(sums[end+1]-target)<Math.abs(sums[end]-target)) end++;
      lines.push(parts.slice(start,end).join(''));
      start=end;
    }
    lines.push(parts.slice(start).join(''));
  }
  const longest=Math.max(1,...lines.map(measure));
  const font=Math.min(size,height/lines.length-1,size*Math.max(.80,limit/longest));
  const layout={lines,font,width:Math.min(limit,Math.ceil(longest*font/size)),height:(font+1)*lines.length};
  if (memo.size>=512) memo.delete(memo.keys().next().value);
  memo.set(key,layout);
  return layout;
}

export function drawName(c,layout,x,y,color,align='center') {
  const {lines,font,width}=layout;
  lines.forEach((line,i)=>text(c,line,x,y+(i-(lines.length-1)/2)*(font+1),font,width,color,800,align));
}

// Mark the four in-game companions directly on their name tags.
export function virtualStar(c,x,y,size=6) {
  c.beginPath();
  for (let i=0;i<8;i++) {
    const t=i*Math.PI/4, r=size*(i%2 ? .43 : 1);
    const dx=x+Math.cos(t)*r,dy=y+Math.sin(t)*r;
    if(i===0)c.moveTo(dx,dy);else c.lineTo(dx,dy);
  }
  c.fillStyle='#7542b2';
  c.fill();
}

function overlap(a,b,pad=1) {
  const w=(a.w+b.w)/2+pad-Math.abs(a.x-b.x);
  const h=(a.h+b.h)/2+pad-Math.abs(a.y-b.y);
  return w>0 && h>0 ? Math.min(w,a.w,b.w)*Math.min(h,a.h,b.h) : 0;
}

// Draw all tags after the bears. Give highlighted viewers and the leader
// first choice of space, with the usual position immediately above the head.
export function drawBadges(c,tags,obstacles,view,zoom) {
  // Apply only part of the camera zoom to the type. Keep the text legible
  // on a full course and avoid oversized labels in a close-up.
  const scale=clamp(.5+.5/zoom,.84,1.57);
  c.save();c.scale(scale,scale);
  for(const a of tags){a.x/=scale;a.top/=scale;a.bottom/=scale;}
  for(const o of obstacles){o.x/=scale;o.y/=scale;o.w/=scale;o.h/=scale;}
  const left=view.left/scale,right=view.right/scale,minY=view.top/scale,maxY=view.bottom/scale;
  // Keep adjacent outlines apart at close range. On a full track, give
  // the names priority over extra padding.
  const gutter=clamp((zoom-.6)*8,1,5);
  const placed=[];
  tags.sort((a,b)=>Number(b.high)-Number(a.high) || Number(b.leader)-Number(a.leader) ||
    Number(!!a.companion)-Number(!!b.companion) || a.id-b.id);
  for (const tag of tags) {
    const {x,top,bottom,high,leader,name}=tag;
    // On the straight, fit within one running slot before shifting tags.
    // This prevents a longer label from pushing every neighbour one place over.
    let gap=Infinity;
    for (const peer of tags) {
      const dx=Math.abs(x-peer.x);
      if (dx>=36 && Math.abs(top-peer.top)<9) gap=Math.min(gap,dx);
    }
    const packed=tag.packed || tags.length>=23;
    const compact=gap<57 && !packed && !high && !leader && name.length<=11;
    const size=high?15:leader?14:gap<95 || tags.length>18?11.5:12.7;
    const max=high?182:leader?140:compact?32:packed?63:Math.min(tags.length>18?85:104,Math.max(60,Math.floor(gap)-11));
    let best, penalty=Infinity;
    const narrow=high?110:leader?86:68;
    for (const limit of max>narrow?[max,narrow]:[max]) {
      const mark=tag.companion ? 12 : 0;
      const layout=fitName(c,name,Math.max(28,limit-mark),size,(tag.packed || tag.companion) && name.length<=7?2:3);
      if (limit!==max && best && best.w<=limit+10) break;
      const w=Math.max(high?53:packed?27:compact?32:41,layout.width+mark+(high?10:compact||packed?5:8)),h=Math.ceil(layout.height)+(high?6:4);
      const shift=Math.min(w*.32,29);
      const under=bottom-top+h;
      const choices=[[0,0,0],[-shift,0,12],[shift,0,12],[0,-h-2,tag.packed?67:27],[0,under,34],
        [-shift,under,53],[shift,under,53],[-shift,-h-2,58],[shift,-h-2,58]];
      // Let longer names move out to the grass before stacking them
      // over a different bear's head.
      if(packed || gap<70 || tag.camp){
        const side=w/2+(bottom-top)*.46+3;
        for(const dx of [-side,side]){
          choices.push([dx,under*.5,tag.packed?45:70],[dx,0,78],[dx,under,91]);
        }
      }
      for (const [dx,dy,cost] of choices) {
        const candidate={x:clamp(x+dx,left+w/2+2,right-w/2-2),y:clamp(top-h/2+dy,minY+h/2,maxY-h/2),w,h,layout,tag};
        let score=cost+(limit===max?0:9);
        for (const other of placed) score+=overlap(candidate,other,gutter)*24;
        for (const other of obstacles) score+=overlap(candidate,other)*(other.weight??2);
        if (score<penalty) {penalty=score;best=candidate;}
        if (!penalty) break;
      }
      if (!penalty) break;
    }
    // At tight bends, clear a neighbouring label by just enough pixels to
    // keep both names legible instead of masking the end of one name.
    if (placed.some(other=>overlap(best,other,gutter)>0)) {
      const anchor=best;
      const {w,h}=anchor;
      for (const other of placed) {
        if (Math.abs(other.x-anchor.x)>(w+other.w)/2+gutter+1) continue;
        for (const sign of [-1,1]) {
          const positions=[[anchor.x,other.y+sign*((h+other.h)/2+gutter+1)],
            [other.x+sign*((w+other.w)/2+gutter+1),anchor.y]];
          for (const [cx,cy] of positions) {
            if (cx-w/2<left+2 || cx+w/2>right-2 || Math.abs(cx-x)>w/2+8) continue;
            if (cy-h/2<minY || cy+h/2>maxY || cy>bottom+h+18 || cy<top-h-36 || (cy>top && cy<bottom)) continue;
            const candidate={...anchor,x:cx,y:cy};
            let score=20+Math.abs(cy-top+h/2)+Math.abs(cx-x);
            for (const peer of placed) score+=overlap(candidate,peer,gutter)*24;
            for (const body of obstacles) score+=overlap(candidate,body)*(body.weight??.42);
            if (score<penalty) {penalty=score;best=candidate;}
          }
        }
      }
    }
    placed.push(best);
  }
  for (const {x,y,h,tag} of placed) {
    const below=y>tag.bottom;
    if (Math.abs(x-tag.x)>10 || Math.abs(y+h/2-tag.top)>3) {
      c.beginPath();
      c.moveTo(x,y);
      c.lineTo(tag.x,below?tag.bottom:tag.top);
      c.strokeStyle=tag.high?'#a95b1e':campStyle[tag.camp]?.ink??'#705541';
      c.lineWidth=1.2;
      c.stroke();
    }
  }
  for (const {x,y,w,h,layout,tag} of placed.reverse()) {
    const {high,leader}=tag;
    const badge=campStyle[tag.camp];
    const solid=badge&&!tag.companion&&!high&&!leader;
    box(c,x-w/2,y-h/2,w,h,6,high?'#ffeb81':leader?'#cd343e':solid?badge.ink:badge?.tint??'#fffef5fa',
      solid?'#fffdf3':badge?.rim??(high?'#a95b1e':'#4d382845'),high||badge?1.5:1,1.5);
    if(tag.companion)virtualStar(c,x-w/2+8,y,5.8);
    drawName(c,layout,x+(tag.companion?6:0),y,(leader&&!high)||solid?'white':badge?.ink??'#282019');
  }
  c.restore();
  // Optional cheers yield to the final positions of all names and bodies.
  return {placed,obstacles,scale};
}

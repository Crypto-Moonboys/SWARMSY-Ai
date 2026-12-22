// Ambient scenery, shot effects and interactive objects all draw directly on TESTINGONE's bit plane.
import {design as d} from './design.js';
const paint = d.weapon === 'spray';
const {sin,cos,round,PI} = Math;
const rail = tick => 500 + 360*sin(tick / d.period);
const tags = [185,500,815];
const tagY = i => 525 + ((i+d.phase)%3)*73;
export function objective(s) {
  return s.tick<s.boostEnd ? 'Super '+Math.ceil((s.boostEnd-s.tick)/30) :
    paint ? 'Tags '+s.tags.filter(Boolean).length+'/3' : 'Coil '+Math.floor(s.charge*100/d.need)+'%';
}
function boost(s) {
  s.boostEnd=s.tick+180;
  s.score+=200;
  if(d.reward==="clear") s.bolts.length=0; else s.shield=Math.min(3,s.shield+1);
  s.events.push({kind:'special'});
}
export function update(s) {
  s.arcs=s.arcs.filter(a=>s.tick-a.born<7);
  if (paint) {
    if (s.tick===s.boostEnd) s.tags.fill(false);
  } else if (s.tick>=s.boostEnd) {
    if (Math.abs(s.x-rail(s.tick))<d.width && !s.alt && s.tick>=s.respawn) s.charge++;
    else if (s.tick%4===0) s.charge=Math.max(0,s.charge-1);
    if (s.charge>=d.need) { s.charge=0; boost(s); }
  }
}
export function fire(s,shot) {
  if (!paint) return;
  // A twin fan every third trigger. Complete the mural to turn each volley into a five-way burst.
  if (++s.trigger%d.burst && s.tick>=s.boostEnd) return;
  for (const k of s.tick<s.boostEnd?[-2,-1,1,2]:[-1,1]) {
    const dx=shot.dx+k*d.spread/shot.life;
    s.shots.push({...shot,dx,ink:true});
  }
}
export function impact(s,b,hit,dist) {
  if (paint) {
    if (s.tick<s.boostEnd) return;
    tags.forEach((x,i)=>{
      if(!s.tags[i] && dist(s,x-b.x,tagY(i)-b.y)<78) {
        s.tags[i]=true;
        s.score+=50;
        s.events.push({kind:'tag'});
      }
    });
    if(s.tags.every(Boolean)) boost(s);
    return;
  }
  let x=b.x,y=b.y;
  const visited=new Set();
  const powered=s.tick<s.boostEnd;
  for(let i=0;i<(powered?5:d.links);i++) {
    let best, range=powered?340:d.range;
    for(const e of s.enemies) {
      if(e.age<0||e.hp<=0||e.y<0||visited.has(e)) continue;
      const gap=dist(s,e.x-x,e.y-y);
      if(gap<range && (i || gap>84)) {best=e;range=gap;}
    }
    if(!best) break;
    visited.add(best);
    s.arcs.push({x,y,u:best.x,v:best.y,born:s.tick});
    hit(s,best,1,i);
    x=best.x; y=best.y;
  }
}
function emblem(p,x,y,k,pen) {
  for(let j=0;j<8;j++) for(let i=0;i<5;i++) if(d.rows[j]&(1<<i)) {
    p.bar(x+(i-4)*k,y+(j-4)*k,k,k,pen);
    p.bar(x+(4-i)*k,y+(j-4)*k,k,k,pen);
  }
}
function spark(p,x,y,u,v,t) {
  let a=x,b=y;
  for(let i=1;i<=9;i++){
    const f=i/9, wobble=i===9?0:sin(i*57+Math.floor(t*18))*6;
    const c=x+(u-x)*f+wobble, e=y+(v-y)*f-wobble;
    p.line(a-1,b-1,c-1,e-1,0,4); p.line(a,b,c,e,1,2); a=c;b=e;
  }
}
export function mural(p,w,h,t,s,home) {
  const k=Math.max(1,round(Math.min(w,h)/300));
  if (paint) {
    // Brick party walls, fire escapes, dripping ink and cable-hung stencil boards.
    for(const side of [0,1]) {
      const width=17*k, edge=side?w-width:0;
      const top=round(h*(side ? .49 : .38));
      p.box(edge,top,width,h-top,4,0,2);
      for(let y=top+4*k,j=0;y<h;y+=4*k,j++){
        p.bar(edge,y,width,1,2);
        p.bar(edge+(j%2?4:12)*k,y,1,4*k,2);
        if(j%8===1) {
          p.box(edge+2*k,y,12*k,14*k,4,1,k);
          p.bar(edge+7*k,y,2*k,14*k,4);
          p.bar(edge,y+9*k,width,k,4);
          p.line(edge,y+15*k,edge+width,y+29*k,1,k);
        }
      }
    }
    for(let i=0;i<3;i++){
      const x=w*tags[i]/1000,y=h*(home ? .72 : tagY(i)/1000);
      const filled=!home&&s.tags[i];
      for(const sign of [-1,1])p.line(x+sign*7*k,y-9*k,x+sign*11*k,y-19*k);
      p.box(x-11*k,y-9*k,22*k,18*k,0,4,k);
      p.bar(x-9*k,y-7*k,18*k,14*k,filled?4:0);
      emblem(p,x,y,k,filled?0:4);
      for(let j=0;j<7;j++)p.bar(x+(j-3)*3*k,y+8*k,k,k*(2+((d.rows[j]+i)%7)),4);
      if(!filled) p.star(x+8*k,y-6*k,k*(2+sin(t*4+i)));
    }
  } else {
    // A moving electric locomotive runs between the iron trusses.
    const y=round(h*.71), span=56*k;
    for(let x=0;x<w;x+=span) {
      p.line(x,y,x+span/2,y+15*k,1,2);
      p.line(x+span/2,y+15*k,x+span,y,1,2);
      p.bar(x,y,3*k,29*k,3);
      p.oval(x+2*k,y+2*k,2*k,2*k,4);
    }
    p.bar(0,y,w,3*k,4);p.bar(0,y+4*k,w,k,0);
    const x=w*(home ? .5+.36*sin(t*.5):rail(s.tick)/1000);
    for(let j=-1;j<=1;j++){
      const a=x+j*34*k;
      p.box(a-16*k,y-14*k,32*k,12*k,4,0,k);
      for(let q=-12;q<13;q+=5)p.bar(a+q*k,y-11*k,3*k,4*k,2+((q+13)%3));
      for(const q of [-10,10])p.oval(a+q*k,y-2*k,2*k,2*k,4);
      p.bar(a-16*k,y-5*k,32*k,k,3);
    }
    p.box(x-7*k,y-15*k,14*k,13*k);emblem(p,x,y-8*k,k,4);
    p.line(x-7*k,y-15*k,x+2*k,y-23*k,1,2);
    p.line(x+2*k,y-23*k,x-3*k,y-28*k,1,2);
    p.bar(0,y-28*k,w,1,4);p.star(x-3*k,y-28*k,5*k);
    if(!home) {
      const a=x-w*d.width/1000, width=w*d.width/500;
      p.box(a,h*.917,width,6*k,4,0);
      p.bar(a,h*.917,width*(s.tick<s.boostEnd?1:s.charge/d.need),5*k,4);
      if(Math.abs(s.x-rail(s.tick))<d.width) spark(p,x,y,s.x*w/1000,h*.91,t);
      for(const arc of s.arcs)spark(p,arc.x*w/1000,arc.y*h/1000,arc.u*w/1000,arc.v*h/1000,t);
    }
  }
  if(!home)for(const b of s.shots) {
    const x=b.x*w/1000,y=b.y*h/1000;
    if(paint)for(let i=0;i<9;i++)p.oval(x+cos(i*5)*k*(5+i),y+sin(i*5)*k*(5+i),k*(1+i%2),k,4);
    else p.arc(x,y,8*k,8*k);
  }
}

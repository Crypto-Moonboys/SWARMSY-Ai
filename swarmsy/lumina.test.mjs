import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {dispatch,roster,compile} from './lumina.mjs';
import {spawnSync} from 'node:child_process';

const samples=[
 {rows:[17,27,31,10,31,21,14,4],power:22,spacing:21,rhythm:17,reward:'clear'},
 {rows:[2,6,12,31,7,14,8,16],power:13,spacing:22,rhythm:28,reward:'repair'}
];
test('repetitive input cannot produce consecutive duplicate waves',()=>{
 for(let n=0;n<32;n++){
  const {patterns}=compile(2,{rows:Array(8).fill(n),power:n,rhythm:n,spacing:n,reward:'clear'});
  assert.equal(patterns.length,20);
  assert.ok(patterns.every((x,i)=>x!==patterns[i-1]));
  for(let i=0;i<20;i+=5) assert.equal(new Set(patterns.slice(i,i+5)).size,5);
 }
});
test('Eddie alone, isolated Lumina run, retry and resume',async t=>{
 assert.equal(roster.length,9);
 assert.deepEqual(roster.filter(x=>x.enabled).map(x=>x.id),['graffpunks']);
 for(const entry of roster.filter(x=>!x.enabled)) await assert.rejects(dispatch(entry.id,{}),/inactive/);
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'eddie-'));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 process.env.HOME=home;
 const lumina=(await import('../scripts/block-topia-build-queue.cjs')).default;
 let calls=0;
 const runtime={runLocalDraft:(id,project,skill)=>lumina.runLocalDraft(id,project,ctx=>skill({...ctx,model:(role,_,ctx)=>{
   assert.ok(ctx.levelOne.picks.length);
   assert.match(ctx.levelOne.picks[0].code,/^function/);
   assert.equal(role,'Eddie Stax');
   calls++;
   if(calls===1)return samples[0];
   if(calls<4)return {rows:[-1]};
   return samples[1];
 }}))};
 await assert.rejects(dispatch('graffpunks',runtime),/Invalid local/);
 const {dir}=await dispatch('graffpunks',runtime);
 for(const n of [2,3]){
  const level=path.join(dir,'level-'+n);
  await assert.rejects(fs.access(path.join(level,"server.mjs")),{code:"ENOENT"});
  for(const file of ['game.js','engine.js','level-kit.js','wtf.js'])assert.equal(spawnSync(process.execPath,['--check',path.join(level,file)]).status,0);
  assert.doesNotMatch(await fs.readFile(path.join(level,'game.js'),'utf8'),/fetch\(|wtf = false/);
  const html=await fs.readFile(path.join(dir,'TESTINGONE-Level-'+n+'.html'),'utf8');
  const {imports}=JSON.parse(html.match(/<script type="importmap">(.+?)<\/script>/)[1]);
  const unpack=file=>Buffer.from(imports['draft/'+file].split(',')[1],'base64').toString();
  const client=unpack('game.js');
  assert.doesNotMatch(client,/fetch\(|wtf = el\.id/);
  if(client.includes("draft/range.js")){
    assert.match(client,/doubleTap/);
    assert.match(unpack('range.js'),/function paintRange/);
    assert.match(unpack('wtf.js'),/function traceLaser/);
  }
  const engine=await import(path.join(level,'engine.js'));
  const k=await import(path.join(level,'level-kit.js'));
  const {press}=await import(path.join(level,'wtf.js'));
  const {Plane}=await import(path.join(level,'mono.js'));
  assert.equal(engine.END/engine.HZ,600);
  const state=engine.create(11);
  if(n===2){
   for(const [i,x] of [185,500,815].entries())k.impact(state,{x,y:525+((i+2)%3)*73},null,(_,a,b)=>Math.hypot(a,b));
   assert.equal(state.boostEnd,180);
   k.fire(state,{life:4,dx:1});assert.equal(state.shots.length,4);
  }else{
   state.enemies=[120,250,400].map(x=>({x,age:3,hp:2,y:300}));
   k.impact(state,{x:0,y:300},e=>{},(_,a,b)=>Math.hypot(a,b));
   assert.equal(state.arcs.length,2);
   for(let i=0;i<51;i++){state.x=500+360*Math.sin(i/93);state.tick=i;k.update(state);}
   assert.ok(state.boostEnd>state.tick);
  }
  for(const [mode,w,h] of [[0,480,270],[1,270,480],[2,360,360]]){
   const s=engine.create(11);
   for(const home of [true,false]){
    const scene=press(w,h,mode,home);
    scene.back(2,home?null:s,[],false);
    scene.finish(new Plane(w,h,true),{createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      putImageData:im=>assert.equal(new Set(new Uint32Array(im.data.buffer)).size,2)});
   }
   for(let i=0;i<engine.END;i++){
    engine.step(s,engine.command(mode,0,engine.canFire(s)?engine.autoAim(s):null));
   }
   assert.equal(s.tick,18000);
   assert.ok(Number.isFinite(s.score));
  }
 }
 assert.equal((await dispatch('graffpunks',runtime)).cached,true);
 assert.equal(calls,4);
});

test('the full snapshot is checked, including non-playable sources',async t=>{
  const {reference}=await import('./reference.mjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'level-one-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const game=path.join(dir,'testingone');
  await fs.mkdir(game);
  await fs.writeFile(path.join(game,'server.mjs'),'changed');
  await fs.writeFile(path.join(dir,'level-one.json'),JSON.stringify({
    source:'a'.repeat(40),files:{'server.mjs':'0'.repeat(40)}
  }));
  await assert.rejects(reference(game),/source changed: server.mjs/);
});

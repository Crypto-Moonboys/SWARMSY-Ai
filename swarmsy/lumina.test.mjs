import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {dispatch,roster} from './lumina.mjs';
import {spawnSync} from 'node:child_process';

test('single Eddie assignment, constrained options, unranked and one-bit', async t=>{
  assert.equal(roster.length,9);
  assert.deepEqual(roster.filter(x=>x.enabled).map(x=>x.id),['graffpunks']);
  for(const entry of roster.filter(x=>!x.enabled)) await assert.rejects(dispatch(entry.id,{}),/inactive/);
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'eddie-'));
  t.after(()=>fs.rm(home,{recursive:true,force:true}));
  process.env.HOME=home;
  const lumina=(await import('../scripts/block-topia-build-queue.cjs')).default;
  let calls=0;
  const stub=model=>({runLocalDraft:(id,project,skill)=>lumina.runLocalDraft(id,project,ctx=>skill({...ctx,model}))});
  await assert.rejects(dispatch('graffpunks',stub(()=>({patterns:Array(20).fill(12)}))),/twenty/);
  const runtime=stub((role,task,brief)=>{
    assert.equal(role,'Eddie Stax');
    assert.equal(brief.previous.length,calls?20:0);
    calls++;
    return {patterns:Array.from({length:20},(_,i)=>(i+calls)%5)};
  });
  const {dir}=await dispatch('graffpunks',runtime);
  for(const n of [2,3]){
    const level=path.join(dir,'level-'+n);
    for(const file of ['game.js','engine.js'])assert.equal(spawnSync(process.execPath,['--check',path.join(level,file)]).status,0);
    assert.doesNotMatch(await fs.readFile(path.join(level,'game.js'),'utf8'),/fetch\(|wtf = false/);
    const engine=await import(path.join(level,'engine.js'));
    assert.equal(engine.END/engine.HZ,600);
    assert.equal(engine.END/engine.WAVE,20);
    const state=engine.create(11);
    for(let i=0;i<engine.END;i++)engine.step(state);
  }
  assert.equal((await dispatch('graffpunks',runtime)).cached,true);
  assert.equal(calls,2);
});

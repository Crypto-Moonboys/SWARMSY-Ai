import {pack} from './pack-level.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {LEADERS} from '../js/waterfront-faction-identities.mjs';

import {reference} from './reference.mjs';
const templates = fileURLToPath(new URL('../testingone/', import.meta.url));
const active = new Set(['graffpunks']);
export const roster = Object.entries(LEADERS).map(([id, leader]) =>
  ({ id, leader, enabled: active.has(id) }));
const briefs = [
  ['Stencil Alley', 'Alternate flank attacks in narrow alleys. Give the painters time to reload.', 1],
  ['Rivet Viaduct', 'Sweeping train formations, pincers and a fierce last minute.', 3],
];
const integer = {type:'integer', minimum:0, maximum:31};
const properties = { rows:{type:'array',minItems:8,maxItems:8,items:integer},
  power:integer, rhythm:integer, spacing:integer, reward:{type:'string',enum:['clear','repair']} };
const format = {type:'object',additionalProperties:false,required:Object.keys(properties),properties};
export function compile(number, reply) {
  const {rows,power,rhythm,spacing,reward}=reply;
  if (!Array.isArray(rows)||rows.length!==8||![...rows,power,rhythm,spacing].every(n=>Number.isInteger(n)&&n>=0&&n<=31)
      || !['clear','repair'].includes(reward)) throw Error('Invalid local design');
  const paint=number===2;
  const motif=paint?[4,14,31,21,31,14,10,17]:[2,6,12,31,7,14,8,16];
  const glyph=new Set(rows).size<4?motif:rows;
  const patterns=[];
  for(let block=0;block<4;block++){
    const order=[0,1,2,3,4];
    let seed=101*number+31*rhythm+spacing+block*197+glyph[block];
    for(let j=4;j>0;j--){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const k=seed%(j+1);
      [order[k],order[j]]=[order[j],order[k]];
    }
    if(order[0]===patterns.at(-1))order.push(order.shift());
    if(patterns.join('').includes(order.join('')))order.splice(1,4,...order.slice(1).reverse());
    patterns.push(...order);
  }
  return {weapon:paint?'spray':'coil',rows:glyph,reward,patterns,
    phase:rhythm%3,spread:74+spacing*2,links:1+(power%2),range:180+spacing*3,
    need:38+power,period:65+rhythm,width:82+spacing,burst:3+power%2};
}

async function materialize(dir, number, name, offset, design, base) {
  const {source,files}=base;
  const {patterns}=design;
  const paint=number===2;
  const hint=paint?"Blast all 3 signs for five-way spray":"Follow the train on foot to charge chain lightning";
  const target = path.join(dir,'level-'+number);
  const tmp = await fs.mkdtemp(path.join(dir,'.draft-'));
  try {
    for(const file of Object.keys(files)){
      if(/^[\w-]+\.(js|webp|woff)$/.test(file)||['index.html','style.css'].includes(file))
        await fs.copyFile(path.join(templates,file),path.join(tmp,file));
    }
    async function edit(file, replacements) {
      const p = path.join(tmp,file);
      let code = await fs.readFile(p,'utf8');
      for (const [match, value] of replacements) {
        const next = code.replace(match,value);
        if (next === code) throw Error('Unexpected TESTINGONE source in '+file);
        code = next;
      }
      await fs.writeFile(p,code);
    }
    await fs.copyFile(fileURLToPath(new URL('./level-kit.mjs',import.meta.url)),path.join(tmp,'level-kit.js'));
    await fs.writeFile(path.join(tmp,'design.js'),'export const design='+JSON.stringify(design)+';');
    await edit('wtf.js',[
      ['import { Plane }', "import {mural} from './level-kit.js';\nimport { Plane }"],
      ['factory(p, w, h, t, home, mode, lights, alarm);','factory(p, w, h, t, home, mode, lights, alarm);\n    mural(p,w,h,t,s,home);'],
    ]);
    // The fixed opening and finale stay intact. Model output is only validated integers.
    await edit('engine.js', [
      ['export const HZ', "import {fire,impact,update} from './level-kit.js';\nexport const HZ"],
      ['seed: seed >>> 0,','seed: seed >>> 0, tags:[false,false,false], trigger:0, boostEnd:0, charge:0, arcs:[],'],
      ["s.events.push({ kind: 'launch'", "fire(s,s.shots.at(-1));\n  s.events.push({ kind: 'launch'"],
      ['// Bombs intercept','impact(s,b,hit,dist);\n  // Bombs intercept'],
      ['movePlayer(s, jumping);','movePlayer(s, jumping); update(s);'],
      ['const pattern = f % 5;',
      'const signature = '+JSON.stringify(patterns)+'[n - 1];\n  const pattern = f === 0 ? 0 : f % 3 === 0 ? (signature + '+offset+') % 5 : signature;']]);
    await edit('game.js', [
      ['import { chapter',"import {objective} from './level-kit.js';\nimport { chapter"],
      ["'Offline · Hold to fire'",JSON.stringify(hint)],
      ["hot ? 'Overdrive' : 'Power ' + (game.down % 15) + '/15'",'objective(game)'],
      ["if (e.kind === 'launch') {", "if(e.kind==='special'){toast('"+(paint?'Paint storm':'Tesla surge')+" +200',65);tone(210,1250,0.36);} if(e.kind==='tag')tone(620,980,0.09); if (e.kind === 'launch') {"],
      [/<p><strong>Classic run<\/strong>.*?<\/p>/,'<p><strong>'+name+'</strong> '+hint+'. '+(paint?'Every '+design.burst+' shots your gun splits.':'Chain shots arc to nearby ships. Stay under the locomotive to fill the coil.')+' Six seconds of super fire also '+(design.reward==='clear'?'clear incoming shots.':'restore one shield if damaged.')+'</p>'],
      [/async function api\(path, data\) \{[\s\S]*?\n\}/, "async function api() { throw Error('Unranked draft'); }"],
      [/'testingone-' \+ key/g,"'eddie-v3-"+number+"-' + key"],
      [/wtf = (?:false|el\.id === 'start');/, 'wtf = true;'], [/Play WTF mode/g,'Play '+name],
    ]);
    await edit('index.html', [
      ['TESTINGONE · Block Topia','TESTINGONE · '+name],
      ['id="classic"', 'id="classic" disabled style="display:none"'],
      ['aria-label="Play WTF mode"', 'aria-label="Play '+name+'"'],
    ]);
    await fs.writeFile(path.join(tmp,'level.json'),JSON.stringify({name,design,patterns,source,bits:1,seconds:600,ranked:false}));
    await fs.rename(tmp,target);
  } finally { await fs.rm(tmp,{recursive:true,force:true}); }
}

export async function dispatch(id, lumina) {
  const member = roster.find(entry => entry.id === id);
  if (!member || !active.has(id) || roster.length !== 9 || member.leader.character !== 'Eddie Stax')
    throw Error('Builder inactive');
  const base=await reference();
  const {source}=base;
  return lumina.runLocalDraft(id,'testingone-v3-'+source,async ({dir,model,checkpoint})=>{
    let previous = [];
    for (const [i,[name,theme,offset]] of briefs.entries()) {
      const number = i+2;
      const spec = await checkpoint(dir,'design-'+number+'.json',async ()=>{
        let failure;
        for(let attempt=1;attempt<=2;attempt++){
          try {
            const reply=await model(member.leader.character,
              'Use the Level 1 effect code as visual reference for the timing and emblem. Design an original mirrored eight-row pixel emblem using 5-bit row masks. Vary the rows. Pick power, rhythm and spacing (0-31) and a clear or repair bonus. No prose.',
              {levelOne:base.examples(number),leader:member.leader,name,theme,weapon:i?'chain lightning':'fan spray',
               objective:i?'track a moving electric train':'paint three murals',previous,attempt},
              format,{threads:2,contextTokens:2048,numPredict:160,timeoutMs:90000});
            const plan=compile(number,reply);
            if(plan.patterns.join()===previous.join()) throw Error('Duplicate level');
            return reply;
          } catch(error) {
            failure=error;
            console.error('Level',number,'attempt',attempt,'failed:',error.name);
          }
        }
        throw failure;
      });
      const design=compile(number,spec);
      const seq=design.patterns;
      const existing = await fs.readFile(path.join(dir,'level-'+number,'level.json'),'utf8')
        .catch(e=>{if(e.code!=='ENOENT') throw e;});
      if (!existing) await materialize(dir,number,name,offset,design,base);
      else if (JSON.parse(existing).source!==source || JSON.stringify(JSON.parse(existing).design)!==JSON.stringify(design))
        throw Error('Draft differs from saved choices');
      await pack(dir,number);
      previous = seq;
      console.log('Draft ready:', name,JSON.stringify(spec));
    }
    return {source, referenceFiles:Object.keys(base.files).length, leader:member.leader.character, levels:[2,3]};
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lumina = await import('../scripts/block-topia-build-queue.cjs');
  console.log('SWARMSY roster',roster.map(x=>x.leader.character+(x.enabled?' (active)':' (off)')).join(', '));
  console.log(await dispatch('graffpunks',lumina.default));
}

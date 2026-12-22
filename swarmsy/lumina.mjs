import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {LEADERS} from '../js/waterfront-faction-identities.mjs';

const source = 'd0f3e3ed01d58cf4a79d24549f8497500c6517a6';
const templates = fileURLToPath(new URL('../testingone/', import.meta.url));
const active = new Set(['graffpunks']);
export const roster = Object.entries(LEADERS).map(([id, leader]) =>
  ({ id, leader, enabled: active.has(id) }));
const briefs = [
  ['Stencil Alley', 'Alternate flank attacks in narrow alleys. Give the painters time to reload.', 1],
  ['Rivet Viaduct', 'Sweeping train formations, pincers and a fierce last minute.', 3],
];
const format = {type:'object', additionalProperties:false, required:['patterns'],
  properties:{patterns:{type:'array',minItems:20,maxItems:20,items:{type:'integer',enum:[0,1,2,3,4]}}}};
function valid(seq, previous) {
  if (!Array.isArray(seq) || seq.length !== 20 ||
      seq.some(n => !Number.isInteger(n) || n < 0 || n > 4) ||
      new Set(seq).size < 3 || seq.every((n,i)=>n===previous[i])) {
    throw new Error('Expected twenty varied, distinct legal formation choices');
  }
  return seq;
}

async function materialize(dir, number, name, offset, patterns) {
  const target = path.join(dir,'level-'+number);
  const tmp = await fs.mkdtemp(path.join(dir,'.draft-'));
  try {
    await fs.cp(templates,tmp,{recursive:true});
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
    // The fixed opening and finale stay intact. Model output is only validated integers.
    await edit('engine.js', [['const pattern = f % 5;',
      'const signature = '+JSON.stringify(patterns)+'[n - 1];\n  const pattern = f === 0 ? 0 : f % 3 === 0 ? (signature + '+offset+') % 5 : signature;']]);
    await edit('game.js', [
      [/async function api\(path, data\) \{[\s\S]*?\n\}/, "async function api() { throw Error('Unranked draft'); }"],
      [/'testingone-' \+ key/g,"'eddie-"+number+"-' + key"],
      ['wtf = false;', 'wtf = true;'], [/Play WTF mode/g,'Play '+name],
    ]);
    await edit('index.html', [
      ['TESTINGONE · Block Topia','TESTINGONE · '+name],
      ['id="classic"', 'id="classic" disabled style="display:none"'],
      ['aria-label="Play WTF mode"', 'aria-label="Play '+name+'"'],
    ]);
    await fs.writeFile(path.join(tmp,'level.json'),JSON.stringify({name,patterns,source,bits:1,seconds:600,ranked:false}));
    await fs.rename(tmp,target);
  } finally { await fs.rm(tmp,{recursive:true,force:true}); }
}

export async function dispatch(id, lumina) {
  const member = roster.find(entry => entry.id === id);
  if (!member || !active.has(id) || roster.length !== 9 || member.leader.character !== 'Eddie Stax')
    throw Error('Builder inactive');
  return lumina.runLocalDraft(id,'testingone-'+source,async ({dir,model,checkpoint})=>{
    let previous = [];
    for (const [i,[name,theme,offset]] of briefs.entries()) {
      const number = i+2;
      const seq = await checkpoint(dir,'wave-'+number+'.json',async ()=>{
        const reply = await model(member.leader.character,
          'Protect the Paint Path in Queens 3008. Design a ten-minute one-bit level. Choose one signature formation per 30-second wave. Use at least three different formations and avoid repeating the previous level.',
          {leader:member.leader,name,theme,waves:20,formations:['centre','left','right','weave','pincer'],previous},
          format,{threads:2,contextTokens:2048,numPredict:180,timeoutMs:120000});
        return valid(reply.patterns,previous);
      });
      valid(seq,previous);
      const existing = await fs.readFile(path.join(dir,'level-'+number,'level.json'),'utf8')
        .catch(e=>{if(e.code!=='ENOENT') throw e;});
      if (!existing) await materialize(dir,number,name,offset,seq);
      else if (JSON.parse(existing).source!==source || JSON.stringify(JSON.parse(existing).patterns)!==JSON.stringify(seq))
        throw Error('Draft differs from saved choices');
      previous = seq;
      console.log('Draft ready:', name);
    }
    return {source, leader:member.leader.character, levels:[2,3]};
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lumina = await import('../scripts/block-topia-build-queue.cjs');
  console.log('SWARMSY roster',roster.map(x=>x.leader.character+(x.enabled?' (active)':' (off)')).join(', '));
  console.log(await dispatch('graffpunks',lumina.default));
}

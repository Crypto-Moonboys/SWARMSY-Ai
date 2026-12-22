// Build a source catalogue without executing any game code.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const root=fileURLToPath(new URL('../testingone/',import.meta.url));
export async function reference(dir=root) {
  const {source,files}=JSON.parse(await fs.readFile(path.join(dir,'../level-one.json'),'utf8'));
  if(!/^[a-f0-9]{40}$/.test(source)) throw Error('Invalid game revision');
  const functions=[];
  for(const [file,sha] of Object.entries(files)){
    const bytes=await fs.readFile(path.join(dir,file));
    if(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==sha)
      throw Error('Level 1 source changed: '+file);
    if(!file.endsWith('.js'))continue;
    const code=bytes.toString();
    for(const m of code.matchAll(/\bfunction\s+(\w+)\s*\(/g)){
      functions.push({file,name:m[1],code:code.slice(m.index,m.index+280)});
    }
  }
  for(const file of ['engine.js','wtf.js','game.js','index.html','style.css','pixel.woff'])
    if(!Object.hasOwn(files,file))throw Error('Missing Level 1 file '+file);
  // Send different relevant extracts per design within the local model context.
  function examples(level){
    const terms=level===2?/paint|blast|impact|fire|burst|sparks|shatter/i:/laser|arc|train|moon|dragon|electric/i;
    const hits=functions.filter(f=>terms.test(f.name));
    const selected=hits.slice().sort((a,b)=>Number(b.file==='wtf.js')-Number(a.file==='wtf.js'));
    const priority=level===2?/blast|shatter/i:/laser|dragon/i;
    const picks=selected.sort((a,b)=>Number(priority.test(b.name))-Number(priority.test(a.name))).slice(0,2);
    return {source,effects:[...new Set(selected.map(f=>f.name))].slice(0,26),picks};
  }
  return {source,files,examples};
}

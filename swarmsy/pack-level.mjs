// Build a standalone, offline draft. Keep all assets and the one-bit font local.
import fs from 'node:fs/promises';
import path from 'node:path';
export async function pack(dir, number) {
  const root=path.join(dir,'level-'+number);
  const read=file=>fs.readFile(path.join(root,file),'utf8');
  const data=async (file,type)=>'data:'+type+';base64,'+(await fs.readFile(path.join(root,file))).toString('base64');
  const images={},imports={};
  for(const file of (await fs.readdir(root)).sort()){
    if(file.endsWith('.webp'))images[file.slice(0,-5)]=await data(file,'image/webp');
    if(file.endsWith('.js')){
      const code=(await read(file)).replaceAll("new URL(name + '.webp', import.meta.url).href","window.draftImages[name]")
        .replace(/from (['"])\.\//g,'from $1draft/');
      imports['draft/'+file]='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
    }
  }
  const css=(await read('style.css')).replace('pixel.woff',await data('pixel.woff','font/woff'));
  const html=(await read('index.html')).replace(/<link rel="preload"[^>]*>/,'')
    .replace('<link rel="stylesheet" href="style.css" />',()=>'<style>'+css+'</style>')
    .replace('<script type="module" src="game.js"></script>',()=>'<script>window.draftImages='+JSON.stringify(images)+'</script><script type="importmap">'+JSON.stringify({imports})+'</script><script type="module">import "draft/game.js"</script>');
  if(!html.includes('import "draft/game.js"')||!imports['draft/level-kit.js']) throw Error('Unexpected game entry');
  const name=path.join(dir,'TESTINGONE-Level-'+number+'.html');
  await fs.writeFile(name+'.tmp',html,{mode:0o600});
  await fs.rename(name+'.tmp',name);
}

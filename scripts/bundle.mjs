import {readdir,readFile,writeFile} from 'node:fs/promises';
const assets={};
for(const name of await readdir('public')) assets['/'+name]=await readFile('public/'+name,'utf8');
await writeFile('dist/server/index.js','const assets = '+JSON.stringify(assets)+';\n'+await readFile('worker/index.js','utf8'));

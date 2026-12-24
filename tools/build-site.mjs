import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

// Changing just main.js's query string leaves its relative imports cached.
// Give all modules, including dynamic imports, one content-specific parent.
const files=readdirSync('dist',{recursive:true}).filter(name=>name.endsWith('.js')).sort();
const hash=createHash('sha256');
for(const name of files)hash.update(name+'\0').update(readFileSync('dist/'+name)).update('\0');
const version='game-'+hash.digest('hex').slice(0,16);
const html=readFileSync('dist/index.html','utf8');
const entry="import('./main.js')";
if(!html.includes(entry))throw Error('Missing game entry point');

// Keep the original paths available to players with the old page open.
rmSync('out',{recursive:true,force:true});
cpSync('dist','out',{recursive:true});
for(const name of files)cpSync('dist/'+name,'out/'+version+'/'+name);
writeFileSync('out/index.html',html.replace(entry,"import('./"+version+"/main.js')"));

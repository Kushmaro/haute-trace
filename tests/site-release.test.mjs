import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

test('a change deep in the module tree gives the whole game a fresh URL',async t=>{
  const cwd=mkdtempSync(join(tmpdir(),'haute-release-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  cpSync('dist',join(cwd,'dist'),{recursive:true});
  const output=join(cwd,JSON.parse(readFileSync('.openai/hosting.json')).static.directory);
  function build(){
    execFileSync(process.execPath,[resolve('tools/build-site.mjs')],{cwd});
    const html=readFileSync(join(output,'index.html'),'utf8');
    const [,folder]=html.match(/import\('\.\/(game-[a-f0-9]+)\/main\.js'\)/);
    return join(output,folder);
  }
  const first=build();
  assert.equal(first,build());
  appendFileSync(join(cwd,'dist/footprints.js'),'\n// updated dependency\n');
  const next=build();
  assert.notEqual(next,first);
  for(const name of readdirSync('dist',{recursive:true}).filter(n=>n.endsWith('.js'))){
    assert.deepEqual(readFileSync(join(next,name)),readFileSync(join(cwd,'dist',name)));
  }
  // Simulate an old cached module without the named export required by resort.js.
  writeFileSync(join(output,'footprints.js'),'export {};');
  const resort=await import(pathToFileURL(join(next,'resort.js')));
  assert.equal(typeof resort.loadResort,'function');
});

// Boot the actual embedded Node entry with an isolated profile and verify HTTP.
// main.mjs publishes the unredacted URL to web-url (0600); logs mask its token.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const engine = fileURLToPath(new URL('../', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(),'dsh-03-smoke-'));
const env={...process.env,DSH_IOS_DATA:dir,DSH_IOS_PORT:'0',DSH_IOS_DEBUG:'0'};
delete env.DSH_IOS_HOME;
const child = spawn(process.execPath,[path.join(engine,'main.mjs')],{cwd:engine,env,stdio:['ignore','pipe','pipe']});
let output='';
for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output=(output+chunk).slice(-50000);});
let exited=false;
const done=new Promise(resolve=>child.once('exit',(code,signal)=>{exited=true;resolve({code,signal});}));
const stopAt=Date.now()+90000;
let served=false;
const redact=text=>text.replace(/token=[^\s&]+/g,'token=…');
try {
  while(Date.now()<stopAt&&!exited) {
    const published=await fs.readFile(path.join(dir,'web-url'),'utf8').catch(()=> '');
    if(published){
      const url=new URL(published.trim());
      if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('unexpected startup URL');
      const response=await fetch(url,{signal:AbortSignal.timeout(5000)}).catch(()=>null);
      if(response?.ok){console.log('Real engine HTTP startup passed:',response.status);served=true;break;}
    }
    if(/not restarting until the app asks/.test(output))break;
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  if(!served)throw Error('Engine did not serve a successful HTTP response: '+redact(output.slice(-12000)));
  // Serving HTTP is necessary but insufficient: do not accept a partially
  // activated profile, an incompatible builtin, or a crashed worker.
  const log=await fs.readFile(path.join(dir,'engine.log'),'utf8').catch(()=>output);
  if(/entry did not activate|entries did not activate|skipping profile bundle|engine error|\[dsh-ios\] uncaught|\[dsh-ios\] unhandled rejection|engine exited \(/.test(log))throw Error('Engine HTTP is up but required features failed to activate: '+redact(log.slice(-15000)));
} finally {
  if(!exited){child.kill('SIGTERM');await Promise.race([done,new Promise(resolve=>setTimeout(resolve,5000))]);if(!exited){child.kill('SIGKILL');await done;}}
  await fs.rm(dir,{recursive:true,force:true});
}

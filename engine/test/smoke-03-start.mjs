// Boot the real embedded Node entry with an empty temporary profile; never use user credentials.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const engine = fileURLToPath(new URL('../', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(),'dsh-03-smoke-'));
const child = spawn(process.execPath,[path.join(engine,'main.mjs')],{
  cwd:engine,env:{...process.env,DSH_IOS_DATA:dir,DSH_IOS_PORT:'0',DSH_IOS_DEBUG:'0'},
  stdio:['ignore','pipe','pipe']
});
let output='';
for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output=(output+chunk).slice(-50000);});
let exited=false;
const done=new Promise(resolve=>child.once('exit',(code,signal)=>{exited=true;resolve({code,signal});}));
const stopAt=Date.now()+90000;
try {
  while(Date.now()<stopAt&&!exited) {
    const log=await fs.readFile(path.join(dir,'engine.log'),'utf8').catch(()=> '');
    const match=(output+'\n'+log).match(/dsh web: (http:\/\/127\.0\.0\.1:\d+)/);
    if(match){
      const response=await fetch(match[1],{signal:AbortSignal.timeout(5000)}).catch(()=>null);
      if(response?.ok){console.log('Real engine HTTP startup passed:',response.status);process.exitCode=0;break;}
    }
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  if(process.exitCode!==0)throw Error('Engine did not serve a successful HTTP response: '+output.slice(-10000)+'\n'+(await fs.readFile(path.join(dir,'engine.log'),'utf8').catch(()=> '')).slice(-15000));
} finally {
  if(!exited){child.kill('SIGTERM');await Promise.race([done,new Promise(resolve=>setTimeout(resolve,5000))]);if(!exited){child.kill('SIGKILL');await done;}}
  await fs.rm(dir,{recursive:true,force:true});
}

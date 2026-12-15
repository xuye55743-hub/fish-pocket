// Boot the actual embedded Node entry with an isolated profile and verify HTTP.
// main.mjs publishes the unredacted URL to web-url (0600); logs mask its token.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { checkNative } from './native-03-checks.mjs';
const bundled = process.argv.includes('--bundle');
const market = process.argv.includes('--market');
const engine = fileURLToPath(new URL(bundled ? '../../app/build/nodejs-project/' : '../', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(),'dsh-03-smoke-'));
const env={...process.env,DSH_IOS_DATA:dir,DSH_IOS_PORT:'0',DSH_IOS_DEBUG:'0'};
delete env.DSH_IOS_HOME;
if (bundled) {
  // A desktop Node asks for its own platform package. Give the unmodified
  // loader the actual bundled iOS JS binding under that alias, outside the
  // bundle. This exercises pruning and the shim, not the iOS native ABI.
  const require = createRequire(path.join(engine, 'package.json'));
  const { platformPackageSuffix } = require('node-addon-native-custom-loader');
  const shim = path.dirname(require.resolve('node-addon-require-builtin-ios-arm64'));
  env.NODE_PATH = path.join(dir, 'binding');
  await fs.mkdir(env.NODE_PATH);
  await fs.symlink(shim, path.join(env.NODE_PATH, 'node-addon-require-builtin-' + platformPackageSuffix()), 'dir');
  console.log('Testing assembled JS bundle using iOS binding alias on', process.platform);
}
const child = spawn(process.execPath,[path.join(engine,'main.mjs')],{cwd:engine,env,stdio:['ignore','pipe','pipe']});
let output='';
for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output=(output+chunk).slice(-50000);});
let exited=false;
const done=new Promise(resolve=>child.once('exit',(code,signal)=>{exited=true;resolve({code,signal});}));
const stopAt=Date.now()+90000;
let served=false;
let lastProbe='web-url not published';
const redact=text=>text.replace(/token=[^\s&]+/g,'token=…');
try {
  while(Date.now()<stopAt&&!exited) {
    const published=await fs.readFile(path.join(dir,'web-url'),'utf8').catch(()=> '');
    if(published){
      const url=new URL(published.trim());
      if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('unexpected startup URL');
      // Match EngineClient.swift: exchange launch token for the session
      // cookie, then authenticate subsequent native JSON API calls with it.
      if(!url.searchParams.get('token'))throw Error('Engine startup URL has no access token');
      const auth=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(5000)}).catch(()=>null);
      const cookie=auth?.headers.get('set-cookie')?.split(';')[0];
      lastProbe=auth ? 'launch authentication HTTP '+auth.status : 'launch authentication connection failed';
      if(cookie && auth.status===303){
        const endpoint=new URL('/api/ios-speech/status',url);
        const response=await fetch(endpoint,{headers:{cookie,accept:'application/json'},signal:AbortSignal.timeout(5000)}).catch(()=>null);
        const status=await response?.json().catch(()=>null);
        lastProbe=response ? 'speech status HTTP '+response.status : 'HTTP connection failed';
        if(response?.ok&&typeof status?.ready==='boolean'){
          const unauthenticated=await fetch(endpoint,{signal:AbortSignal.timeout(5000)});
          if(unauthenticated.status!==401&&unauthenticated.status!==403)throw Error('Native endpoint accepted unauthenticated request');
          console.log('Real engine native API startup passed:',response.status);
          await checkNative({ url, cookie, dir, engine, market });
          served=true;break;
        }
      }
    }
    if(/not restarting until the app asks/.test(output))break;
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  if(!served)throw Error('Engine did not serve a successful native API response ('+lastProbe+'): '+redact(output.slice(-12000)));
  // Serving HTTP is necessary but insufficient: do not accept a partially
  // activated profile, an incompatible builtin, or a crashed worker.
  const log=await fs.readFile(path.join(dir,'engine.log'),'utf8').catch(()=>output);
  if(/entry did not activate|entries did not activate|skipping profile bundle|engine error|\[dsh-ios\] uncaught|\[dsh-ios\] unhandled rejection|engine exited \(/.test(log))throw Error('Engine HTTP is up but required features failed to activate: '+redact(log.slice(-15000)));
} finally {
  if(!exited){child.kill('SIGTERM');await Promise.race([done,new Promise(resolve=>setTimeout(resolve,5000))]);if(!exited){child.kill('SIGKILL');await done;}}
  await fs.rm(dir,{recursive:true,force:true});
}

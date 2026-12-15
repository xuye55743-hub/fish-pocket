import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve('node_modules');
const packages = ['dsh-session','dsh-session-data','dsh-session-data-persisted','dsh-session-persistence','dsh-session-projection','dsh-session-store','dsh-tools','dsh-official-bundles','dsh-agent-preset','dsh-fs','dsh-fs-local','cordis-plugin-include'];
for (const name of packages) {
  const full = '@deepseek-ai/' + name;
  try { console.log('EXPORTS',full,Object.keys(await import(full)).sort().join(' ')); }
  catch (error) { console.log('IMPORT FAILED',full,error.message); }
}
const terms = /appendPluginRecord|appendPlugin|pluginRecord|entryListSchema|latest-reminder|tool-fs|tool-read|tool-write/;
function scan(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const file=path.join(dir,entry.name);
    if (entry.isDirectory() && entry.name!=='node_modules') scan(file);
    else if (entry.isFile() && /\.(?:m?js|ts|ya?ml)$/.test(entry.name) && fs.statSync(file).size < 500000) {
      const lines=fs.readFileSync(file,'utf8').split('\n');
      const hits=lines.map((line,i)=>({line,i})).filter(x=>terms.test(x.line));
      if(hits.length) {
        console.log('FILE',path.relative(root,file));
        for(const {line,i} of hits.slice(0,30)) console.log(i+1,line.slice(0,400));
      }
    }
  }
}
for (const name of packages) scan(path.join(root,'@deepseek-ai',name));
scan(path.join(root,'@deepseek-ai','dsh','profiles'));
for(const file of ['src/host/connectors/index.js','src/host/connectors/gateway.js']) {
  const f=path.join(root,'ds-bot',file);
  if(fs.existsSync(f)) {
    const lines=fs.readFileSync(f,'utf8').split('\n');
    console.log('BOT CONNECTOR',file);
    for(let i=0;i<lines.length;i++) if(/https|loopback|insecure|private address/i.test(lines[i])) console.log(i+1,lines.slice(Math.max(0,i-2),i+3).join('\n').slice(0,1000));
  }
}

// Inspect the replacement session factory and executor APIs without bypassing tests.
const store = await import('@deepseek-ai/dsh-session-store');
for (const name of ['Session','SessionStore','SessionPreparation']) {
  const ctor=store[name];
  if (typeof ctor !== 'function') continue;
  console.log('SESSION API',name,'static',Object.getOwnPropertyNames(ctor),'prototype',Object.getOwnPropertyNames(ctor.prototype));
}
for(const name of ['dsh-session-store','dsh-session-data','dsh-session-data-persisted','dsh-tools','dsh-tool-bash','dsh-tool-fs','dsh-skill-office','dsh-ptc-runtime','cordis-plugin-include','cordis-plugin-loader']) {
  const dir=path.join(root,'@deepseek-ai',name);
  if(!fs.existsSync(dir)) continue;
  const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
  console.log('PACKAGE',name,JSON.stringify(pkg.exports??pkg.main));
  const lib=path.join(dir,'lib');
  if (!fs.existsSync(lib)) continue;
  for(const file of fs.readdirSync(lib).filter(n=>n.endsWith('.d.ts'))) {
    const lines=fs.readFileSync(path.join(lib,file),'utf8').split('\n');
    const hits=lines.map((line,i)=>({line,i})).filter(x=>/class Session|constructor\(|createSession|create\(|registerExecutor|execute\(|entryListSchema|export.*Schema|office_render|office_convert/.test(x.line));
    for(const {line,i} of hits.slice(0,35)) console.log('API',name,file,i+1,line.slice(0,500));
  }
}

// New packages put declarations in lib/types, not directly under lib.
for(const name of ['dsh-session-store','dsh-session-data','dsh-session','dsh-system-prompt','dsh-tools','dsh-tool-fs','dsh-ptc-runtime-node','dsh-skill-office','cordis-plugin-include','cordis-plugin-loader','dsh-app-boot']) {
  const dir=path.join(root,'@deepseek-ai',name,'lib','types');
  if (!fs.existsSync(dir)) continue;
  for(const entry of fs.readdirSync(dir,{recursive:true}).filter(n=>n.endsWith('.d.ts'))) {
    const lines=fs.readFileSync(path.join(dir,entry),'utf8').split('\n');
    for(let i=0;i<lines.length;i++) if(/class (Session|ArraySessionData|SystemPrompt|ToolsService)|fromData\(|buildSessionHeader|constructor\(|applyEntryPatches|parseEntryYaml|registerExecutor|execute\(|register\(|office_render|office_convert|PROTOCOL_VERSION/.test(lines[i])) console.log('DECL',name,entry,i+1,lines.slice(Math.max(0,i-1),i+3).join(' ').slice(0,700));
  }
}
const include=await import('@deepseek-ai/cordis-plugin-include');
const entryPatch=include.applyEntryPatches([{id:'fixture',name:'fixture',config:{a:1}}],[{id:'fixture',config:{a:2}}],()=>{});
console.log('ENTRY PATCH SHAPE',JSON.stringify(entryPatch));
const prompt=await import('@deepseek-ai/dsh-system-prompt');
console.log('PROMPT EXPORTS',Object.keys(prompt));
const tools=await import('@deepseek-ai/dsh-tools/pipeline');
console.log('PIPELINE EXPORTS',Object.keys(tools));

// Capture the upstream provider service and session constructors for subsequent migration.
for(const [name,rel,pattern] of [
 ['cordis','lib/index.js',/class Service/],
 ['dsh-llm-pi-ai','lib/index.js',/class PiAiProviderRegistry|function apply\(/],
 ['dsh-session-store','lib/types/index.d.ts',/SessionConstructionOptions|fromData\(/],
 ['dsh-session-data','lib/types/data.d.ts',/create\(id|abstract create|class SessionDataService/],
 ['dsh-session','lib/types/validation.d.ts',/checkSessionLog\(/],
 ['dsh-system-prompt','lib/types/index.d.ts',/assemble\(|refreshContext\(|system-prompt\/assemble/],
 ['dsh-tools','lib/types/index.d.ts',/selectRoot|root\(|resolve\(/],
]) {
  const file=path.join(root,'@deepseek-ai',name,rel);
  if(!fs.existsSync(file))continue;
  const lines=fs.readFileSync(file,'utf8').split('\n');
  for(let i=0;i<lines.length;i++)if(pattern.test(lines[i]))console.log('SOURCE',name,i+1,lines.slice(Math.max(0,i-2),i+35).join('\n').slice(0,10000));
}

// Test fixtures must mount the same prerequisites as the upstream services.
for(const name of ['dsh-system-prompt','dsh-tools','dsh-session-data-persisted','dsh-session-store','dsh-session','dsh-llm-pi-ai']) {
 const file=path.join(root,'@deepseek-ai',name,'lib','index.js');
 if(!fs.existsSync(file))continue;
 const lines=fs.readFileSync(file,'utf8').split('\n');
 const pattern=/static inject|class SystemPrompt|class ToolsService|class PersistedSessionDataService|static fromData\(|function checkSessionLog\(|function buildSessionHeader\(|class PiAiProviderRegistry|new PiAiProviderRegistry|function renderContextSections\(/;
 for(let i=0;i<lines.length;i++)if(pattern.test(lines[i]))console.log('FIXTURE SOURCE',name,i+1,lines.slice(Math.max(0,i-2),i+16).join('\n').slice(0,5000));
}

// Exact native registry and prompt assembly APIs; avoid emulating the old
// executor or using its old 'when' registration option without verification.
for(const [name,rel] of [
 ['dsh-tools','lib/types/index.d.ts'],
 ['dsh-tools','lib/types/native-registry.d.ts'],
 ['dsh-tools','lib/types/registry.d.ts'],
 ['dsh-system-prompt','lib/types/index.d.ts'],
 ['dsh-session-data','lib/types/data-array.d.ts'],
 ['dsh-session-projection','lib/types/index.d.ts'],
 ['dsh-tool-fs','lib/types/index.d.ts'],
 ['dsh-ptc-runtime-node','lib/types/index.d.ts'],
]) {
 const file=path.join(root,'@deepseek-ai',name,rel);
 if(fs.existsSync(file))console.log('FULL CONTRACT',name,rel,fs.readFileSync(file,'utf8').slice(0,45000));
}
const scope=path.join(root,'@deepseek-ai');
console.log('INSTALLED REGISTRY PACKAGES',fs.readdirSync(scope).filter(name=>/registry|tool-fs|office|session-data|time-context|reminder/.test(name)));

// Read actual replacement packages and composed preset source, including
// the projection service's own injection requirements.
for(const name of ['dsh-session-projection','dsh-tool-registry-native','dsh-skill-office','dsh-official-bundles','dsh-latest-reminder','dsh-ptc-runtime-node']) {
 const dir=path.join(root,'@deepseek-ai',name);
 if(!fs.existsSync(dir))continue;
 const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
 console.log('REPLACEMENT PACKAGE',name,JSON.stringify(pkg.exports??pkg.main));
 for(const entry of ['lib/index.js','lib/types/index.d.ts']) {
  const file=path.join(dir,entry);
  if(!fs.existsSync(file))continue;
  const lines=fs.readFileSync(file,'utf8').split('\n');
  for(let i=0;i<lines.length;i++)if(/static inject|export.*inject|setRoot\(|office_render|office_convert|latest-reminder|tool-fs|preset-chat|class SessionProjectionRegistry|function apply\(/.test(lines[i]))console.log('REPLACEMENT SOURCE',name,entry,i+1,lines.slice(Math.max(0,i-2),i+22).join('\n').slice(0,6000));
 }
}

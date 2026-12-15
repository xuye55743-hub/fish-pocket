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

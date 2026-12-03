import { spawn } from 'node:child_process';
const children=[spawn(process.execPath,['server/start.js'],{stdio:'inherit'}),spawn('npm',['run','dev'],{stdio:'inherit',shell:process.platform==='win32'})];
const stop=()=>{for(const child of children) child.kill('SIGTERM');};
process.on('SIGINT',stop);process.on('SIGTERM',stop);
for(const child of children) child.on('exit',(code)=>{if(code) {stop();process.exitCode=code;}});

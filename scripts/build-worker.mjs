import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import path from 'node:path';
const app=await readFile('dist/app.js','utf8');
function slice(a,b){const i=app.indexOf(a),j=app.indexOf(b,i+1);if(i<0||j<0)throw Error('Shared code markers missing: '+a+' '+b);return app.slice(i,j)}
const catalog=slice('const catalogRows=','const PREP_UNIT_MS=');
const pricing=slice('const confirmedTransactions=','function addCombo(');
const assets={};for(const relative of ['index.html','app.js','styles.css',...(await readdir('dist/assets')).map(f=>'assets/'+f)]){
 const ext=path.extname(relative),type={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg'}[ext];if(!type)continue;
 // Published frontend never falls back to local order/queue generation.
 const contents=relative==='app.js'?Buffer.from(app.replace("const REMOTE=typeof fetch==='function';","const REMOTE=true;")):await readFile('dist/'+relative);
 assets['/'+relative]={type,data:contents.toString('base64')};
}
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js','// Generated from the UI catalogue, pricing, and server API.\n'+catalog+'\n'+pricing+'\nconst ASSETS='+JSON.stringify(assets)+';\n'+await readFile('worker/api.mjs','utf8'));
await writeFile('dist/.openai/hosting.json',await readFile('.openai/hosting.json'));
console.log('Built shared database Worker and '+Object.keys(assets).length+' assets.');

import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import worker from '../dist/server/index.js';

try{process.loadEnvFile('.env')}catch{}

let DB;
let neonPool;
if(process.env.DATABASE_URL){
 neonPool=new pg.Pool({
  connectionString:process.env.DATABASE_URL,
  ssl:{rejectUnauthorized:false}
 });
 await neonPool.query(readFileSync('drizzle/neon_campus_shared.sql','utf8'));
 const postgresSql=(sql)=>{
  let out=sql.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/i,'INSERT INTO');
  let index=0;
  out=out.replace(/\?/g,()=>'$'+(++index));
  if(/^\s*INSERT\s+INTO\s+campus_state\b/i.test(out)&&/\bVALUES\s*\(/i.test(out)&&!/\bON\s+CONFLICT\b/i.test(out))
   out+=' ON CONFLICT (id) DO NOTHING';
  return out;
 };
 DB={prepare(sql){let args=[];return {bind(...v){args=v;return this},async first(){const r=await neonPool.query(postgresSql(sql),args);return r.rows[0]||null},async run(){const r=await neonPool.query(postgresSql(sql),args);return {meta:{changes:r.rowCount??0}}}}}};
 console.log('Campus Bite preview using Neon/PostgreSQL.');
}else{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync('drizzle/0000_campus_shared.sql','utf8'));
 DB={prepare(sql){const st=db.prepare(sql);let args=[];return {bind(...v){args=v;return this},async first(){return st.get(...args)||null},async run(){return {meta:{changes:Number(st.run(...args).changes)}}}}}};
 console.log('Campus Bite preview using isolated in-memory SQLite.');
}
const argv=process.argv;const port=Number(process.env.PORT||argv[argv.indexOf('--port')+1]||3000)||3000;
const maintenance=async()=>{
 try{await worker.fetch(new Request('http://localhost:'+port+'/.internal/chat-maintenance',{method:'POST',headers:{'x-maintenance-secret':process.env.CHAT_MAINTENANCE_SECRET||''}}),{DB})}catch{}
};
maintenance();setInterval(maintenance,60*1000);
http.createServer(async(req,res)=>{try{const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);const r=await worker.fetch(new Request('http://localhost:'+port+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body})}),{DB});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}catch(e){res.writeHead(500);res.end('Preview error: '+e.message)}}).listen(port,'0.0.0.0',()=>console.log('Campus Bite test preview on port '+port));

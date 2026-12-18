
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const fixedNow=Date.parse('2026-12-18T12:00:00+05:30'),realNow=Date.now;Date.now=()=>fixedNow;
const sqlite=new DatabaseSync(':memory:');sqlite.exec(fs.readFileSync('drizzle/0000_campus_shared.sql','utf8'));
const DB={prepare(sql){const st=sqlite.prepare(sql);let args=[];return {bind(...v){args=v;return this},async first(){return st.get(...args)||null},async run(){return {meta:{changes:Number(st.run(...args).changes)}}}}}};
const worker=(await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('dist/server/index.js')).toString('base64'))).default;
const src=fs.readFileSync('dist/app.js','utf8');
const serverFetch=(url,options)=>worker.fetch(new Request('https://test.campus.local'+url,options),{DB});
function client(){
const storage=()=>{let map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)}};
const handlers={},windowHandlers={},nodes=new Map(),timers=[],stats={printed:0,downloaded:[],errors:[],hashWrites:0};
let markup='';
const app={get innerHTML(){return markup},set innerHTML(v){markup=v;for(const [id,node] of nodes){node.isConnected=false}nodes.clear()},addEventListener(type,f){handlers[type]=f}};
const makeNode=id=>({id,innerHTML:'',value:'',textContent:'',isConnected:true,open:false,style:{},classList:{toggle(){},add(){},remove(){},contains(){return false}},setAttribute(k,v){this[k]=v},contains(){return false},matches(){return false}});
const decode=s=>s.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
function getNode(id){if(id==='app')return app;if(!nodes.has(id))nodes.set(id,makeNode(id));return nodes.get(id)}
// Retrieve rendered controls, including those updated inside focused regions.
function controls(extra=''){return [...(markup+' '+extra).matchAll(/<(button|a)\b([^>]*)>/g)].map(m=>{let attrs=m[2],dataset={};for(const a of attrs.matchAll(/data-([\w-]+)="([^"]*)"/g)){dataset[a[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=decode(a[2])}return {tagName:m[1].toUpperCase(),dataset,disabled:/\bdisabled\b/.test(attrs),classList:{toggle(){}},setAttribute(){}}})}
const submitBtn={disabled:false};
const document={documentElement:makeNode('html'),body:{classList:{toggle(){}},append(){}},activeElement:null,getElementById:getNode,querySelector(sel){if(sel==='.demo-panel')return getNode('demo-panel');return null},querySelectorAll(sel){if(sel==='[data-category]')return controls().filter(x=>x.dataset.category);if(sel==='.theme-btn')return controls().filter(x=>x.dataset.action==='theme');return []},createElement(){return {style:{},click(){stats.downloaded.push(this.download)},remove(){}}}};
const location={hash:''};
const browserHistory={pushState(state,title,hash){stats.hashWrites++;location.hash=hash},replaceState(state,title,hash){stats.hashWrites++;location.hash=hash}};
const fixedNow=Date.parse("2026-12-18T12:00:00+05:30");class TestDate extends Date{constructor(...args){super(...(args.length?args:[fixedNow]))}static now(){return fixedNow}};
const context=vm.createContext({console:{log:console.log,error(...x){stats.errors.push(x.join(' '))}},handlers,windowHandlers,stats,controls,getNode,assert,Date:TestDate,Intl,fetch:serverFetch,crypto:webcrypto,TextEncoder,Uint8Array,Number,String,Math,JSON,Array,Object,Error,Promise,Blob,URL:{createObjectURL(){return 'blob:test'},revokeObjectURL(){}},setInterval(f){timers.push(f)},setTimeout(){return 1},clearTimeout(){},localStorage:storage(),sessionStorage:storage(),location,history:browserHistory,addEventListener(type,f){windowHandlers[type]=f},scrollY:0,scrollTo(){},print(){stats.printed++},document,navigator:{},FormData:class{constructor(t){this.t=t}get(k){return this.t.fields[k]??null}},confirm:()=>true,timers,submitBtn});
context.window=context; // The browser's window and classic JS global object are the same.
vm.runInContext(src,context);
return {context,run:code=>vm.runInContext(code,context),markup:()=>markup};

}
const student=client(),staff=client();
const check=(ok,what)=>{assert.ok(ok,what);console.log('PASS:',what)};
const click=async(c,ds)=>{c.context.requested=ds;c.run(`(()=>{const b=controls().find(b=>Object.entries(requested).every(([k,v])=>b.dataset[k]===String(v)));if(!b)throw Error('Control not rendered: '+JSON.stringify(requested));if(b.disabled)throw Error('Control disabled: '+JSON.stringify(requested));handlers.click({target:{closest(){return b}},preventDefault(){}})})()`);await wait(c)};
const submit=async(c,id,fields)=>{c.context.formFields=fields;c.context.formId=id;await c.run(`handlers.submit({preventDefault(){},target:{id:formId,fields:formFields,querySelector(){return submitBtn}}})`);await wait(c)};
async function wait(c){for(let i=0;i<100;i++){if(!c.run('remoteBusy'))return;await new Promise(r=>setTimeout(r,10))}throw Error('UI action timed out')}
async function poll(c){for(let i=0;i<100&&c.run('remotePolling');i++)await new Promise(r=>setTimeout(r,10));await c.run('remotePoll()');c.run('remoteTick()')}
try{
 check(student.markup().includes('Create your account')&&staff.markup().includes('Canteen staff login'),'separate UI sessions render login');
 await submit(student,'auth-form',{roll:'UI001',name:'Fictional UI Student',email:'ui001@example.test',password:'test-password',confirm:'test-password'});
 check(student.markup().includes('Welcome back'),'server-backed registration navigates to login');
 await submit(student,'auth-form',{roll:'UI001',password:'test-password'});check(student.markup().includes('Recommended for You')&&student.run('user.roll')==='UI001','student login opens full student homepage');
 await click(staff,{action:'admin-login'});await submit(staff,'admin-login-form',{username:'admin',password:'admin'});check(staff.markup().includes('Kitchen overview'),'staff login opens dashboard');
 await click(staff,{admin:'settings'});await submit(staff,'admin-hours-form',{open:'10:00',close:'17:30',interval:'30',capacity:'4'});await poll(student);check(student.run('db.hours.open')==='10:00'&&student.run('db.hours.capacity')===4,'staff settings form updates student polling state');
 await click(staff,{action:'admin-toggle'});await poll(student);check(student.markup().includes('Canteen closed'),'student homepage updates when admin pauses canteen');
 await click(staff,{action:'admin-toggle'});await poll(student);check(student.markup().includes('Canteen open'),'student homepage updates when admin reopens');
 await click(student,{action:'go-menu'});await click(student,{qty:'idli',delta:1});await click(student,{route:'cart'});check(student.run('cart().idli')===1&&student.markup().includes('₹15'),'real delegated add-to-cart hits shared server');
 await submit(student,'checkout-form',{booking:'now',payment:'counter',notes:'UI testing only'});check(student.markup().includes('Order receipt')&&student.markup().includes('C-001'),'checkout UI renders shared token and receipt');
 await poll(staff);await click(staff,{admin:'pending'});check(staff.markup().includes('C-001')&&staff.markup().includes('UI001'),'admin sees student order without shared localStorage');
 await click(staff,{order:1,next:'preparing'});await poll(student);await click(student,{route:'queue'});check(student.markup().includes('Preparing'),'student queue renders staff preparing status');
 await click(staff,{order:1,next:'ready'});await poll(student);check(student.markup().includes('Confirm pickup'),'ready status and pickup control rendered');
 await click(student,{collect:1});await click(student,{action:'confirm-order-action'});check(student.markup().includes('Food reviews'),'student pickup navigates to review page');
 await poll(staff);check(!staff.run('pendingOrders().some(o=>o.number===1)')&&staff.run("db.orders.find(o=>o.number===1).status==='collected'"),'student collection disappears from admin pending list');
 await click(staff,{admin:'menu'});await click(staff,{edit:'tea'});await submit(staff,'admin-food-form',{name:'Tea',category:'Beverages',price:'12',stock:'2',prep:'2',image:'tea.webp',description:'Fresh',offer:'Shared tea special',signature:'yes'});
 await poll(student);await click(student,{route:'menu'});check(student.run("findFood('tea').price===12&&findFood('tea').stock===2")&&student.markup().includes('Shared tea special'),'edited admin menu visible in student UI');
 await click(staff,{stock:'tea'});await poll(student);check(student.run("findFood('tea').stock===0")&&student.markup().includes('Sold out'),'sold-out updates existing student menu without reload');

 // Two students with DIFFERENT storage, sessions and identities place valid orders simultaneously.
 const friend=client();
 await submit(friend,'auth-form',{roll:'UI002',name:'Fictional Second Student',email:'ui002@example.test',password:'test-password',confirm:'test-password'});
 await submit(friend,'auth-form',{roll:'UI002',password:'test-password'});
 await click(student,{route:'menu'});await click(friend,{action:'go-menu'});
 await Promise.all([click(student,{qty:'idli',delta:1}),click(friend,{qty:'idli',delta:1})]);
 await Promise.all([click(student,{route:'cart'}),click(friend,{route:'cart'})]);
 await Promise.all([submit(student,'checkout-form',{booking:'now',payment:'counter',notes:''}),submit(friend,'checkout-form',{booking:'now',payment:'counter',notes:''})]);
 const n1=student.run('selectedOrder'),n2=friend.run('selectedOrder');
 check(n1!==n2&&Math.min(n1,n2)===2&&Math.max(n1,n2)===3,'simultaneous successful orders from distinct logins receive C-002 and C-003');
 await Promise.all([click(student,{route:'queue'}),click(friend,{route:'queue'})]);await Promise.all([poll(student),poll(friend),poll(staff)]);
 const activeIds=c=>c.run("JSON.stringify(allTokens().filter(active).map(o=>o.token))");
 check(activeIds(student)===activeIds(friend)&&activeIds(friend)===activeIds(staff),'student A, student B and admin have identical active queue order');
 check(student.markup().includes('data-global-token="C-002"')&&student.markup().includes('data-global-token="C-003"')&&friend.markup().includes('data-global-token="C-002"')&&friend.markup().includes('data-global-token="C-003"'),'both independently rendered queue boards display both tokens');
 check(student.run('allTokens().find(o=>o.number===selectedOrder).isMine')&&friend.run('allTokens().find(o=>o.number===selectedOrder).isMine')&&student.run('allTokens().filter(o=>o.isMine&&active(o)).length')===1,'each student sees only their own active token highlighted');
 await click(staff,{admin:'pending'});await click(staff,{order:n1,next:'preparing'});await click(staff,{order:n2,next:'preparing'});await Promise.all([poll(student),poll(friend)]);
 check(student.run("allTokens().filter(o=>o.status==='preparing').length")===2&&friend.markup().includes('data-global-token="C-002"')&&friend.markup().includes('data-global-token="C-003"'),'multiple simultaneously preparing tokens stay visible to everyone');
 // Pre-booking consumes the next global token and appears to the other student immediately.
 await click(friend,{route:'menu'});await click(friend,{qty:'idli',delta:1});await click(friend,{route:'cart'});
 const future=friend.run('slots().find(s=>s.left>0).time');await submit(friend,'checkout-form',{booking:'later',slot:String(future),payment:'counter',notes:''});
 check(friend.run('selectedOrder')===4,'prebooking continues the same global sequence with C-004');
 await click(friend,{route:'queue'});await Promise.all([poll(student),poll(friend),poll(staff)]);
 check(student.markup().includes('data-global-token="C-004"')&&student.markup().includes('Reserved pickup')&&friend.markup().includes('data-global-token="C-004"'),'other student sees reserved token before its collection window');
 check(student.run("globalSequence().nextToken==='C-005'")&&friend.run("globalSequence().nextToken==='C-005'")&&staff.run("globalSequence().nextToken==='C-005'"),'all roles show exactly the same next token');
 await click(friend,{cancel:4});await click(friend,{action:'confirm-order-action'});await Promise.all([poll(student),poll(friend),poll(staff)]);
 check(student.run("allTokens().find(o=>o.number===4).status==='cancelled'")&&student.run("globalSequence().nextToken==='C-005'"),'cancelled token remains in shared ledger and is never recycled');
 check(friend.run('stats.errors.length===0'),'second student has no UI handler errors');
 await click(staff,{action:'admin-logout'});check(!staff.run('adminMode')&&student.run('user.roll')==='UI001','admin logout leaves student session active');
 check(student.run('stats.errors.length===0')&&staff.run('stats.errors.length===0'),'no UI delegated handler errors');
 console.log('ALL TWO-CLIENT UI INTEGRATION TESTS PASSED');
}finally{Date.now=realNow;sqlite.close()}

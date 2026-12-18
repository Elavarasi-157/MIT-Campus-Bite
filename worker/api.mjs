// API runs only on the server. All shared mutations use compare-and-swap against D1.
// The catalogue and pricing functions above are copied from the existing student app at build time.
const TIMEZONE='Asia/Kolkata', PREP_UNIT_MS=60000, REMINDER_LEAD_MS=300000;
const token=n=>'C-'+String(n).padStart(3,'0'),bill=n=>'CB-'+String(n).padStart(6,'0');
const seed=()=>({users:[],menu:initialMenu.map(x=>({...x})),orders:[],next:1,carts:{},cartBundles:{},chats:{},menuVersion:2,queueVersion:4,canteenOpen:true,hours:{open:'08:00',close:'17:00',interval:15,capacity:10},signatureId:'pongal',updated:Date.now()});
const istDate=t=>new Intl.DateTimeFormat('en-CA',{timeZone:TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t??Date.now()));
const istMinutes=t=>{const [h,m]=new Intl.DateTimeFormat('en-GB',{timeZone:TIMEZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t??Date.now())).split(':').map(Number);return h*60+m};
const minsOf=s=>{const [h,m]=String(s).split(':').map(Number);return h*60+m};
const isOpen=(d,now)=>d.canteenOpen&&istMinutes(now)>=minsOf(d.hours.open)&&istMinutes(now)<minsOf(d.hours.close);
const paid=o=>String(o.paymentStatus).startsWith('Paid');
const active=o=>['waiting','scheduled','preparing','ready'].includes(o.status);
const canCollect=(d,o,now)=>isOpen(d,now)&&(!o.pickup||now>=o.pickup);
const slotAvailable=(d,t,now)=>{if(!d.canteenOpen||!Number.isSafeInteger(t)||t<now+5*60000)return false;const midnight=Date.parse(istDate(now)+'T00:00:00+05:30'),day=Math.floor((t-midnight)/86400000),n=(t-midnight-day*86400000)/60000,open=minsOf(d.hours.open),close=minsOf(d.hours.close);return (day===0||day===1)&&n>=open&&n+d.hours.interval<=close&&(n-open)%d.hours.interval===0&&d.orders.filter(o=>o.pickup===t&&o.status!=='cancelled').length<d.hours.capacity};
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
function requireThat(ok,msg,status=400){if(!ok)throw new HttpError(status,msg)}
const str=(v,max=200)=>typeof v==='string'?v.trim().slice(0,max):'';
const validRoll=r=>/^[A-Z0-9][A-Z0-9_-]{2,34}$/.test(r)&&!['CONSTRUCTOR','PROTOTYPE','__PROTO__'].includes(r);
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const publicUser=u=>u?{name:u.name,roll:u.roll,email:u.email}:null;
// The database is the only authority for token issuance. All successful reservations
// are persisted together with the counter in the same versioned atomic write.
function sequence(d){
 let last=0;const issued=new Set();
 for(const o of d.orders){
  const n=Number(o.number);
  requireThat(Number.isSafeInteger(n)&&n>0&&!issued.has(n),'The canteen token ledger needs staff attention.',503);
  requireThat(o.token===token(n),'The canteen token ledger needs staff attention.',503);
  issued.add(n);last=Math.max(last,n);
 }
 // Orders are never deleted; cancelled tokens are retained. The next serial is
 // derived from the persisted ledger, not any browser or stale cached counter.
 const next=last+1;
 requireThat(Number.isSafeInteger(next)&&next<Number.MAX_SAFE_INTEGER,'The canteen token sequence is unavailable.',503);
 return {last,next};
}
function queueMetadata(d){const {last,next}=sequence(d);return {lastIssued:last?token(last):null,nextToken:token(next),issuedCount:d.orders.length,activeCount:d.orders.filter(active).length,waitingCount:d.orders.filter(o=>o.status==='waiting').length,scheduledCount:d.orders.filter(o=>o.status==='scheduled').length,preparingCount:d.orders.filter(o=>o.status==='preparing').length,readyCount:d.orders.filter(o=>o.status==='ready').length}}
function sharedQueue(d,identity){
 return d.orders.map(o=>({number:o.number,token:o.token,status:o.status,created:o.created,queuedAt:o.queuedAt,pickup:o.pickup,started:o.started,readyAt:o.readyAt,completed:o.completed,collectionConfirmedAt:o.collectionConfirmedAt,prep:o.prep,isMine:identity.role==='student'&&o.roll===identity.roll})).sort((a,b)=>a.number-b.number);
}

async function hashPassword(password,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256);return Array.from(new Uint8Array(bits)).map(b=>b.toString(16).padStart(2,'0')).join('')}
async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(b=>b.toString(16).padStart(2,'0')).join('')}
function randomToken(){const bytes=crypto.getRandomValues(new Uint8Array(32));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
async function readState(env){let row=await env.DB.prepare('SELECT version,payload FROM campus_state WHERE id=1').first();if(!row){await env.DB.prepare('INSERT OR IGNORE INTO campus_state (id,version,payload) VALUES (1,0,?)').bind(JSON.stringify(seed())).run();row=await env.DB.prepare('SELECT version,payload FROM campus_state WHERE id=1').first()}return {version:row.version,data:JSON.parse(row.payload)}}
async function mutate(env,fn){
 for(let i=0;i<12;i++){const {version,data}=await readState(env);const result=await fn(data);data.updated=Date.now();const resultWrite=await env.DB.prepare('UPDATE campus_state SET payload=?, version=version+1 WHERE id=1 AND version=?').bind(JSON.stringify(data),version).run();if(resultWrite.meta.changes===1)return {version:version+1,data,result}}
 throw new HttpError(409,'The canteen was updated at the same time. Please try again.');
}
async function getIdentity(req,env){
 const auth=req.headers.get('Authorization')||'',match=/^Bearer ([0-9a-f]{64})$/.exec(auth);if(!match)throw new HttpError(401,'Please log in to continue.');
 const hash=await digest(match[1]),row=await env.DB.prepare('SELECT role,roll,expires_at FROM campus_sessions WHERE token_hash=?').bind(hash).first();
 requireThat(row&&row.expires_at>Date.now(),'Your session expired. Please log in again.',401);return {...row,hash};
}
async function sessionFor(env,role,roll=null){const sessionToken=randomToken();await env.DB.prepare('INSERT INTO campus_sessions (token_hash,role,roll,expires_at) VALUES (?,?,?,?)').bind(await digest(sessionToken),role,roll,Date.now()+12*3600000).run();return sessionToken}
function snapshot(data,identity,version){
 const self=identity.role==='student'?data.users.find(u=>u.roll===identity.roll):null;
 if(identity.role==='student')requireThat(self,'Account no longer available.',401);
 // Queue visibility and anonymized baskets support live ETAs and Apriori; other pupils' PII stays private.
 const orders=identity.role==='admin'?data.orders.map(({requestId,...o})=>o):data.orders.filter(o=>active(o)||o.status==='collected'||o.roll===self.roll).map(o=>{
  if(o.roll===self.roll){const {requestId,...own}=o;return own}
  const source={number:o.number,token:o.token,status:o.status,created:o.created,queuedAt:o.queuedAt,pickup:o.pickup,started:o.started,readyAt:o.readyAt,completed:o.completed,collectionConfirmedAt:o.collectionConfirmedAt,prep:o.prep,roll:'__anonymous__',student:'Student',items:o.status==='collected'?o.items.map(i=>({id:i.id,qty:i.qty})):[],itemReviews:o.itemReviews||{}};
  return source;
 });
 const chats=data.chats||{};
 const visibleChats=identity.role==='admin'?chats:Object.fromEntries(Object.entries(chats).filter(([number,c])=>c.roll===identity.roll));
 return {version,role:identity.role,user:publicUser(self),state:{menu:data.menu,orders,queue:sharedQueue(data,identity),queueMeta:queueMetadata(data),next:sequence(data).next,canteenOpen:data.canteenOpen,hours:data.hours,signatureId:data.signatureId,dailySpecials:data.dailySpecials||{},chats:visibleChats,updated:data.updated,users:self?[publicUser(self)]:[],carts:self?{[self.roll]:data.carts[self.roll]||{}}:{},cartBundles:self?{[self.roll]:data.cartBundles[self.roll]||[]}:{},menuVersion:2,queueVersion:4}};
}
function orderFor(d,n,identity){const o=d.orders.find(o=>o.number===Number(n));requireThat(o&&(identity.role==='admin'||o.roll===identity.roll),'Order not found.',404);return o}
function restoreStock(d,o){for(const i of o.items){const m=findFood(i.id,d);if(m)m.stock=Number(m.stock)+Number(i.qty)}}
function cartFor(d,roll){d.carts[roll]??={};d.cartBundles[roll]??=[];return d.carts[roll]}
function studentAction(d,identity,b,now){
 const roll=identity.roll,user=d.users.find(u=>u.roll===roll);requireThat(user,'Student account not found.',401);
 const c=cartFor(d,roll),food=()=>findFood(str(b.id,80),d);
 switch(b.action){
  case 'quantity':{let m=food();requireThat(m,'Item no longer available.');requireThat(b.delta===1||b.delta===-1,'Invalid quantity.');let n=(c[m.id]||0)+b.delta;requireThat(n<=m.stock&&n<=99||b.delta===-1,'Only '+m.stock+' available.');if(n>0)c[m.id]=n;else delete c[m.id];reconcileBundles(d,roll);return {}}
  case 'remove':{let m=food();if(m)delete c[m.id];reconcileBundles(d,roll);return {}}
  case 'combo':{const offer=comboCatalog(d).find(x=>x.key===b.key);requireThat(offer,'Combo offer is no longer available.');requireThat(offer.items.every(m=>(c[m.id]||0)+1<=Math.min(m.stock,99)),'Not enough stock for this complete combo.');for(const m of offer.items)c[m.id]=(c[m.id]||0)+1;const list=d.cartBundles[roll],found=list.find(x=>pairKey(x.ids)===offer.key);if(found)found.count++;else list.push({ids:offer.ids,count:1});reconcileBundles(d,roll);return {message:'Combo added · save ₹'+offer.discount}}
  case 'reorder':{const o=orderFor(d,b.number,identity);let added=0;for(const i of o.items){const m=findFood(i.id,d);if(m){const n=Math.max(0,Math.min(i.qty,m.stock-(c[i.id]||0),99-(c[i.id]||0)));if(n){c[i.id]=(c[i.id]||0)+n;added+=n}}}return {added}}
  case 'chat-book':{
   requireThat(d.canteenOpen,'The canteen is closed. Please check again when it opens.');
   requireThat(isOpen(d,now),'On-spot booking is only available during collection hours.');
   const requestId=str(b.requestId,100);requireThat(/^[a-zA-Z0-9-]{16,100}$/.test(requestId),'Booking request ID is missing.');
   const existing=d.orders.find(o=>o.roll===roll&&o.requestId===requestId);if(existing)return {number:existing.number,token:existing.token};
   requireThat(Array.isArray(b.items)&&b.items.length,'Choose at least one food item.');
   const quantities={};for(const entry of b.items){const id=str(entry?.id,80),qty=Number(entry?.qty);requireThat(id&&int(qty,1,99),'Choose valid quantities.');quantities[id]=(quantities[id]||0)+qty;requireThat(quantities[id]<=99,'Quantity is too large.')}
   const items=[];for(const [id,qty] of Object.entries(quantities)){const m=findFood(id,d);requireThat(m,'A selected item is no longer available.');requireThat(qty<=m.stock,'Only '+m.stock+' '+m.name+' available.');items.push({id:m.id,name:m.name,price:m.price,qty,prep:m.prep,image:m.image})}
   const expected=roundMoney(items.reduce((sum,i)=>sum+i.price*i.qty,0));
   requireThat(Number(b.expectedTotal)===expected,'Prices changed. Review your updated order and confirm again.',409);
   const n=sequence(d).next;d.next=n+1;const o={number:n,token:token(n),bill:bill(n),roll,student:user.name,items,total:expected,subtotal:expected,discount:0,offerDetails:{bundles:[],specials:[]},created:now,pickup:null,notes:'EGUI conversation order',paymentMethod:'Pay at canteen',paymentStatus:'Unpaid',paidAt:null,status:'waiting',queuedAt:now,reminderEnabled:true,stockReserved:true,prep:Math.max(...items.map(i=>i.prep))+Math.floor(items.reduce((a,i)=>a+i.qty,0)/4),requestId};
   for(const i of items)findFood(i.id,d).stock-=i.qty;d.orders.push(o);d.carts[roll]={};d.cartBundles[roll]=[];return {number:n,token:o.token}
  }
  case 'book':{
   const requestId=str(b.requestId,100);requireThat(/^[a-zA-Z0-9-]{16,100}$/.test(requestId),'Booking request ID is missing.');
   const existing=d.orders.find(o=>o.roll===roll&&o.requestId===requestId);if(existing)return {number:existing.number,token:existing.token};
   requireThat(d.canteenOpen,'The canteen is closed. Please check again when it opens.');
   requireThat(['now','later'].includes(b.booking)&&['counter','upi'].includes(b.payment),'Choose a valid booking and payment method.');
   const items=d.menu.filter(m=>c[m.id]>0).map(m=>({id:m.id,name:m.name,price:m.price,qty:c[m.id],prep:m.prep,image:m.image}));
   requireThat(items.length,'Your cart is empty.');for(const i of items)requireThat(int(i.qty,1,99)&&i.qty<=findFood(i.id,d).stock,i.name+' has insufficient stock. Update your cart.');
   const pickup=b.booking==='later'?Number(b.slot):null;
   if(b.booking==='now')requireThat(isOpen(d,now),'On-spot booking is only available during collection hours.');
   else requireThat(slotAvailable(d,pickup,now),'Choose a future pickup slot with available capacity within canteen timings.');
   const pricing=cartPricing(d,roll);requireThat(Number(b.expectedTotal)===pricing.total,'Prices or offers changed. Review your updated cart and confirm again.',409);
   const n=sequence(d).next;d.next=n+1;const o={number:n,token:token(n),bill:bill(n),roll,student:user.name,items,total:pricing.total,subtotal:pricing.subtotal,discount:pricing.discount,offerDetails:{bundles:pricing.bundles,specials:pricing.specials},created:now,pickup,notes:str(b.notes,200),paymentMethod:b.payment==='upi'?'UPI (simulated)':'Pay at counter',paymentStatus:b.payment==='upi'?'Paid (demo)':'Unpaid',paidAt:b.payment==='upi'?now:null,status:pickup?'scheduled':'waiting',queuedAt:pickup?null:now,reminderEnabled:true,stockReserved:true,prep:Math.max(...items.map(i=>i.prep))+Math.floor(items.reduce((a,i)=>a+i.qty,0)/4),requestId};
   for(const i of items)findFood(i.id,d).stock-=i.qty;d.orders.push(o);d.carts[roll]={};d.cartBundles[roll]=[];return {number:n,token:o.token}
  }
  case 'cancel':{const o=orderFor(d,b.number,identity);requireThat(['waiting','scheduled'].includes(o.status)&&!paid(o),'This order can no longer be cancelled.');o.status='cancelled';restoreStock(d,o);return {}}
  case 'collect':{const o=orderFor(d,b.number,identity);requireThat(o.status==='ready'&&canCollect(d,o,now),'Pickup is not available yet. Check collection hours and slot.');o.status='collected';o.completed=now;o.collectionConfirmedAt=now;o.collectionSource='student';return {}}
  case 'reminder':{const o=orderFor(d,b.number,identity);requireThat(active(o),'This order is no longer active.');o.reminderEnabled=!!b.enabled;if(o.reminderEnabled)delete o.reminderSent;return {}}
  case 'chat-send':{
   const number=Number(b.number),o=orderFor(d,number,identity);d.chats??={};const chat=d.chats[number]??={roll:o.roll,token:o.token,messages:[],expectedPickup:null};const text=str(b.text,1000);requireThat(text,'Message cannot be empty.');
   chat.messages.push({id:crypto.randomUUID(),from:'student',text,created:now,read:false});chat.respondedAt=now;const expectation=str(b.expectedPickup,100);if(expectation)chat.expectedPickup=expectation;d.chats[number]=chat;return {};
  }
  case 'review':{const o=orderFor(d,b.number,identity),id=str(b.id,80);requireThat(o.status==='collected'&&o.collectionConfirmedAt&&o.items.some(i=>i.id===id)&&int(b.rating,1,5),'Collect this food before reviewing it.');o.itemReviews??={};o.itemReviews[id]={rating:b.rating,comment:str(b.comment,300),created:now};return {}}
  default:throw new HttpError(400,'Unknown student action.');
 }
}
function adminAction(d,identity,b,now){
 switch(b.action){
  case 'service':d.canteenOpen=!!b.open;return {};
  case 'hours':{const open=str(b.open,5),close=str(b.close,5),interval=Number(b.interval),capacity=Number(b.capacity);requireThat(/^([01]\d|2[0-3]):[0-5]\d$/.test(open)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(close)&&minsOf(close)-minsOf(open)>=interval&&[15,30,60].includes(interval)&&int(capacity,1,100),'Enter valid collection hours and slot capacity.');d.hours={open,close,interval,capacity};return {}}
  case 'menu-save':{let m=b.id==='new'?null:findFood(str(b.id,80),d);requireThat(m||b.id==='new','Food item not found.');const name=str(b.name,70),price=Number(b.price),stock=Number(b.stock),prep=Number(b.prep),category=str(b.category,80),image=str(b.image,100);
   const nutritionFields=['calories','protein','carbohydrates','fat'];const nutrition={};
    for(const field of nutritionFields){const raw=b[field];if(raw===undefined||raw===null||String(raw).trim()===''){nutrition[field]=field==='calories'?150+(Array.from(name).reduce((hash,ch)=>(hash*31+ch.charCodeAt(0))>>>0,0)%351):null;continue}const value=Number(raw);requireThat(Number.isFinite(value)&&value>=0&&(field==='calories'?value<=5000:value<=500),'Enter valid nutritional values.');nutrition[field]=roundMoney(value)}
   const servingSize=str(b.servingSize,60);
   requireThat(name&&Number.isFinite(price)&&price>=1&&price<=9999&&int(stock,0,9999)&&int(prep,1,120)&&[...categories.slice(1),...promoCategories].includes(category)&&initialMenu.some(x=>x.image===image),'Enter valid food item details.');
   // Don't silently overwrite changed stock while an edit modal is open.
   if(m&&Number.isInteger(b.originalStock)&&m.stock!==b.originalStock&&m.stock!==stock)throw new HttpError(409,'Stock changed while you were editing. Close and reopen the item before saving.');
   if(!m){requireThat(d.menu.length<150,'Menu limit reached.');m={id:'item-'+crypto.randomUUID()};d.menu.push(m)}
   Object.assign(m,{name,price:roundMoney(price),stock,prep,category,image,description:str(b.description,200),offer:str(b.offer,60),...nutrition,servingSize:servingSize||null});
   if(b.signature)d.signatureId=m.id;else if(d.signatureId===m.id)d.signatureId=null;
   return {}}
   case 'menu-remove':{const id=str(b.id,80),m=findFood(id,d);requireThat(m,'Menu item not found.');
    d.menu=d.menu.filter(x=>x.id!==id);
    for(const roll of Object.keys(d.carts||{})){if(d.carts[roll])delete d.carts[roll][id]}
    for(const roll of Object.keys(d.cartBundles||{})){d.cartBundles[roll]=(d.cartBundles[roll]||[]).filter(b=>!Array.isArray(b.ids)||!b.ids.includes(id))}
    if(d.signatureId===id)d.signatureId=null;
    return {}}
  case 'stock':{const m=findFood(str(b.id,80),d);requireThat(m,'Item not found.');if(m.stock){m.lastStock=m.stock;m.stock=0}else m.stock=m.lastStock||20;return {}}
  case 'chat-send':{
   const number=Number(b.number),o=d.orders.find(x=>x.number===number);requireThat(o,'Order not found.',404);d.chats??={};const chat=d.chats[number]??={roll:o.roll,token:o.token,messages:[],expectedPickup:null};const text=str(b.text,1000);requireThat(text,'Message cannot be empty.');
   chat.messages.push({id:crypto.randomUUID(),from:'admin',text,created:now,read:false});d.chats[number]=chat;return {};
  }
  case 'signature':{const m=findFood(str(b.id,80),d);requireThat(m,'Item not found.');d.signatureId=d.signatureId===m.id?null:m.id;return {}}
  case 'payment':{const o=orderFor(d,b.number,identity);requireThat(!paid(o)&&o.status!=='cancelled','Payment is already recorded or order cancelled.');o.paymentStatus='Paid at counter (demo)';o.paidAt=now;return {}}
  case 'status':{const o=orderFor(d,b.number,identity),target=b.status;
   if(o.status===target)return {};
   if(target==='preparing'&&['waiting','scheduled'].includes(o.status)){requireThat(isOpen(d,now),'Enable service during collection hours before preparing.');requireThat(!o.pickup||now>=o.pickup-Math.max(60000,o.prep*60000),'This pre-booking is not due yet.');o.status=target;o.started=now}
   else if(target==='ready'&&o.status==='preparing'){o.status=target;o.readyAt=now}
   else if(target==='collected'&&o.status==='ready'){requireThat(canCollect(d,o,now),'Pickup is outside the collection window.');o.status=target;o.completed=now;o.collectionConfirmedAt=now;o.collectionSource='admin'}
   else if(target==='cancelled'&&['waiting','scheduled'].includes(o.status)&&!paid(o)){o.status=target;restoreStock(d,o)}
   else throw new HttpError(409,'This order has already advanced or cannot move to that status.');
   return {}}
  default:throw new HttpError(400,'Unknown admin action.');
 }
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function body(req){requireThat((req.headers.get('content-type')||'').includes('application/json'),'JSON request required.',415);const raw=await req.text();requireThat(raw.length<=30000,'Request is too large.',413);try{const b=JSON.parse(raw);requireThat(b&&typeof b==='object'&&!Array.isArray(b),'Invalid request.');return b}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'Invalid JSON request.')}}
async function handleApi(req,env,path){
 requireThat(env.DB,'Shared database is temporarily unavailable.',503);
 if(path==='/api/health'&&req.method==='GET'){const {data,version}=await readState(env);return json({ok:true,sharedDatabase:true,queueVersion:'shared-v8',version,queue:queueMetadata(data)})}
 if(path==='/api/register'&&req.method==='POST'){
  const b=await body(req),roll=str(b.roll,35).toUpperCase(),name=str(b.name,80),email=str(b.email,120).toLowerCase(),password=String(b.password??'');
  requireThat(validRoll(roll)&&name&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&password.length>=6&&password.length<=128,'Enter valid student details and a password of at least 6 characters.');requireThat(password===b.confirm,'Passwords do not match.');
  const salt=crypto.randomUUID(),hash=await hashPassword(password,salt);
  await mutate(env,d=>{requireThat(!d.users.some(u=>u.roll===roll||u.email===email),'This roll number or email is already registered. Please log in.',409);d.users.push({roll,name,email,salt,hash});return {}});
  return json({ok:true},201)
 }
 if(path==='/api/login'&&req.method==='POST'){
  const b=await body(req),roll=str(b.roll,35).toUpperCase(),password=String(b.password??'');requireThat(password.length<=128,'Invalid credentials.',401);
  const {data}=await readState(env),u=data.users.find(x=>x.roll===roll);requireThat(u&&await hashPassword(password,u.salt)===u.hash,'Incorrect roll number or password.',401);
  const sessionToken=await sessionFor(env,'student',roll),latest=await readState(env);return json({...snapshot(latest.data,{role:'student',roll},latest.version),sessionToken})
 }
 if(path==='/api/admin/login'&&req.method==='POST'){
  const b=await body(req);requireThat(b.username==='admin'&&b.password===(env.CAMPUS_ADMIN_PASSWORD||'admin'),'Incorrect admin username or password.',401);
  const sessionToken=await sessionFor(env,'admin'),latest=await readState(env);return json({...snapshot(latest.data,{role:'admin'},latest.version),sessionToken})
 }
 const identity=await getIdentity(req,env);
 if(path==='/api/logout'&&req.method==='POST'){await env.DB.prepare('DELETE FROM campus_sessions WHERE token_hash=?').bind(identity.hash).run();return json({ok:true})}
 if(path==='/api/state'&&req.method==='GET'){const {data,version}=await readState(env);return json(snapshot(data,identity,version))}
 if(path==='/api/action'&&req.method==='POST'){
  const b=await body(req);const next=await mutate(env,d=>identity.role==='admin'?adminAction(d,identity,b,Date.now()):studentAction(d,identity,b,Date.now()));
  return json({...snapshot(next.data,identity,next.version),result:next.result})
 }
 throw new HttpError(404,'Not found.');
}
export default {async fetch(req,env){
 if(req.method==='POST'&&new URL(req.url).pathname==='/.internal/chat-maintenance'){
  try{
   const secret=req.headers.get('x-maintenance-secret')||'',requireSecret=env.CHAT_MAINTENANCE_SECRET;
   if(requireSecret&&secret!==requireSecret)return json({error:'Maintenance authentication failed.'},401);
   await mutate(env,d=>{
    d.chats??={};
    for(const o of d.orders.filter(o=>o.status==='ready'&&o.readyAt)){
     const chat=d.chats[o.number]??={roll:o.roll,token:o.token,messages:[],expectedPickup:null};
     d.chats[o.number]=chat;
     if(chat.respondedAt||o.status==='collected')continue;
     const age=Date.now()-o.readyAt;
     const hasFirst=chat.messages.some(m=>m.from==='admin'&&m.kind==='ready-reminder-1');
     const hasSecond=chat.messages.some(m=>m.from==='admin'&&m.kind==='ready-reminder-2');
     if(age>=5*60000&&!hasFirst)chat.messages.push({id:crypto.randomUUID(),from:'admin',kind:'ready-reminder-1',text:'Hey! 😊 Your food is ready and waiting for you. When can we expect you to pick it up?',created:Date.now(),read:false});
     if(age>=15*60000&&!hasSecond&&hasFirst)chat.messages.push({id:crypto.randomUUID(),from:'admin',kind:'ready-reminder-2',text:'Friendly reminder: your ready order is still waiting at the counter. Please let us know when you’ll arrive.',created:Date.now(),read:false});
    }
    return {};
   });
   return json({ok:true});
  }catch(err){return json({error:err instanceof HttpError?err.message:'Chat maintenance failed.'},err instanceof HttpError?err.status:503)}
 }
 try{
  const path=new URL(req.url).pathname;
  if(path.startsWith('/api/'))return await handleApi(req,env,path);
  if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405});
  const asset=ASSETS[path==='/'?'/index.html':path];if(!asset)return new Response('Not found',{status:404});
  const bytes=Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0));
  return new Response(req.method==='HEAD'?null:bytes,{headers:{'Content-Type':asset.type,'Cache-Control':path.startsWith('/assets/')?'public, max-age=86400':'no-store, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
 }catch(err){if(!(err instanceof HttpError))console.error('Campus API error',err?.stack||err);return json({error:err instanceof HttpError?err.message:'The shared canteen service is temporarily unavailable. Try again.'},err instanceof HttpError?err.status:503)}
}};

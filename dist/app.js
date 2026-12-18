'use strict';
function initSubtleSnowfall(){
 if(typeof window==='undefined'||typeof document==='undefined'||typeof window.matchMedia!=='function')return;
 if(typeof window.requestAnimationFrame!== 'function')return;
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const body=document.body;
 if(!body?.appendChild||typeof document.createElement!== 'function')return;
 let canvas=document.getElementById('campus-snowfall');
 if(!canvas){canvas=document.createElement('canvas');canvas.id='campus-snowfall';canvas.setAttribute('aria-hidden','true')}
 const context=typeof canvas.getContext==='function'?canvas.getContext('2d'):null;
 if(!context)return;
 if(!canvas.parentNode)body.appendChild(canvas);
 let particles=[],width=0,height=0,dpr=1,frame=0,resizeTimer=0;
 const count=()=>window.innerWidth<700?34:58;
 function resize(){
  dpr=Math.min(window.devicePixelRatio||1,1.5);width=window.innerWidth;height=window.innerHeight;
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);canvas.style.width=width+'px';canvas.style.height=height+'px';context.setTransform(dpr,0,0,dpr,0,0);
  particles=Array.from({length:count()},(_,i)=>({x:Math.random()*width,y:(i/count()*height)+Math.random()*40,r:.75+Math.random()*1.15,v:.09+Math.random()*.16,a:.14+Math.random()*.2,sway:Math.random()*Math.PI*2}));
 }
 function draw(){
  context.clearRect(0,0,width,height);
  for(const p of particles){p.y+=p.v;p.sway+=.004;p.x+=Math.sin(p.sway)*.065;
   if(p.y>height+4){p.y=-4;p.x=Math.random()*width}
   if(p.x<-4)p.x=width+4;if(p.x>width+4)p.x=-4;
   context.beginPath();context.arc(p.x,p.y,p.r,0,Math.PI*2);context.fillStyle='rgba(255,255,255,'+p.a+')';context.fill()}
  frame=requestAnimationFrame(draw);
 }
 resize();draw();
 if(typeof window.addEventListener==='function')window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(resize,150)},{passive:true});
 if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{if(document.hidden){if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(frame);frame=0}else if(!frame)draw()},{passive:true});
}
initSubtleSnowfall();
const app=document.getElementById('app'), DB='campusbite:v1', SESSION='campusbite:session', TIMEZONE='Asia/Kolkata';
let storageLimited=false;
function safeStorage(kind){
 const memory=new Map();let backing=null;
 try{backing=globalThis[kind];const probe='campusbite:storage-check';backing.setItem(probe,'1');backing.removeItem(probe)}catch{backing=null;storageLimited=true}
 return {getItem(k){try{if(backing){const value=backing.getItem(k);if(value!==null)memory.set(k,value);else memory.delete(k);return value}}catch{backing=null;storageLimited=true}return memory.get(k)??null},setItem(k,v){memory.set(k,String(v));try{backing?.setItem(k,String(v))}catch{backing=null;storageLimited=true}},removeItem(k){memory.delete(k);try{backing?.removeItem(k)}catch{backing=null;storageLimited=true}}};
}
const local=safeStorage('localStorage'), session=safeStorage('sessionStorage');
const REMOTE=typeof fetch==='function';
// Shared backend bridge. Authentication is per tab so student and admin can be open side-by-side.
const REMOTE_TOKEN='campusbite:shared-session:v1';
let remoteToken=session.getItem(REMOTE_TOKEN)||'',remoteVersion=-1,remoteBusy=false,remotePolling=false,remotePending=false,remoteOffline=false,remoteSnapshot=null,remoteIdentity=null,remoteEditStock=null,remoteCheckoutId=null,remoteLastSync=0;
const reminderSeen=new Set();
async function remoteApi(path,body,tokenValue=remoteToken){
 const opts={method:body===undefined?'GET':'POST',cache:'no-store',headers:{...(tokenValue?{Authorization:'Bearer '+tokenValue}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})}};
 if(body!==undefined)opts.body=JSON.stringify(body);
 const response=await fetch(path,opts);let data;try{data=await response.json()}catch{throw Error('Shared canteen service is unavailable. Please try again.')}
 if(!response.ok){let error=Error(data.error||'The request could not be completed.');error.status=response.status;throw error}
 return data;
}
function remoteApply(data,force=false){
 if(!data?.state||(!force&&data.version<remoteVersion))return false;
 const changed=force||data.version!==remoteVersion;remoteVersion=data.version;remoteSnapshot=data.state;remoteIdentity={role:data.role,user:data.user};db=remoteSnapshot;user=data.user;adminMode=data.role==='admin';remoteOffline=false;remoteLastSync=Date.now();return changed;
}
function remoteClear(){remoteToken='';session.removeItem(REMOTE_TOKEN);session.removeItem(SESSION);session.removeItem('campusbite:admin');remoteSnapshot=null;remoteIdentity=null;remoteVersion=-1;remoteCheckoutId=null;remoteLastSync=0;remoteOffline=false;adminMode=false;user=null;adminEditing=null;pendingAction=null;reviewOrder=null;reviewItem=null;productModal=null;profileOpen=false;page='home';authMode='login';search='';homeSearch='';reminderSeen.clear();adminAlertKeys.clear();db=makeSeed()}
function remoteRenderIfSafe(){
 if(!remotePending||remoteBusy||pointerBusy||adminEditing!==null||reviewOrder||productModal||pendingAction)return;
 if(document.activeElement?.matches?.('input,textarea,select'))return;
 remotePending=false;const y=window.scrollY||0;render();try{window.scrollTo(0,y)}catch{}
}
async function remotePoll(initial=false){
 if(!remoteToken||remotePolling||remoteBusy)return;
 remotePolling=true;const sentToken=remoteToken;
 try{const data=await remoteApi('/api/state',undefined,sentToken);if(sentToken!==remoteToken||remoteBusy)return;
  const changed=remoteApply(data,initial);if(initial){if(adminMode){adminPage='overview';render()}else{const before=page;restoreRoute();if(page===before)render()}}else if(changed){remotePending=true;remoteRenderIfSafe()}
 }catch(e){if(sentToken!==remoteToken)return;if(e.status===401){remoteClear();render();toast(e.message)}else if(!remoteOffline){remoteOffline=true;remotePending=true;remoteRenderIfSafe();toast('Connection interrupted. Shared updates will resume when online.')}}
 finally{remotePolling=false}
}
async function remoteSignIn(e,isAdmin=false){
 e.preventDefault();if(remoteBusy)return;remoteBusy=true;let f=new FormData(e.target),submit=e.target.querySelector('button[type=submit]'),error=document.getElementById('auth-error');
 if(submit)submit.disabled=true;
 try{
  if(!isAdmin&&authMode==='register'){
   await remoteApi('/api/register',{roll:String(f.get('roll')||'').trim().toUpperCase(),name:f.get('name'),email:f.get('email'),password:f.get('password'),confirm:f.get('confirm')},'');
   authMode='login';render();const field=document.getElementById('roll');if(field)field.value=String(f.get('roll')||'').toUpperCase();toast('Registration successful. Please log in.');return;
  }
  const data=await remoteApi(isAdmin?'/api/admin/login':'/api/login',isAdmin?{username:f.get('username'),password:f.get('password')}:{roll:f.get('roll'),password:f.get('password')},'');
  remoteToken=data.sessionToken;session.setItem(REMOTE_TOKEN,remoteToken);remoteApply(data,true);remoteCheckoutId=null;reminderSeen.clear();adminAlertKeys.clear();
  if(isAdmin){adminPage='overview';adminSearch='';adminFilter='All';adminEditing=null;render();toast('Welcome, admin. Shared kitchen is connected.')}else{route('home',{replace:true});toast('Welcome, '+user.name.split(' ')[0]+'!')}
 }catch(err){if(error?.isConnected)error.textContent=err.message;else toast(err.message)}
 finally{remoteBusy=false;if(submit)submit.disabled=false}
}
async function remoteDo(action,fields={},next=null,message=''){
 if(remoteBusy){toast('Please wait for the current update.');return null}
 remoteBusy=true;const sentToken=remoteToken;
 try{
  const data=await remoteApi('/api/action',{action,...fields},sentToken);if(sentToken!==remoteToken)return null;
  remoteApply(data,true);remotePending=false;
  if(action!=='book'&&['quantity','remove','combo','reorder'].includes(action))remoteCheckoutId=null;
  if(next)next(data.result||{});
  else{let y=window.scrollY||0;render();try{window.scrollTo(0,y)}catch{}}
  const msg=typeof message==='function'?message(data.result||{}):message;if(msg||data.result?.message)toast(msg||data.result.message);
  return data.result||{};
 }catch(e){
  if(e.status===401){remoteClear();render()}
  else {try{const fresh=await remoteApi('/api/state',undefined,sentToken);if(sentToken===remoteToken){remoteApply(fresh);remotePending=true;if(!adminEditing&&!reviewOrder&&!productModal&&!pendingAction){let y=window.scrollY||0;render();remotePending=false;try{window.scrollTo(0,y)}catch{}}}}catch{}}
  if(eguiTyping){eguiTyping=false;eguiMessages=eguiMessages.filter(m=>m.text!=='Placing your Pay at Canteen order…');eguiRenderChat()}
  toast(e.message);return null;
 }finally{remoteBusy=false;}
}
async function remoteLogout(){
 if(remoteBusy)return;remoteBusy=true;const old=remoteToken;try{await remoteApi('/api/logout',{},old)}catch{}finally{remoteClear();remoteBusy=false;render();syncUrl(true);toast('Logged out')}
}
function remoteHandleClick(d){
 if(d.action==='sync-queue'){remotePoll();return true}
 if(d.action==='logout'||d.action==='admin-logout'){remoteLogout();return true}
 if(adminMode){
  if(d.edit){adminEditing=d.edit;remoteEditStock=findFood(d.edit)?.stock??null;render();return true}
  if(d.removeMenu){if(!confirm('Remove '+(findFood(d.removeMenu)?.name||'this item')+' from the menu? Students will no longer see or be able to add it.'))return true;remoteDo('menu-remove',{id:d.removeMenu},null,'Menu item removed for students.');return true}
  if(d.action==='admin-toggle'){const open=!db.canteenOpen;remoteDo('service',{open},null,open?'Service enabled for students.':'Service paused for students.');return true}
  if(d.stock){remoteDo('stock',{id:d.stock},null,'Availability updated for students.');return true}
  if(d.signature){remoteDo('signature',{id:d.signature},null,'Signature dish updated.');return true}
  if(d.pay){remoteDo('payment',{number:Number(d.pay)},null,'Counter payment recorded.');return true}
  if(d.order&&d.next){if(d.next==='cancelled'&&!confirm('Cancel this order and return its reserved stock?'))return true;
   const number=Number(d.order),target=d.next;remoteDo('status',{number,status:target},()=>{if(target==='ready'){adminAlertKeys.add('ready-'+number);if(adminSound)playAlarm()}render()},'Token updated · '+statusName[target]);return true}
  return false
 }
 if(!user)return false;
 if(d.qty){const m=findFood(d.qty);remoteDo('quantity',{id:d.qty,delta:Number(d.delta)},null,Number(d.delta)>0?(m?.name||'Item')+' added to cart':'');return true}
 if(d.remove){remoteDo('remove',{id:d.remove},null,'Item removed');return true}
 if(d.combo){remoteDo('combo',{key:d.combo});return true}
 if(d.reorder){remoteDo('reorder',{number:Number(d.reorder)},()=>route('cart'),r=>r.added?'Available items added at current prices.':'These items are unavailable.');return true}
 if(d.reminder){const o=getOrder(d.reminder);if(o){const enabled=o.reminderEnabled===false;if(enabled){reminderSeen.delete(o.number+'-ready');reminderSeen.delete(o.number+'-booking')}remoteDo('reminder',{number:o.number,enabled},null,enabled?'Pickup reminder enabled.':'Pickup reminder turned off.')}return true}
 if(d.action==='confirm-order-action'){const a=pendingAction;pendingAction=null;if(a)remoteDo(a.type==='pickup'?'collect':'cancel',{number:a.number},()=>{if(a.type==='pickup')route('reviews');else render()},a.type==='pickup'?'Pickup confirmed! You can now review your food.':'Order cancelled. Stock has been released.');return true}
 return false
}
function remoteSubmit(e){
 e.preventDefault();
 if(e.target.id==='auth-form')return remoteSignIn(e);
 if(e.target.id==='admin-login-form')return remoteSignIn(e,true);
 if(!user&&!adminMode)return;
 const f=new FormData(e.target);
 if(adminMode){
  if(e.target.id==='admin-hours-form')return remoteDo('hours',{open:f.get('open'),close:f.get('close'),interval:Number(f.get('interval')),capacity:Number(f.get('capacity'))},null,'Collection hours updated for all students.');
  if(e.target.id==='admin-food-form')return remoteDo('menu-save',{id:adminEditing,originalStock:remoteEditStock,name:f.get('name'),price:Number(f.get('price')),stock:Number(f.get('stock')),prep:Number(f.get('prep')),category:f.get('category'),image:f.get('image'),description:f.get('description'),offer:f.get('offer'),calories:f.get('calories'),protein:f.get('protein'),carbohydrates:f.get('carbohydrates'),fat:f.get('fat'),servingSize:f.get('servingSize'),signature:f.get('signature')==='yes'},()=>{adminEditing=null;render()},'Menu updated for students.');
  return;
 }
 if(e.target.id==='checkout-form'){
  if(remoteBusy)return;booking=f.get('booking');payment=f.get('payment');notes=String(f.get('notes')||'').trim();slot=String(f.get('slot')||'');
  remoteCheckoutId??=crypto.randomUUID();return remoteDo('book',{booking,payment,slot,notes,expectedTotal:cartTotal(),requestId:remoteCheckoutId},r=>{selectedOrder=r.number;remoteCheckoutId=null;booking='now';payment='counter';slot='';notes='';route('receipt')},r=>'Order booked! Your token is '+r.token)
 }
 if(e.target.id==='review-form'){if(!reviewRating)return toast('Choose a star rating.');return remoteDo('review',{number:reviewOrder,id:reviewItem,rating:reviewRating,comment:reviewText},()=>{reviewThanks={rating:reviewRating,item:findFood(reviewItem)?.name||'this item'};reviewOrder=null;reviewItem=null;render()},'')}
 if(e.target.id==='student-chat-form')return remoteDo('chat-send',{number:Number(e.target.dataset.number),text:f.get('text'),expectedPickup:f.get('expectedPickup')||''},()=>render(),'Message sent.');
 if(e.target.id==='admin-chat-form')return remoteDo('chat-send',{number:Number(e.target.dataset.number),text:f.get('text')},()=>render(),'Message sent.');
}
function remoteTick(){
 remoteRenderIfSafe();
 if(adminMode){adminTick();return}
 if(!user)return;
 for(const o of myOrders()){const n=noticeFor(o);if(!n)continue;const key=o.number+'-'+n.key;if(!reminderSeen.has(key)){reminderSeen.add(key);toast(n.message)}}
 updateLive();
}

const MENU_ROUTES=new Set(['home','menu','cart','queue','history','reviews','receipt']);
const catalogRows=[
['Breakfast',[
['idli','Idli',15,40,4],['dosa','Dosa',35,25,6],['kal-dosa','Kal Dosa',30,20,5],['vada','Vada',10,35,3],['pongal','Pongal',35,25,5],['poori','Poori',35,20,5],['chola-poori','Chola Poori',50,16,6]]],
['Lunch',[
['sambar-rice','Sambar Rice',40,25,5],['curd-rice','Curd Rice',35,20,4],['lemon-rice','Lemon Rice',35,22,4],['tomato-rice','Tomato Rice',35,18,4],['tamarind-rice','Tamarind Rice',35,18,4],['veg-biryani','Vegetable Biryani',65,20,7],['egg','Egg',10,30,2],['curd','Curd',10,25,2],['full-meals','Full Meals',80,18,7],['chapati','Chapati',15,30,4]]],
['Snacks',[
['veg-puff','Veg Puff',20,25,3],['egg-puff','Egg Puff',25,20,3],['chicken-puff','Chicken Puff',35,18,4],['veg-roll','Veg Roll',35,15,5],['samosa','Samosa',15,30,3],['honey-bun','Honey Bun',15,15,2],['jam-bun','Jam Bun',15,15,2],['cake','Cake',25,12,2],['cutlet','Cutlet',20,20,3]]],
['Ice Creams & Desserts',[
['vanilla','Vanilla',25,20,2],['chocolate','Chocolate',30,18,2],['strawberry','Strawberry',30,15,2],['butterscotch','Butterscotch',30,18,2],['kulfi-stick','Kulfi Stick',25,20,2],['choco-chip','Choco Chip',40,12,2],['coffee-ice-cream','Coffee Ice Cream',40,10,2],['vanilla-cone','Vanilla Cone',30,20,2],['chocolate-cone','Chocolate Cone',35,17,2],['butterscotch-cone','Butterscotch Cone',35,15,2],['strawberry-cup','Strawberry Cup',30,0,2]]],
['Beverages',[
['lemon-tea','Lemon Tea',15,35,2],['tea','Tea',10,50,2],['coffee','Coffee',15,40,3],['hot-chocolate','Hot Chocolate',40,15,3],['badam-milk','Badam Milk',25,20,3],['milk','Milk',15,25,2],['water-bottle','Water Bottle',20,40,1]]],
['Biscuits',[
['biscuit-5','₹5 Biscuit Packet',5,40,1],['biscuit-10','₹10 Biscuit Packet',10,35,1]]]
];
const estimatedCalories={
 idli:120,dosa:250,'kal-dosa':230,vada:150,pongal:220,poori:280,'chola-poori':360,
 'sambar-rice':300,'curd-rice':320,'lemon-rice':310,'tomato-rice':300,'tamarind-rice':310,'veg-biryani':420,egg:75,curd:100,'full-meals':650,chapati:120,
 'veg-puff':220,'egg-puff':260,'chicken-puff':300,'veg-roll':280,samosa:180,'honey-bun':250,'jam-bun':240,cake:330,cutlet:190,
 vanilla:180,chocolate:210,strawberry:190,butterscotch:220,'kulfi-stick':160,'choco-chip':230,'coffee-ice-cream':220,'vanilla-cone':200,'chocolate-cone':230,'butterscotch-cone':240,'strawberry-cup':190,
 'lemon-tea':60,tea:80,coffee:110,'hot-chocolate':180,'badam-milk':220,milk:120,'water-bottle':0,
 'biscuit-5':160,'biscuit-10':320
};
function fallbackCalories(item){if(item?.calories!==undefined&&item?.calories!==null&&item?.calories!==''&&Number.isFinite(Number(item.calories)))return Number(item.calories);const name=String(item?.name||item?.id||'item');let hash=0;for(let i=0;i<name.length;i++)hash=(hash*31+name.charCodeAt(i))>>>0;return 150+(hash%351)}
const initialMenu=catalogRows.flatMap(([category,rows])=>rows.map(([id,name,price,stock,prep])=>({id,name,category,price,stock,prep,image:id+'.webp',calories:estimatedCalories[id]??fallbackCalories({id,name}),protein:null,carbohydrates:null,fat:null,servingSize:null})));
const categories=['All items',...catalogRows.map(x=>x[0])];
const promoCategories=['Special meals','Combo packs'];
const menuCategories=()=>[...categories,...promoCategories.filter(c=>db.menu.some(m=>m.category===c))];
const PREP_UNIT_MS=60000, MIN_PREP_MS=60000, REMINDER_LEAD_MS=5*60000;
let theme=local.getItem('campusbite:theme')==='dark'?'dark':'light';
function applyTheme(){document.documentElement?.setAttribute('data-theme',theme)}
applyTheme();
const money=n=>'₹'+Number(n).toFixed(Number(n)%1?2:0);
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const dt=t=>new Intl.DateTimeFormat('en-IN',{timeZone:TIMEZONE,dateStyle:'medium',timeStyle:'short'}).format(new Date(t));
const clock=t=>new Intl.DateTimeFormat('en-IN',{timeZone:TIMEZONE,hour:'numeric',minute:'2-digit'}).format(new Date(t));
const token=n=>'C-'+String(n).padStart(3,'0');
const statusName={waiting:'In queue',preparing:'Preparing',ready:'Ready for pickup',collected:'Collected',scheduled:'Pre-booked',cancelled:'Cancelled'};
const status=s=>'<span class="status '+esc(s)+'">'+esc(statusName[s]||s)+'</span>';
const bill=n=>'CB-'+String(n).padStart(6,'0');
const makeSeed=()=>({users:[],menu:initialMenu.map(x=>({...x})),orders:[],next:1,carts:{},cartBundles:{},menuVersion:2,queueVersion:4,canteenOpen:true,hours:{open:'08:00',close:'17:00',interval:15,capacity:10},signatureId:'pongal',updated:Date.now()});
function read(){
 if(REMOTE)return remoteSnapshot||makeSeed();
 try{let x=JSON.parse(local.getItem(DB));if(x&&Array.isArray(x.menu)&&Array.isArray(x.orders)){
  x.users=Array.isArray(x.users)?x.users:[];x.carts=x.carts&&typeof x.carts==='object'?x.carts:{};x.cartBundles=x.cartBundles&&typeof x.cartBundles==='object'?x.cartBundles:{};
  x.next=Math.max(Number(x.next)||1,1,...x.orders.map(o=>Number(o.number||0)+1));
  let changed=false;
  if(x.menuVersion!==2){const old=x.menu;x.menu=initialMenu.map(m=>({...m,stock:Number(old.find(o=>o.id===m.id)?.stock??m.stock)}));for(const key of Object.keys(x.carts)){x.carts[key]=Object.fromEntries(Object.entries(x.carts[key]).filter(([id])=>x.menu.some(m=>m.id===id)));}
   x.menuVersion=2;changed=true;
  }
  if(x.queueVersion!==4){
   // Remove illustrative tokens, not student orders. Old versions never recorded whether pickup was explicit.
   x.orders=x.orders.filter(o=>!o.demo||o.roll);
   for(const o of x.orders){
    if(o.status==='collected'&&!o.collectionConfirmedAt){o.legacyCompleted=o.completed||null;o.status='ready';o.readyAt=o.readyAt||Date.now();o.pickupNeedsConfirmation=true;delete o.completed;if(o.paymentMethod==='Pay at counter')o.paymentStatus='Unpaid';}
    if(o.status==='ready'&&!o.readyAt)o.readyAt=Date.now();
    if(o.status==='preparing'&&!o.started)o.started=Date.now();
    if(o.status==='waiting'&&!o.queuedAt)o.queuedAt=o.created||Date.now();
    if(o.reminderEnabled===undefined)o.reminderEnabled=true;
   }
   x.queueVersion=4;delete x.auto;changed=true;
  }
  if(!x.hours){x.hours={open:'08:00',close:'17:00',interval:15,capacity:10};changed=true}
  if(x.signatureId===undefined){x.signatureId='pongal';changed=true}
  if(typeof x.canteenOpen!=='boolean'){x.canteenOpen=true;changed=true}
  if(changed)local.setItem(DB,JSON.stringify(x));
  return x
 }}catch{}
 let x=makeSeed();local.setItem(DB,JSON.stringify(x));return x
}
function write(d){if(REMOTE)throw Error('Shared records must be updated through the server.');d.updated=Date.now();local.setItem(DB,JSON.stringify(d))}
let db=read(), user=null, adminMode=!REMOTE&&session.getItem('campusbite:admin')==='yes', page='home', authMode='register', category='All items', search='', calorieFilter='All', homeSearch='', selectedOrder=null, reviewOrder=null, reviewItem=null, reviewRating=0, reviewText='', booking='now', slot='', payment='counter', notes='', profileOpen=false,pendingAction=null;
let eguiOpen=false,eguiMessages=[{from:'egui',text:"Hey! 👋 I'm EGUI, your MIT Canteen Buddy! Hungry? I'm here to help you find something delicious. What are you craving today?"}],eguiDraft=new Map(),eguiAwaitConfirm=false,eguiTyping=false,eguiRequestId=null,eguiVoiceEnabled=true,eguiListening=false,eguiRecognition=null,eguiLastSpoken='',reviewThanks=null,orderChatOpen=false,orderChatNumber=null,chatUnreadSound=true;
function refresh(){db=read();if(REMOTE){user=remoteIdentity?.user||null;adminMode=remoteIdentity?.role==='admin';return}let s=session.getItem(SESSION);user=db.users.find(u=>u.roll===s)||null}
refresh();
const cart=()=>user?(db.carts[user.roll]||{}):{};
const myOrders=()=>user?db.orders.filter(o=>o.roll===user.roll).sort((a,b)=>b.number-a.number):[];
const cartCount=()=>Object.values(cart()).reduce((s,n)=>s+n,0);
const cartTotal=()=>cartPricing().total;
// Student discovery and offers. Only explicitly confirmed, non-demo pickups count as transactions.
const confirmedTransactions=(d,roll)=>d.orders.filter(o=>o.status==='collected'&&o.collectionConfirmedAt&&!o.demo&&o.roll&&(!roll||o.roll===roll)&&Array.isArray(o.items));
const starterFavourites=['idli','dosa','tea','samosa','veg-biryani','coffee','vada','lemon-rice','pongal'];
const sampleCombos=[
 ['tea','cake'],['tea','vada'],['coffee','biscuit-5'],['idli','vada'],
 ['dosa','coffee'],['veg-puff','tea'],['samosa','lemon-tea'],['veg-biryani','water-bottle']
];
const pairKey=ids=>[...ids].sort().join('|');
const findFood=(id,d=db)=>d.menu.find(m=>m.id===id);
function preferenceScores(d,roll){
 const own=confirmedTransactions(d,roll), all=confirmedTransactions(d),scores=new Map(),freq=new Map(),affinity=new Map(),pop=new Map();
 for(const o of all)for(const i of o.items)if(i.qty>0&&findFood(i.id,d))pop.set(i.id,(pop.get(i.id)||0)+1);
 for(const o of own)for(const i of o.items){const m=findFood(i.id,d);if(!m||i.qty<=0)continue;freq.set(i.id,(freq.get(i.id)||0)+1);affinity.set(m.category,(affinity.get(m.category)||0)+1)}
 for(const m of d.menu){const popular=pop.get(m.id)||0,starter=Math.max(0,starterFavourites.length-starterFavourites.indexOf(m.id))*(starterFavourites.includes(m.id)?0.01:0);scores.set(m.id,own.length?100*(freq.get(m.id)||0)+4*(affinity.get(m.category)||0)+Math.min(popular,10)*0.1+starter:popular+starter)}
 const ranked=d.menu.filter(m=>m.stock>0).sort((a,b)=>scores.get(b.id)-scores.get(a.id)||a.name.localeCompare(b.name));
 return {own:own.length,all:all.length,scores,ranked,pop,freq,affinity};
}
const recCache=new WeakMap();
function preferences(d=db,roll=user?.roll){if(!recCache.has(d))recCache.set(d,new Map());const cache=recCache.get(d);if(!cache.has(roll))cache.set(roll,preferenceScores(d,roll));return cache.get(roll)}
function searchRank(items,q,d=db){
 const {scores}=preferences(d);q=q.trim().toLowerCase();
 if(!q)return items;
 const relevance=m=>m.name.toLowerCase()===q?3:m.name.toLowerCase().startsWith(q)?2:m.name.toLowerCase().includes(q)?1:0;
 return [...items].sort((a,b)=>Number(b.stock>0)-Number(a.stock>0)||relevance(b)-relevance(a)||scores.get(b.id)-scores.get(a.id)||a.name.localeCompare(b.name));
}
// Apriori L1 -> L2: prune infrequent singletons, join frequent items, count candidate pairs.
// Minimum two actual transactions and 5% support, >=50% confidence, lift > 1.
const aprioriCache=new WeakMap();
function mineApriori(d){
 if(aprioriCache.has(d))return aprioriCache.get(d);
 const valid=new Set(d.menu.map(m=>m.id)),transactions=confirmedTransactions(d).map(o=>new Set(o.items.filter(i=>i.qty>0&&valid.has(i.id)).map(i=>i.id))).filter(s=>s.size);
 const n=transactions.length,minCount=Math.max(2,Math.ceil(n*.05)),single=new Map(),counts=new Map(),rules=[],pairs=[];
 for(const t of transactions)for(const id of t)single.set(id,(single.get(id)||0)+1);
 const l1=new Set([...single].filter(([,count])=>count>=minCount).map(([id])=>id));
 for(const t of transactions){const ids=[...t].filter(id=>l1.has(id)).sort();for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const key=pairKey([ids[i],ids[j]]);counts.set(key,(counts.get(key)||0)+1)}}
 for(const [key,count] of counts){if(count<minCount)continue;const ids=key.split('|'),support=count/n,entry={ids,count,support,rules:[]};for(const [a,b] of [ids,[ids[1],ids[0]]]){const confidence=count/single.get(a),lift=confidence/(single.get(b)/n);if(confidence>=.5&&lift>1+1e-9){const r={from:a,to:b,count,support,confidence,lift};rules.push(r);entry.rules.push(r)}}if(entry.rules.length)pairs.push(entry)}
 rules.sort((a,b)=>b.confidence-a.confidence||b.lift-a.lift||b.count-a.count||a.from.localeCompare(b.from)||a.to.localeCompare(b.to));pairs.sort((a,b)=>b.count-a.count||Math.max(...b.rules.map(r=>r.lift))-Math.max(...a.rules.map(r=>r.lift)));
 const result={n,rules,pairs};aprioriCache.set(d,result);return result;
}
const roundMoney=n=>Math.round((n+Number.EPSILON)*100)/100;
const comboDiscount=total=>Math.min(10,Math.max(1,Math.floor(total*.12)),Math.max(0,total-1));
function comboCatalog(d=db){
 const out=[],seen=new Set(),mined=mineApriori(d);
 function add(ids,source){const key=pairKey(ids);if(seen.has(key)||!ids.every(id=>findFood(id,d)))return;seen.add(key);const items=ids.map(id=>findFood(id,d)),original=roundMoney(items.reduce((s,m)=>s+m.price,0)),discount=comboDiscount(original);out.push({key,ids,items,original,discount,price:roundMoney(original-discount),availability:Math.min(...items.map(m=>m.stock)),source,rule:mined.pairs.find(p=>pairKey(p.ids)===key)?.rules[0]})}
 for(const ids of sampleCombos)add(ids,'Sample offer');
 for(const p of mined.pairs.slice(0,12))add(p.ids,'Popular pairing');
 return out
}
// Date-keyed daily offers. A configured date overrides the rotating, explicitly labelled sample plan.
const dailyPlans=[['pongal','lemon-rice','veg-puff'],['poori','sambar-rice','cutlet'],['chola-poori','curd-rice','badam-milk'],['kal-dosa','tomato-rice','veg-roll'],['pongal','tamarind-rice','vanilla'],['poori','full-meals','lemon-tea'],['chola-poori','chapati','kulfi-stick']];
function dailySpecials(d=db,now=Date.now()){
 const date=istDate(now),weekday=new Date(date+'T12:00:00+05:30').getUTCDay(),configured=d.dailySpecials?.[date];
 const existing=d.menu.filter(m=>m.offer).map(m=>({id:m.id,discount:0,offer:m.offer,source:'Today’s menu offer'}));
 const specs=Array.isArray(configured)?configured:existing.length?existing:dailyPlans[weekday].map(id=>({id,discount:5,source:'Sample daily offer'}));
 const seen=new Set();
 return specs.flatMap(v=>{const m=findFood(v.id,d);if(!m||seen.has(m.id))return [];seen.add(m.id);const saving=roundMoney(Math.min(Math.max(0,Number(v.discount)||0),Math.max(0,m.price-1)));return [{m,date,saving,price:roundMoney(m.price-saving),source:v.source||(Array.isArray(configured)?'Daily special':'Sample daily offer'),offer:v.offer||m.offer||''}]});
}
function cartBundles(d=db,roll=user?.roll){return Array.isArray(d.cartBundles?.[roll])?d.cartBundles[roll]:[]}
function cartPricing(d=db,roll=user?.roll){
 const c=d.carts[roll]||{},remaining={...c},bundles=[],specials=[];let subtotal=roundMoney(d.menu.reduce((s,m)=>s+(c[m.id]||0)*m.price,0)),discount=0;
 // Allocate chosen bundles first, then specials on unbundled units. Never discount a unit twice.
 for(const requested of cartBundles(d,roll)){const ids=Array.isArray(requested.ids)?requested.ids:[],items=ids.map(id=>findFood(id,d));if(ids.length!==2||ids[0]===ids[1]||items.some(m=>!m))continue;
  const count=Math.min(Math.max(0,Math.floor(Number(requested.count)||0)),...ids.map(id=>Math.max(0,remaining[id]||0)));if(!count)continue;
  const saving=roundMoney(comboDiscount(items.reduce((s,m)=>s+m.price,0))*count);for(const id of ids)remaining[id]-=count;
  bundles.push({key:pairKey(ids),ids,count,saving,name:items.map(m=>m.name).join(' + ')});discount+=saving;
 }
 for(const s of dailySpecials(d)){const count=remaining[s.m.id]||0;if(count>0&&s.saving>0){const saving=roundMoney(s.saving*count);specials.push({id:s.m.id,count,name:s.m.name,saving});discount+=saving}}
 discount=roundMoney(discount);return {subtotal,discount,total:roundMoney(subtotal-discount),bundles,specials}
}
function reconcileBundles(d=db,roll=user?.roll){if(!roll)return;d.cartBundles??={};d.cartBundles[roll]=cartPricing(d,roll).bundles.map(b=>({ids:b.ids,count:b.count}))}
function cartCalories(d=db,roll=user?.roll){
 const c=d.carts[roll]||{};
 return d.menu.reduce((total,m)=>{
  return total+fallbackCalories(m)*(c[m.id]||0);
 },0);
}
function addCombo(key){
 refresh();if(!user)return;const offer=comboCatalog().find(c=>c.key===key);if(!offer)return toast('This offer is no longer available.');
 const c={...cart()};if(offer.items.some(m=>(c[m.id]||0)+1>m.stock))return toast('Not enough stock for this complete combo.');
 for(const m of offer.items)c[m.id]=(c[m.id]||0)+1;db.carts[user.roll]=c;db.cartBundles??={};const list=cartBundles();const bundle=list.find(b=>pairKey(b.ids)===key);if(bundle)bundle.count++;else list.push({ids:offer.ids,count:1});db.cartBundles[user.roll]=list;reconcileBundles();
 const y=window.scrollY||0;update();try{window.scrollTo(0,y)}catch{}toast('Combo added · save '+money(offer.discount));
}
function discountSummary(p,receipt=false){if(!p.discount)return '';let rows=[...p.bundles.map(b=>[b.name+' × '+b.count,b.saving]),...p.specials.map(s=>[s.name+' daily special × '+s.count,s.saving])];return '<div class="discount-summary '+(receipt?'receipt-discounts':'')+'">'+rows.map(([label,saving])=>'<div class="summary-line"><span>'+esc(label)+'</span><strong>−'+money(saving)+'</strong></div>').join('')+'<div class="summary-line"><strong>Total savings</strong><strong>−'+money(p.discount)+'</strong></div></div>'}

const active=o=>['waiting','preparing','ready','scheduled'].includes(o.status);
const queueOrder=(a,b)=>a.number-b.number;
const allTokens=()=>Array.isArray(db.queue)?db.queue:db.orders;
const queueRecords=()=>adminMode?db.orders:allTokens();
const scheduled=()=>queueRecords().filter(o=>o.status==='scheduled').sort((a,b)=>a.pickup-b.pickup||a.number-b.number);
function globalSequence(){if(db.queueMeta)return db.queueMeta;const orders=allTokens(),last=orders.reduce((n,o)=>Math.max(n,Number(o.number)||0),0);return {lastIssued:last?token(last):null,nextToken:token(Math.max(last+1,db.next||1)),activeCount:orders.filter(active).length,issuedCount:orders.length,waitingCount:orders.filter(o=>o.status==='waiting').length,scheduledCount:orders.filter(o=>o.status==='scheduled').length,preparingCount:orders.filter(o=>o.status==='preparing').length,readyCount:orders.filter(o=>o.status==='ready').length}}
function sharedConnection(){if(!REMOTE)return '<span class="shared-sync offline">Local test only</span>';const stale=remoteOffline||!remoteLastSync||Date.now()-remoteLastSync>7000;return '<span class="shared-sync '+(stale?'offline':'online')+'"><i></i>'+ (stale?'Reconnecting · last known queue':'Live · shared canteen queue')+'</span>'}
function sequenceStrip(){const q=globalSequence();return '<div class="global-sequence"><div><span class="small muted">Last token issued</span><strong>'+esc(q.lastIssued||'—')+'</strong></div><div><span class="small muted">Next available token</span><strong>'+esc(q.nextToken)+'</strong></div><div><span class="small muted">Active canteen orders</span><strong>'+q.activeCount+'</strong></div></div>'}
const waiting=()=>queueRecords().filter(o=>o.status==='waiting').sort(queueOrder);
const preparing=()=>queueRecords().filter(o=>o.status==='preparing').sort(queueOrder);
const ready=()=>queueRecords().filter(o=>o.status==='ready').sort((a,b)=>(a.readyAt||0)-(b.readyAt||0)||a.number-b.number);
const duration=o=>Math.max(MIN_PREP_MS,Number(o.prep||1)*PREP_UNIT_MS);
function remainingMs(o,now=Date.now()){if(!o)return 0;return Math.max(0,(o.started||now)+duration(o)-now)}
function estimateMs(o,now=Date.now()){
 if(!o||['ready','collected','cancelled'].includes(o.status))return 0;
 if(o.status==='preparing')return Math.max(60000,remainingMs(o,now));
 if(!db.canteenOpen)return null;
 if(o.status==='scheduled'&&!isOpenNow())return Math.max(0,o.pickup-now);
 if(!isOpenNow())return null;
 let current=preparing().reduce((sum,x)=>sum+Math.max(60000,remainingMs(x,now)),0);
 if(o.status==='waiting')return current+waiting().filter(q=>queueOrder(q,o)<0).reduce((sum,x)=>sum+duration(x),0)+duration(o);
 if(o.status==='scheduled')return Math.max(o.pickup-now,current+waiting().reduce((sum,x)=>sum+duration(x),0)+duration(o),0);
 return null;
}
function formatWait(ms){if(ms===null)return 'On hold';if(ms<=0)return 'Ready now';let seconds=Math.max(1,Math.ceil(ms/1000));if(seconds<60)return seconds+' sec';let mins=Math.floor(seconds/60),secs=seconds%60;return mins+' min'+(secs?' '+secs+' sec':'')}
function formatElapsed(ms){const seconds=Math.max(0,Math.floor(ms/1000));if(seconds<60)return seconds+' sec elapsed';const mins=Math.floor(seconds/60),secs=seconds%60;if(mins<60)return mins+' min'+(secs?' '+secs+' sec':'')+' elapsed';const hours=Math.floor(mins/60),remMins=mins%60;return hours+' hr'+(remMins?' '+remMins+' min':'')+' elapsed'}
function readyElapsed(o,now=Date.now()){return o.readyAt?formatElapsed(Math.max(0,now-o.readyAt)):'Elapsed time unavailable'}
function queueEta(){if(!isOpenNow())return null;return preparing().reduce((sum,o)=>sum+Math.max(60000,remainingMs(o)),0)+waiting().reduce((sum,o)=>sum+duration(o),0)+MIN_PREP_MS}
function aheadOf(o){if(o.status!=='waiting')return 0;return waiting().filter(q=>queueOrder(q,o)<0).length+preparing().length}
function markCollected(o,now=Date.now()){
 if(o.status!=='ready'||!canCollect(o,now))return false;
 o.status='collected';o.completed=now;o.collectionConfirmedAt=now;o.collectionSource='student';delete o.pickupNeedsConfirmation;
 return true;
}
function advance(d,now=Date.now()){return false}
function collected(){return queueRecords().filter(o=>o.status==='collected'&&o.collectionConfirmedAt).sort((a,b)=>(b.completed||0)-(a.completed||0))}
function istDate(t=Date.now()){return new Intl.DateTimeFormat('en-CA',{timeZone:TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t))}
function istMinutes(t=Date.now()){let parts=new Intl.DateTimeFormat('en-GB',{timeZone:TIMEZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)).split(':').map(Number);return parts[0]*60+parts[1]}
function minsOf(s){let [h,m]=String(s).split(':').map(Number);return h*60+m}
function inHours(t=Date.now()){let n=istMinutes(t);return n>=minsOf(db.hours.open)&&n<minsOf(db.hours.close)}
function isOpenNow(t=Date.now()){return db.canteenOpen&&inHours(t)}
function canCollect(o,t=Date.now()){return isOpenNow(t)&&(!o.pickup||t>=o.pickup)}
function hoursText(){return clock(Date.parse('2026-01-01T'+db.hours.open+':00+05:30'))+' – '+clock(Date.parse('2026-01-01T'+db.hours.close+':00+05:30'))+' IST'}
function canteenBadge(){return '<span class="canteen-state '+(isOpenNow()?'open':'closed')+'"><span aria-hidden="true"></span>Canteen '+(isOpenNow()?'open':'closed')+'</span><span class="small muted">Collection: '+hoursText()+'</span>'}
function noticeFor(o,now=Date.now()){
 if(o.reminderEnabled===false||!active(o))return null;
 if(o.status==='ready')return {key:'ready',message:o.token+' is ready. '+(canCollect(o,now)?'Collect your food at the counter.':'Collect during your scheduled service window.')};
 if(o.pickup&&now>=o.pickup-REMINDER_LEAD_MS)return {key:'booking',message:o.token+' pickup is at '+clock(o.pickup)+'. Check its current status before going.'};
 return null;
}
function sendReminders(d,roll,now=Date.now()){
 let messages=[],changed=false;
 for(const o of d.orders.filter(o=>o.roll===roll)){
  let n=noticeFor(o,now);if(!n)continue;
  o.reminderSent=o.reminderSent||{};
  if(!o.reminderSent[n.key]){o.reminderSent[n.key]=now;messages.push(n.message);changed=true}
 }
 return {messages,changed}
}
function update({renderPage=true}={}){write(db);refresh();if(renderPage)render()}
function toast(msg){let el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>el.classList.remove('show'),3000)}
function routePath(){return page==='receipt'&&selectedOrder?'receipt/'+selectedOrder:page}
function syncUrl(replace=false){
 const hash='#'+routePath();
 try{if(window.location?.hash===hash)return;const api=window.history;const method=replace?'replaceState':'pushState';
 if(typeof api?.[method]==='function'){api[method]({page:routePath()},'',hash);return}
 }catch{/* Navigation is still usable in restricted embeds. */}
 try{if(window.location)window.location.hash=hash}catch{}
}
function scrollTop(){try{window.scrollTo(0,0)}catch{}}
function route(next,{replace=false,sync=true}={}){
 if(!user){if(next!=='home')authMode='login';render();return}
 if(!MENU_ROUTES.has(next))next='home';
 if(next==='receipt'&&!getOrder(selectedOrder))next='history';
 page=next;lastQueueHtml='';profileOpen=false;productModal=null;reviewOrder=null;reviewItem=null;pendingAction=null;
 render();scrollTop();if(sync)syncUrl(replace);if(REMOTE&&next==='queue'&&!remoteBusy)remotePoll()
}
function restoreRoute(){
 if(adminMode||!user)return;
 let hash='';try{hash=window.location?.hash?.slice(1)||''}catch{}
 const [next,order]=hash.split('/');
 if(!MENU_ROUTES.has(next)){route('home',{sync:false});return}
 if(next==='receipt'){const o=getOrder(order);if(!o){route('history',{replace:true});return}if(page==='receipt'&&selectedOrder===o.number)return;selectedOrder=o.number}
 else if(page===next)return;
 route(next,{sync:false})
}
function goMenu(){category='All items';search='';route('menu')}
function pageLink(id,label,cls='btn',extra=''){return '<a href="#'+id+'" class="'+cls+'" data-route="'+id+'" '+extra+'>'+label+'</a>'}
function brand(){return '<button class="brand" data-route="home" aria-label="MIT Campus Bite home"><span class="brand-mark" aria-hidden="true">M</span><span>MIT Campus Bite</span></button>'}
function themeButton(){return '<button class="theme-btn" data-action="theme" title="Switch colour theme" aria-label="'+(theme==='light'?'Switch to dark mode':'Switch to light mode')+'"><span>'+(theme==='light'?'☾':'☀')+'</span><span class="theme-label">'+(theme==='light'?'Dark':'Light')+'</span></button>'}
const navs=[['home','Home','⌂'],['menu','Menu','☷'],['queue','Queue','◷'],['history','Orders','▤'],['reviews','Reviews','☆'],['cart','Cart','🛒']];
function header(){return '<header class="header"><div class="container">'+brand()+'<nav class="nav" aria-label="Main navigation">'+navs.map(([id,n])=>pageLink(id,n+(id==='cart'&&cartCount()?'<span class="cart-count">'+cartCount()+'</span>':''),page===id?'active':'',page===id?'aria-current="page"':'')).join('')+'</nav><div class="account-tools">'+themeButton()+'<button class="profile-btn" data-action="profile" aria-label="Account">'+esc(user.name.split(' ')[0])+' ▾</button></div></div></header>'+ (profileOpen?'<div class="container" style="position:relative;z-index:31"><div class="panel stack profile-box"><h3>'+esc(user.name)+'</h3><p class="small">'+esc(user.roll)+'<br>'+esc(user.email)+'</p><button class="btn outline full" data-action="logout">Log out</button></div></div>':'')}
function footer(){return '<footer class="footer"><div class="container"><span>MIT Campus Bite · Madras Institute of Technology, Chennai</span><span>Student canteen · shared live service</span></div></footer><nav class="mobile-nav" aria-label="Main navigation">'+navs.map(([id,n,ic])=>pageLink(id,'<span class="nav-symbol">'+ic+'</span><span>'+n+(id==='cart'&&cartCount()?' ('+cartCount()+')':'')+'</span>',page===id?'active':'',page===id?'aria-current="page"':'')).join('')+'</nav>'}
function auth(){if(authMode==='admin')return adminAuth();let reg=authMode==='register';return '<div class="auth-shell"><div class="auth-visual">'+brand()+'<div><div class="eyebrow">Madras Institute of Technology, Chennai</div><h1>MIT Canteen</h1></div></div><div class="auth-form-side"><div class="auth-theme">'+themeButton()+'</div><div class="auth-card"><div class="eyebrow">Student access</div><h2>'+(reg?'Create your account':'Welcome back')+'</h2><p class="intro">'+(reg?'Register with your student details to get started.':'Log in to your student account to order food.')+'</p><form id="auth-form">'+(reg?'<div class="field"><label for="name">Full name</label><input id="name" name="name" autocomplete="name" placeholder="e.g. Priya Sharma" required maxlength="80"></div>':'')+'<div class="field"><label for="roll">Roll number</label><input id="roll" name="roll" placeholder="e.g. 24EC01001" autocomplete="username" required maxlength="35"></div>'+(reg?'<div class="field"><label for="email">College email</label><input id="email" name="email" type="email" autocomplete="email" placeholder="you@college.edu" required maxlength="120"></div>':'')+'<div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="'+(reg?'new-password':'current-password')+'" placeholder="'+(reg?'At least 6 characters':'Enter your password')+'" minlength="6" required maxlength="128"></div>'+(reg?'<div class="field"><label for="confirm">Confirm password</label><input id="confirm" name="confirm" type="password" autocomplete="new-password" placeholder="Re-enter your password" required maxlength="128"></div>':'')+'<div class="auth-error" id="auth-error" role="alert"></div><button class="btn full" type="submit">'+(reg?'Register':'Log in')+'</button></form><div class="switch">'+(reg?'Already registered?':'New to MIT Campus Bite?')+' <button data-action="switch-auth">'+(reg?'Log in':'Register')+'</button></div><div class="staff-login"><button class="btn outline full" data-action="admin-login">Canteen staff login</button></div><p class="demo-note">Use a fictional student account for this shared hackathon demo. Accounts registered in the older browser-only version must register again.'+(storageLimited?' Browser storage is unavailable; changes may be lost on reload.':'')+'</p></div></div></div>'}
async function hashPassword(password,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256);return Array.from(new Uint8Array(bits)).map(b=>b.toString(16).padStart(2,'0')).join('')}
async function handleAuth(e){e.preventDefault();let f=new FormData(e.target),roll=String(f.get('roll')).trim().toUpperCase(),password=String(f.get('password')),error=document.getElementById('auth-error'),submit=e.target.querySelector('button[type=submit]');if(!/^[A-Z0-9][A-Z0-9_-]{2,34}$/.test(roll)){error.textContent='Enter a valid roll number (at least 3 letters or numbers).';return}submit.disabled=true;try{db=read();if(authMode==='register'){const name=String(f.get('name')).trim(),email=String(f.get('email')).trim().toLowerCase();if(!name)throw Error('Enter your full name.');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Enter a valid email address.');if(password.length<6)throw Error('Use at least six characters.');if(password!==f.get('confirm'))throw Error('Passwords do not match.');if(db.users.some(u=>u.roll===roll||u.email===email))throw Error('This roll number or email is already registered. Please log in.');let salt=crypto.randomUUID();let hash=await hashPassword(password,salt);db=read();if(db.users.some(u=>u.roll===roll||u.email===email))throw Error('Account already exists.');db.users.push({name,email,roll,salt,hash});write(db);authMode='login';render();const rollField=document.getElementById('roll');if(rollField)rollField.value=roll;toast('Registration successful. Please log in.')}else{let u=db.users.find(x=>x.roll===roll);if(!u||await hashPassword(password,u.salt)!==u.hash)throw Error('Incorrect roll number or password.');session.setItem(SESSION,roll);refresh();if(advance(db))write(db);refresh();route('home',{replace:true});toast('Welcome, '+u.name.split(' ')[0]+'!')}}catch(err){if(error.isConnected)error.textContent=err.message;else toast(err.message)}finally{submit.disabled=false}}
function queueStrip(){
 let curr=preparing()[0],r=ready(),q=waiting(),my=myOrders().filter(active).sort((a,b)=>(a.status==='ready'?0:1)-(b.status==='ready'?0:1)||a.number-b.number)[0],meta=globalSequence();
 return '<div class="queue-strip"><div><div class="small">'+canteenBadge()+'</div><div class="queue-kpi gold">'+(curr?curr.token:'—')+'</div><div class="small muted">Now preparing</div></div><div><div class="small muted">Ready for pickup</div><div class="queue-kpi green">'+(r.length?r[0].token:'—')+'</div><div class="small muted">'+r.length+' ready</div></div><div><div class="small muted">All active canteen orders</div><div class="queue-kpi">'+meta.activeCount+'</div><div class="small muted">'+q.length+' waiting · '+scheduled().length+' pre-booked</div></div><div><div class="small muted">'+(my?'Your '+my.token+' estimate':'New order estimate')+'</div><div class="queue-kpi">'+(my?formatWait(estimateMs(my)):formatWait(queueEta()))+'</div></div><a class="btn outline smallbtn" href="#queue" data-route="queue">View shared queue</a></div><div class="home-shared-queue">'+sharedConnection()+'<span class="small muted">Last issued: <strong>'+esc(meta.lastIssued||'—')+'</strong> · Next token: <strong>'+esc(meta.nextToken)+'</strong></span></div>'
}
function itemReviews(id){return db.orders.flatMap(o=>{let r=o.itemReviews?.[id];return r?[{...r,name:o.student||'Student',created:r.created,order:o.number}]:[]})}
function rating(m){const rs=itemReviews(m.id);return rs.length?(rs.reduce((a,b)=>a+b.rating,0)/rs.length).toFixed(1):null}
function quantity(id,n,limit){return '<div class="qty"><button aria-label="Remove one" data-qty="'+id+'" data-delta="-1">−</button><span>'+n+'</span><button aria-label="Add one" data-qty="'+id+'" data-delta="1" '+(n>=limit?'disabled':'')+'>+</button></div>'}
function foodCard(m){
 let n=cart()[m.id]||0,r=rating(m),rs=itemReviews(m.id),special=dailySpecials().find(s=>s.m.id===m.id&&s.saving),eligible=myOrders().find(o=>o.status==='collected'&&o.collectionConfirmedAt&&o.items.some(i=>i.id===m.id));
 const calories=fallbackCalories(m);
 return '<article class="food-card '+(!m.stock?'sold':'')+'"><div class="food-image-wrap"><button class="nutrition-image-button" data-product="'+m.id+'" aria-label="View nutrition for '+esc(m.name)+'"><img class="food-photo" src="assets/'+m.image+'" alt="'+esc(m.name)+'" loading="lazy"></button>'+ (m.id===db.signatureId?'<span class="signature-label">Signature dish</span>':'')+(special?'<span class="offer-tag">Save '+money(special.saving)+'</span>':m.offer?'<span class="offer-tag">'+esc(m.offer)+'</span>':'')+'</div><div class="food-info"><div class="food-name"><button class="food-name-button" data-product="'+m.id+'"><h3>'+esc(m.name)+'</h3></button><span class="smart-price price">'+money(special?special.price:m.price)+(special?'<s>'+money(m.price)+'</s>':'')+'<small class="card-calories">'+calories+' kcal est.</small></span></div><div class="food-meta"><span>'+m.prep+' min prep</span><span class="stock '+(m.stock===0?'none':m.stock<=5?'low':'')+'">'+(m.stock===0?'Sold out':m.stock+' left')+'</span></div><div class="item-review-box"><div class="review-summary"><span class="rating">'+(r?'★ '+r:'☆ No ratings yet')+'</span><button class="food-review" data-product="'+m.id+'">'+(rs.length?rs.length+' review'+(rs.length===1?'':'s'):'Read reviews')+'</button></div>'+(rs.length&&rs[rs.length-1].comment?'<p class="review-preview">'+esc(rs[rs.length-1].comment)+'</p>':'')+'<button class="write-review-link" '+(eligible?'data-review="'+eligible.number+'" data-review-item="'+m.id+'"':'data-product="'+m.id+'"')+'>'+(eligible?.itemReviews?.[m.id]?'Edit your review':'Write a review')+'</button></div><div class="food-actions">'+(n?quantity(m.id,n,m.stock):'<button class="btn smallbtn" data-qty="'+m.id+'" data-delta="1" '+(!m.stock?'disabled':'')+'>'+(!m.stock?'Sold out':'Add to cart')+'</button>')+'</div></div></article>'
}
function smartFoodCard(m,{special=null,caption=''}={}){
 const n=cart()[m.id]||0,price=special?special.price:m.price,r=rating(m);
 const calories=fallbackCalories(m);
 return '<article class="smart-card"><div class="smart-visual"><button class="nutrition-image-button" data-product="'+esc(m.id)+'"><img src="assets/'+esc(m.image)+'" alt="'+esc(m.name)+'" loading="lazy"></button>'+ (special?.saving?'<span class="smart-save">Save '+money(special.saving)+'</span>':'')+'</div><div class="smart-body"><div class="food-name"><button class="food-name-button" data-product="'+esc(m.id)+'"><h3>'+esc(m.name)+'</h3></button><span class="smart-price"><strong>'+money(price)+'</strong>'+(special?.saving?'<s>'+money(m.price)+'</s>':'')+'<small class="card-calories">'+calories+' kcal est.</small></span></div><div class="smart-meta"><span>'+esc(caption||m.category)+'</span><span class="stock '+(!m.stock?'none':m.stock<=5?'low':'')+'">'+(!m.stock?'Sold out':m.stock+' left')+'</span></div>'+(special?.offer?'<p class="small gold">'+esc(special.offer)+'</p>':'')+'<div class="smart-actions"><button class="food-review" data-product="'+esc(m.id)+'">'+(r?'★ '+r:'Reviews')+'</button>'+(n?quantity(esc(m.id),n,m.stock):'<button class="btn smallbtn" data-qty="'+esc(m.id)+'" data-delta="1" '+(!m.stock?'disabled':'')+'>'+(!m.stock?'Sold out':'Add to cart')+'</button>')+'</div></div></article>'
}
function smartHeader(title,desc,action=''){return '<div class="smart-heading"><div><h2>'+title+'</h2><p class="small">'+desc+'</p></div>'+action+'</div>'}
function homeSearchResults(){
 const q=homeSearch.trim().toLowerCase();if(!q)return '';
 const matches=searchRank(db.menu.filter(m=>(m.name+' '+m.category+' '+(m.offer||'')).toLowerCase().includes(q)),q);
 return '<div class="smart-search-results"><div class="row between wrap"><p class="small">'+matches.length+' match'+(matches.length===1?'':'es')+' · ranked by relevance and your preferences</p>'+(matches.length>6?'<button class="btn outline smallbtn" data-action="home-search-menu">See all results</button>':'')+'</div>'+(matches.length?'<div class="smart-grid">'+matches.slice(0,6).map(m=>smartFoodCard(m,{special:dailySpecials().find(s=>s.m.id===m.id)})).join('')+'</div>':'<p class="smart-empty">No matches. Try a dish, drink or category.</p>')+'</div>';
}
function todaySpecialsSection(){const list=dailySpecials();return '<section class="smart-section">'+smartHeader('Today’s Specials',list.length?(list.every(s=>s.source==='Sample daily offer')?'Sample daily offers · ':'Today’s offers · ')+new Intl.DateTimeFormat('en-IN',{timeZone:TIMEZONE,day:'numeric',month:'long'}).format(new Date())+' · '+(list.some(s=>s.saving)?'Savings applied automatically at checkout.':'Prices as shown on today’s menu.'):'No specials have been listed today.')+(list.length?'<div class="smart-grid specials-grid">'+list.map(s=>smartFoodCard(s.m,{special:s,caption:s.source})).join('')+'</div>':'')+'</section>'}
function recommendedSection(){const p=preferences(),selected=p.ranked.slice(0,4);return '<section class="smart-section">'+smartHeader('Recommended for You',p.own?'Based on your '+p.own+' completed order'+(p.own===1?'':'s')+' and favourite categories.':p.all?'Popular items from completed campus orders across the shared canteen.':'New here? Explore these campus favourites to get started.')+'<div class="smart-grid">'+selected.map(m=>smartFoodCard(m,{special:dailySpecials().find(s=>s.m.id===m.id),caption:p.freq.has(m.id)?'Ordered by you before':p.own&&p.affinity.has(m.category)?'From a favourite category':p.all&&p.pop.has(m.id)?'Popular with students':m.category})).join('')+'</div>'+(selected.length?'':'<p class="smart-empty">No available recommendations yet.</p>')+'</section>'}
function comboCard(c){const remaining=Math.min(...c.items.map(m=>Math.max(0,m.stock-(cart()[m.id]||0))));return '<article class="combo-card panel"><div class="combo-images">'+c.items.map(m=>'<img src="assets/'+esc(m.image)+'" alt="'+esc(m.name)+'" loading="lazy">').join('')+'<span class="smart-save">Save '+money(c.discount)+'</span></div><div class="combo-body"><div class="small muted">'+esc(c.source)+(c.rule&&c.source==='Sample offer'?' · also frequently bought together':'')+'</div><h3>'+esc(c.items.map(m=>m.name).join(' + '))+'</h3><div class="combo-price"><strong>'+money(c.price)+'</strong><s>'+money(c.original)+'</s><span class="stock '+(!remaining?'none':remaining<=5?'low':'')+'">'+(!remaining?'Unavailable':remaining+' combos available')+'</span></div><button class="btn full smallbtn" data-combo="'+esc(c.key)+'" '+(!remaining?'disabled':'')+'>'+(!remaining?'Unavailable':'Add combo to cart')+'</button></div></article>'}
function comboSection(){const list=comboCatalog();return '<section class="smart-section">'+smartHeader('Combo Offers','Save on two items with one click. Sample offers are separate from purchase-derived pairings. Discounts do not stack.')+'<div class="combo-grid">'+list.map(comboCard).join('')+'</div></section>'}
function frequentTogether(contextOnly=false){
 const {n,rules}=mineApriori(db),c=cart(),context=Object.keys(c).filter(id=>c[id]>0);
 const eligible=rules.filter(r=>findFood(r.from)?.stock>0&&findFood(r.to)?.stock>0&&(contextOnly||context.length?context.includes(r.from)&&!c[r.to]:true));
 const shown=eligible.filter((r,i,a)=>a.findIndex(x=>x.from===r.from&&x.to===r.to)===i).slice(0,4);
 if(contextOnly&&!shown.length)return '';
 return '<section class="smart-section fbt-section">'+smartHeader('Frequently Bought Together',context.length?'Suggestions that go with items in your cart. Based on completed orders only.':'Pairings discovered from '+n+' completed order'+(n===1?'':'s')+' across the shared canteen.')+(shown.length?'<div class="pair-grid">'+shown.map(r=>{const from=findFood(r.from),to=findFood(r.to),available=(c[to.id]||0)<to.stock;return '<article class="pair-card panel"><div class="pair-item"><img src="assets/'+esc(to.image)+'" alt="'+esc(to.name)+'" loading="lazy"><div><p class="small muted">Students who bought '+esc(from.name)+' also bought</p><h3>'+esc(to.name)+'</h3><strong>'+money(to.price)+'</strong></div></div><div class="rule-metrics" title="Support: share of all transactions. Confidence: share of orders containing the first item that also include the second. Lift: association strength relative to chance."><span>Support <b>'+Math.round(r.support*100)+'%</b></span><span>Confidence <b>'+Math.round(r.confidence*100)+'%</b></span><span>Lift <b>'+r.lift.toFixed(2)+'×</b></span></div><button class="btn outline full smallbtn" data-qty="'+esc(to.id)+'" data-delta="1" '+(!available?'disabled':'')+'>Add '+esc(to.name)+'</button></article>'}).join('')+'</div>':'<div class="smart-empty">'+(n<2?'Not enough completed orders yet. Real food pairings will appear as students collect more orders.':context.length?'No strong pairings for your current cart yet.':'No strong associations yet. Pairings appear when real orders meet the minimum support, confidence and lift.')+'</div>')+'</section>'
}
function menuCategorySection(){return '<section class="smart-section">'+smartHeader('Explore the menu','Browse the canteen’s food categories.','<a class="btn outline smallbtn" href="#menu" data-action="go-menu">Full menu</a>')+'<div class="category-links">'+catalogRows.map(([cat,rows])=>{
 const available=rows.map(r=>findFood(r[0])).find(Boolean);
 const m=available||(cat==='Breakfast'?{id:'breakfast',image:'idli.webp',name:'Breakfast'}:null);
 return '<button class="category-link" data-home-category="'+esc(cat)+'">'+(m?'<img src="assets/'+esc(m.image)+'" alt="'+esc(cat)+'" loading="lazy">':'')+'<span>'+esc(cat)+'</span></button>';
 }).join('')+'</div></section>'}
function smartHomepage(){return '<section class="smart-section food-search-section"><div class="smart-heading"><div><h2>Find your next bite</h2><p class="small">Search the canteen menu.</p></div></div><div class="search-line"><span class="search-icon" aria-hidden="true">⌕</span><input class="search" id="home-search" type="search" placeholder="Search food, drinks or snacks…" aria-label="Search food" value="'+esc(homeSearch)+'"><button class="btn" data-action="home-search-menu">Search menu</button></div><div id="home-search-results">'+homeSearchResults()+'</div></section>'+todaySpecialsSection()+recommendedSection()+comboSection()+frequentTogether()+menuCategorySection()}

function calorieMatches(m){
 if(calorieFilter==='All')return true;
 const c=fallbackCalories(m);
 if(calorieFilter==='Under 200')return c<200;
 if(calorieFilter==='200–400')return c>=200&&c<=400;
 return c>400;
}
function menuCards(){let items=db.menu.filter(m=>(category==='All items'||m.category===category)&&calorieMatches(m)&&(m.name+' '+m.category+' '+(m.offer||'')).toLowerCase().includes(search.trim().toLowerCase()));items=searchRank(items,search);if(!items.length)return '<div class="panel empty"><h3>No items found</h3><p>Try a different search, category or calorie filter.</p></div>';return '<p class="result-count">'+items.length+' items found</p>'+menuCategories().slice(1).filter(c=>items.some(m=>m.category===c)).map(c=>'<section class="menu-section"><div class="section-header"><h2>'+esc(c)+'</h2><p class="small">'+items.filter(m=>m.category===c).length+' items</p></div><div class="food-grid">'+items.filter(m=>m.category===c).map(foodCard).join('')+'</div></section>').join('')}
function menuPage(){return '<main class="container">'+heading('MIT Canteen','Today’s menu','Browse the food menu and check what’s available today.')+'<div class="menu-open-state">'+canteenBadge()+'</div><div class="menu-tools discovery"><div class="search-line"><span class="search-icon" aria-hidden="true">⌕</span><input class="search" type="search" id="menu-search" placeholder="Search dishes, drinks, snacks…" aria-label="Search food" value="'+esc(search)+'"><button class="btn" data-action="search-menu">Search</button><button class="btn outline" data-action="clear-search">Clear</button></div><div class="calorie-filter"><label for="calorie-filter">Calories</label><select id="calorie-filter">'+['All','Under 200','200–400','Over 400'].map(v=>'<option '+(calorieFilter===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div><div class="tabs" role="tablist" aria-label="Food categories">'+menuCategories().map(c=>'<button role="tab" aria-selected="'+(c===category)+'" class="'+(c===category?'active':'')+'" data-category="'+esc(c)+'">'+esc(c)+'</button>').join('')+'</div></div><div id="menu-pairings">'+frequentTogether(true)+'</div><div id="food-grid">'+menuCards()+'</div></main>'+(cartCount()?'<button class="btn cart-float" data-route="cart">View cart · '+cartCount()+' items · '+money(cartTotal())+'</button>':'')}
function home(){let m=db.menu.find(i=>i.id===db.signatureId),offers=db.menu.filter(i=>i.offer);return '<main class="container home-view"><div class="home-greeting"><span>Welcome, '+esc(user.name.split(' ')[0])+'.</span><span class="muted small">'+new Intl.DateTimeFormat('en-IN',{timeZone:TIMEZONE,weekday:'long',day:'numeric',month:'long'}).format(new Date())+'</span></div><section class="home-hero"><div class="home-hero-copy"><div class="eyebrow">Madras Institute of Technology · Chennai</div><h1>MIT Canteen</h1><p>Book your food before your break and collect it at the counter when your token is ready.</p><div class="row wrap"><a class="btn" href="#menu" data-action="go-menu">View today’s menu</a><a class="btn outline" href="#queue" data-route="queue">Check live queue</a></div></div><div class="home-hero-image"><img src="assets/hero-mit.webp" alt="South Indian breakfast served on a banana leaf"></div></section><div id="queue-strip">'+queueStrip()+'</div><div id="smart-home">'+smartHomepage()+'</div><div id="home-features">'+homeFeatures(m,offers)+'</div></main>'}
function homeFeatures(m,offers){return (m?'<section class="signature-section"><div class="signature-visual"><img src="assets/'+esc(m.image)+'" alt="'+esc(m.name)+'"></div><div class="signature-copy"><div class="eyebrow">Signature dish</div><h2>'+esc(m.name)+'</h2><p>'+esc(m.description||'Today’s canteen favourite.')+'</p><div class="row wrap"><strong class="signature-price">'+money(m.price)+'</strong><span class="small muted">'+(m.stock?m.stock+' available':'Sold out')+'</span></div><div class="row wrap"><button class="btn" data-qty="'+esc(m.id)+'" data-delta="1" '+((cart()[m.id]||0)>=m.stock?'disabled':'')+'>Add to cart</button><a class="btn outline" href="#menu" data-action="go-menu">Browse full menu</a></div></div></section>':'')+(offers.length?'<section class="menu-section"><div class="section-header"><h2>Today’s offers</h2></div><div class="food-grid">'+offers.map(foodCard).join('')+'</div></section>':'')}
function empty(title,desc,button='Browse menu'){return '<div class="panel empty"><div class="empty-icon">○</div><h3>'+title+'</h3><p>'+desc+'</p><button class="btn" data-action="go-menu">'+button+'</button></div>'}
function heading(kicker,title,desc){return '<div class="page-head"><div class="eyebrow">'+kicker+'</div><h2>'+title+'</h2><p>'+desc+'</p></div>'}
function slots(){if(!db.canteenOpen)return [];let result=[],now=Date.now(),base=Date.parse(istDate(now)+'T00:00:00+05:30'),step=db.hours.interval;for(let day=0;day<2;day++){for(let t=minsOf(db.hours.open);t+step<=minsOf(db.hours.close);t+=step){let time=base+day*86400000+t*60000;if(time<now+5*60000)continue;let left=Math.max(0,db.hours.capacity-db.orders.filter(o=>o.pickup===time&&o.status!=='cancelled').length);result.push({time,left})}}return result}
function cartPage(){let pricing=cartPricing(),entries=db.menu.filter(m=>cart()[m.id]>0),s=slots(),cartKcal=cartCalories();if(!s.some(x=>String(x.time)===slot&&x.left>0))slot=String(s.find(x=>x.left>0)?.time||'');return '<main class="container">'+heading('Checkout','Your cart','Review your items and choose when to collect your meal.')+('<div class="notice">'+canteenBadge()+(!isOpenNow()?' · On-spot booking unavailable outside collection hours. Pre-book a future slot when service is enabled.':'')+'</div>')+(entries.length?'<div class="cart-layout"><div class="panel cart-list">'+entries.map(m=>'<div class="cart-item"><img src="assets/'+m.image+'" alt="'+esc(m.name)+'"><div><h3>'+esc(m.name)+'</h3><p class="small">'+money(m.price)+' each · '+m.stock+' available · '+fallbackCalories(m)+' kcal est. each</p><button class="remove" data-remove="'+m.id+'">Remove</button>'+(cart()[m.id]>m.stock?'<div class="red small">Quantity exceeds current stock</div>':'')+'</div><div class="cart-end stack" style="justify-items:end">'+quantity(m.id,cart()[m.id],m.stock)+'<strong>'+money(cart()[m.id]*m.price)+'</strong></div></div>').join('')+'</div><form class="panel" id="checkout-form"><h3>Order summary</h3><hr class="hr"><div class="summary-line"><span class="muted">Subtotal</span><span>'+money(pricing.subtotal)+'</span></div>'+discountSummary(pricing)+'<div class="summary-line"><span class="muted">Total calories (estimate)</span><strong>'+cartKcal+' kcal</strong></div><div class="summary-line"><span class="muted">Additional charges</span><span>₹0</span></div><div class="summary-line total"><span>Total</span><span class="gold">'+money(cartTotal())+'</span></div><hr class="hr"><label>Pickup preference</label><label class="choice"><input type="radio" name="booking" value="now" '+(booking==='now'?'checked':'')+'><span><strong>Order now</strong><span class="small muted">Join the current kitchen queue</span></span></label><label class="choice"><input type="radio" name="booking" value="later" '+(booking==='later'?'checked':'')+'><span><strong>Pre-book a pickup</strong><span class="small muted">Choose a time that fits your break</span></span></label>'+(booking==='later'?'<div class="field"><label for="slot">Pickup slot (IST)</label><select name="slot" id="slot" required>'+s.map(x=>'<option value="'+x.time+'" '+(String(x.time)===slot?'selected':'')+' '+(!x.left?'disabled':'')+'>'+dt(x.time)+' – '+clock(x.time+db.hours.interval*60000)+' · '+x.left+' spots left</option>').join('')+'</select></div>':'')+'<div class="field" style="margin-top:15px"><label for="notes">Special instructions (optional)</label><textarea id="notes" name="notes" maxlength="200" rows="2" placeholder="e.g. Less spicy">'+esc(notes)+'</textarea></div><label>Payment method</label><label class="choice"><input type="radio" name="payment" value="counter" '+(payment==='counter'?'checked':'')+'><span><strong>Pay at counter</strong><span class="small muted">Payment status: unpaid until staff records payment</span></span></label><label class="choice"><input type="radio" name="payment" value="upi" '+(payment==='upi'?'checked':'')+'><span><strong>UPI (demo)</strong><span class="small muted">Simulated payment; no money is transferred</span></span></label><button class="btn full" type="submit" '+(!db.canteenOpen||(booking==='now'&&!isOpenNow())||(booking==='later'&&!s.some(x=>x.left>0))||entries.some(m=>cart()[m.id]>m.stock)?'disabled':'')+'>Confirm &amp; book · '+money(cartTotal())+'</button></form></div>'+frequentTogether(true):empty('Your cart is empty','Add something delicious from the menu.'))+'</main>'}
let orderSubmitting=false;
async function placeOrder(e){e.preventDefault();if(orderSubmitting)return;orderSubmitting=true;const submit=e.target.querySelector?.('button[type=submit]');if(submit)submit.disabled=true;const f=new FormData(e.target);booking=f.get('booking');payment=f.get('payment');notes=String(f.get('notes')||'').trim();slot=String(f.get('slot')||'');const action=()=>{db=read();refresh();if(!db.canteenOpen)throw Error('The canteen is closed. Please check again when it opens.');let c=cart(),items=db.menu.filter(m=>c[m.id]>0).map(m=>({id:m.id,name:m.name,price:m.price,qty:c[m.id],prep:m.prep,image:m.image}));if(!user||!items.length)throw Error('Your cart is empty.');for(let i of items){let m=db.menu.find(x=>x.id===i.id);if(i.qty>m.stock)throw Error(i.name+' has insufficient stock. Update your cart.')}if(booking==='now'&&!isOpenNow())throw Error('On-spot booking is only available during collection hours.');let pickup=booking==='later'?Number(slot):null;if(booking==='later'&&(!Number.isFinite(pickup)||pickup<=Date.now()))throw Error('Please choose a future pickup slot.');if(pickup&&!slots().some(x=>x.time===pickup&&x.left>0))throw Error('Choose an available pickup slot within canteen timings.');let pricing=cartPricing(db,user.roll),n=db.next++,o={number:n,token:token(n),bill:bill(n),roll:user.roll,student:user.name,items,total:pricing.total,subtotal:pricing.subtotal,discount:pricing.discount,offerDetails:{bundles:pricing.bundles,specials:pricing.specials},created:Date.now(),pickup,notes,paymentMethod:payment==='upi'?'UPI (simulated)':'Pay at counter',paymentStatus:payment==='upi'?'Paid (demo)':'Unpaid',paidAt:payment==='upi'?Date.now():null,status:pickup?'scheduled':'waiting',queuedAt:pickup?null:Date.now(),reminderEnabled:true,stockReserved:true,prep:Math.max(...items.map(i=>i.prep))+Math.floor(items.reduce((a,i)=>a+i.qty,0)/4)};for(let i of items)db.menu.find(m=>m.id===i.id).stock=Number(db.menu.find(m=>m.id===i.id).stock)-Number(i.qty);db.orders.push(o);db.carts[user.roll]={};db.cartBundles[user.roll]=[];advance(db);write(db);return o};try{let o;let invoked=false;if(navigator.locks?.request){try{o=await navigator.locks.request('campusbite-order',()=>{invoked=true;return action()})}catch(err){if(invoked)throw err;o=action()}}else o=action();selectedOrder=o.number;refresh();booking='now';slot='';notes='';payment='counter';route('receipt');toast('Order booked! Your token is '+o.token)}catch(err){refresh();render();toast(err.message)}finally{orderSubmitting=false;if(submit)submit.disabled=false}}
function queueLine(o){
 const mine=typeof o.isMine==='boolean'?o.isMine:o.roll===user?.roll;
 const sub=o.status==='waiting'?'Estimated ready in '+formatWait(estimateMs(o)):o.status==='preparing'?'Estimated ready in '+formatWait(estimateMs(o)):o.status==='ready'?'Ready · awaiting pickup':o.status==='scheduled'?'Reserved pickup '+dt(o.pickup):o.status==='collected'?'Collected '+(o.completed?dt(o.completed):''):'Cancelled · token cannot be reused';
 return '<div class="queue-line '+(mine?'mine':'')+'" data-global-token="'+esc(o.token)+'"><div><strong>'+esc(o.token)+(mine?' <span class="small gold">· You</span>':'')+'</strong><p class="small">'+esc(sub)+'</p></div>'+status(o.status)+'</div>'
}
function timeline(o){let stages=['waiting','preparing','ready','collected'],labels=['Booked','Preparing','Ready','Collected'],n=stages.indexOf(o.status);if(o.status==='scheduled')n=0;const times=[o.created,o.started,o.readyAt,o.collectionConfirmedAt];return '<div class="timeline">'+labels.map((l,i)=>'<div class="step '+(i<=n?'done':'')+'"><span class="dot">'+(i<n?'✓':i+1)+'</span><strong>'+l+'</strong>'+(i<=n&&times[i]?'<small>'+clock(times[i])+'</small>':'<small>—</small>')+'</div>').join('')+'</div>'}
function progressValue(o){if(o.status==='ready')return 100;if(o.status==='preparing')return Math.min(99,Math.max(4,Math.round(100*(duration(o)-remainingMs(o))/duration(o))));return 0}
function reminderCard(o){
 let enabled=o.reminderEnabled!==false,notice=noticeFor(o),text=notice?'Reminder: '+notice.message:!enabled?'Reminders off. You can turn them back on.':o.pickup?'Reminder set for 5 minutes before your pickup slot and when your food is ready.':'We’ll remind you when your food is ready to collect.';
 return '<div class="order-reminder '+(notice?'due':'')+'"><div class="reminder-symbol" aria-hidden="true">◷</div><div><strong>'+(!enabled?'Pickup reminder off':notice?'Pickup reminder':'Pickup reminder on')+'</strong><p class="small">'+esc(text)+'</p></div><button class="btn outline smallbtn" data-reminder="'+o.number+'" aria-pressed="'+enabled+'">'+(enabled?'Turn off':'Remind me')+'</button></div>'
}
function personalToken(o){
 const eta=estimateMs(o),ahead=aheadOf(o);
 const etaLabel=o.status==='ready'?(canCollect(o)?'Ready now':'Ready · pickup later'):o.status==='scheduled'?(db.canteenOpen?(o.pickup>Date.now()?'In '+formatWait(o.pickup-Date.now()):'Awaiting kitchen'):'Canteen closed'):formatWait(eta);
 const desc=o.status==='ready'?(canCollect(o)?'Show your token at the counter. Confirm only after receiving your food.':'Your food is ready. Collect during canteen hours at or after your reserved pickup time.'):o.status==='preparing'?'Your food is being prepared. Stay nearby for pickup.':o.status==='waiting'?(ahead===0?'You are next in the queue.':ahead+' order'+(ahead===1?'':'s')+' ahead of you.'): 'Your reserved pickup slot is '+dt(o.pickup)+'.';
 return '<section class="panel my-order student-token"><div class="token-top"><div><p class="eyebrow">Your pickup token</p><h3 class="student-token-number">'+o.token+'</h3><p class="small muted">'+esc(o.items.map(i=>i.qty+' × '+i.name).join(' · '))+'</p></div><div class="token-time">'+status(o.status)+'<span class="small muted">Estimated ready</span><strong>'+esc(etaLabel)+'</strong></div></div>'+timeline(o)+'<div class="token-progress" role="progressbar" aria-label="Preparation" aria-valuenow="'+progressValue(o)+'" aria-valuemin="0" aria-valuemax="100"><div style="width:'+progressValue(o)+'%"></div></div><p class="token-description">'+esc(desc)+'</p>'+(o.pickupNeedsConfirmation?'<div class="notice pickup-notice">This older pickup was not verified. If you have already received the food, confirm it here.</div>':'')+reminderCard(o)+'<div class="row wrap" style="margin-top:15px">'+(o.status==='ready'?'<button class="btn" data-collect="'+o.number+'" '+(!canCollect(o)?'disabled':'')+'>Confirm pickup</button>'+(!canCollect(o)?'<span class="small muted">Collect during service hours and at or after your pickup slot.</span>':''):'')+'<button class="btn outline smallbtn" data-receipt="'+o.number+'">View receipt</button>'+(['waiting','scheduled'].includes(o.status)&&o.paymentStatus==='Unpaid'?'<button class="btn ghost smallbtn" data-cancel="'+o.number+'">Cancel order</button>':'')+'</div></section>'
}
function queueLive(){
 const prep=preparing(),cur=prep[0],r=ready(),wait=waiting(),done=collected(),sched=scheduled(),my=myOrders().filter(active).sort((a,b)=>({ready:0,preparing:1,waiting:2,scheduled:3}[a.status]-{ready:0,preparing:1,waiting:2,scheduled:3}[b.status])||a.number-b.number);
 const everyToken=[...allTokens()].sort(queueOrder),activeTokens=everyToken.filter(active),finalTokens=everyToken.filter(o=>!active(o)),meta=globalSequence();
 return '<div class="queue-status-bar">'+canteenBadge()+'<div class="shared-queue-actions">'+sharedConnection()+(REMOTE?'<button class="btn outline smallbtn" data-action="sync-queue">Refresh</button>':'')+'</div></div>'+sequenceStrip()+'<div class="queue-grid queue-grid-four"><div class="panel queue-box preparing-box"><span class="small muted">Now preparing</span><div class="number">'+(cur?cur.token:'—')+'</div><span class="small muted">'+prep.length+' preparing in the canteen</span></div><div class="panel queue-box ready-box"><span class="small muted">Ready to collect</span><div class="number ready">'+(r.length?r[0].token:'—')+'</div><span class="small muted">'+r.length+' token'+(r.length===1?'':'s')+' awaiting pickup</span></div><div class="panel queue-box"><span class="small muted">Waiting list</span><div class="number">'+wait.length+'</div><span class="small muted">'+(wait.length?'Queued for the kitchen':'No waiting tokens')+'</span></div><div class="panel queue-box"><span class="small muted">Pre-booked</span><div class="number">'+sched.length+'</div><span class="small muted">Reserved pickup slots</span></div></div><div class="queue-section-head"><div><h3>Shared canteen queue</h3><p class="small">All student accounts · one continuous token sequence</p></div><span class="small muted">'+activeTokens.length+' active</span></div><section class="panel shared-token-panel"><div class="shared-token-labels"><span>Token / estimated pickup</span><span>Status</span></div><div class="queue-list shared-token-list">'+(activeTokens.length?activeTokens.map(queueLine).join(''):'<p class="small muted">No active tokens in the canteen right now.</p>')+'</div></section><div class="queue-section-head"><h3>Your active bookings</h3><span class="small muted">'+my.length+' active</span></div>'+(my.length?my.map(personalToken).join(''):'<div class="panel empty queue-empty"><h3>No active bookings</h3><p>Place an order and your token, estimated wait and pickup reminder will appear here.</p><a href="#menu" class="btn" data-action="go-menu">Browse today’s menu</a></div>')+'<div class="queue-section-head"><div><h3>Recently collected / cancelled</h3><p class="small">Finalized tokens are never reused.</p></div><span class="small muted">'+finalTokens.length+' finalized</span></div><section class="panel shared-token-panel"><div class="queue-list shared-token-list">'+(finalTokens.length?finalTokens.slice().reverse().slice(0,20).map(queueLine).join(''):'<p class="small muted">No finalized tokens yet.</p>')+'</div></section>'
}
function queuePage(){return '<main class="container">'+heading('MIT Canteen','Live order queue','Follow every active token in the same canteen-wide queue. Your own booking is highlighted.')+'<div id="queue-live">'+queueLive()+'</div><p class="small muted queue-footnote">Waiting times are estimates; the kitchen marks orders preparing and ready. Pickup is available only during collection hours. In-app reminders work while this website is open.</p></main>'}

function reviewsPage(){let items=myOrders().filter(o=>o.status==='collected'&&o.collectionConfirmedAt).flatMap(o=>o.items.map(i=>({o,i,r:o.itemReviews?.[i.id]})));return '<main class="container">'+heading('Your feedback','Food reviews','Rate and review each food item after collecting your order.')+(items.length?'<div class="review-grid">'+items.map(({o,i,r})=>'<article class="panel review-card"><img src="assets/'+esc(i.image||i.id+'.webp')+'" alt="'+esc(i.name)+'"><div><div class="small muted">'+o.token+' · '+dt(o.completed||o.created)+'</div><h3>'+esc(i.name)+'</h3>'+(r?'<div class="rating">'+('★'.repeat(r.rating))+' '+r.rating+'/5</div><p>'+esc(r.comment||'No written comment.')+'</p>':'<p class="small">How was it?</p>')+'<button class="btn '+(r?'outline ':'')+'smallbtn" data-review="'+o.number+'" data-review-item="'+esc(i.id)+'">'+(r?'Edit review':'Write a review')+'</button></div></article>').join('')+'</div>':empty('No collected items yet','Collect an order first, then you can review each food item.','Browse menu'))+'</main>'}
let productModal=null;
function nutritionValue(v,suffix=''){return v!==undefined&&v!==null&&v!==''?esc(v)+suffix:'Not provided'}
function productReviews(){let m=db.menu.find(x=>x.id===productModal);if(!m)return '';let rs=itemReviews(m.id),eligible=myOrders().filter(o=>o.status==='collected'&&o.collectionConfirmedAt&&o.items.some(i=>i.id===m.id));const nutritionProvided=[m.protein,m.carbohydrates,m.fat,m.servingSize].some(v=>v!==undefined&&v!==null&&v!=='');return '<div class="review-modal" role="dialog" aria-modal="true" aria-label="Product nutrition and reviews"><div class="panel product-modal"><div class="row between"><h3>'+esc(m.name)+' reviews</h3><button class="close-modal" data-action="close-product" aria-label="Close">×</button></div><section class="nutrition-panel"><h4>Nutritional information</h4><div class="nutrition-grid"><div><strong>'+fallbackCalories(m)+' kcal est.</strong><span>Calories</span></div><div><strong>'+nutritionValue(m.protein,' g')+'</strong><span>Protein</span></div><div><strong>'+nutritionValue(m.carbohydrates,' g')+'</strong><span>Carbohydrates</span></div><div><strong>'+nutritionValue(m.fat,' g')+'</strong><span>Fat</span></div><div><strong>'+nutritionValue(m.servingSize)+'</strong><span>Serving size</span></div></div>'+(!nutritionProvided?'<p class="small">Other nutrition fields have not been provided.</p>':'')+'</section><h4>Reviews</h4><p class="small muted">'+(rs.length?'★ '+rating(m)+' · '+rs.length+' student review'+(rs.length===1?'':'s'):'No reviews yet')+'</p><div class="review-feed">'+rs.map(r=>'<div class="review-entry"><div class="row between"><strong>'+esc(r.name.split(' ')[0])+'</strong><span class="rating">'+('★'.repeat(r.rating))+'</span></div><p>'+esc(r.comment||'No written comment.')+'</p><p class="small muted">'+dt(r.created)+'</p></div>').join('')+'</div>'+(eligible.length?'<button class="btn full" data-review="'+eligible[0].number+'" data-review-item="'+m.id+'">'+(eligible[0].itemReviews?.[m.id]?'Edit your review':'Write a review')+'</button>':'<p class="notice">Order and collect this item to write a verified review.</p>')+'</div></div>'}

function orderHistoryPage(){let orders=myOrders();return '<main class="container">'+heading('Your bookings','Order history','Track active orders and view all previous receipts.')+(orders.length?'<div class="orders-list">'+orders.map(o=>'<article class="panel order-card"><div><div class="row wrap"><span class="eyebrow">'+o.token+'</span>'+status(o.status)+'</div><h3>'+esc(o.items.map(i=>i.qty+' × '+i.name).join(' · '))+'</h3><p class="small">'+dt(o.created)+' · '+esc(o.bill)+' · '+money(o.total)+'</p><p class="small">'+esc(o.paymentStatus)+(o.pickup?' · Pickup '+clock(o.pickup):'')+'</p>'+(o.review?'<p class="small gold" style="margin-top:6px">'+('★'.repeat(o.review.rating))+' '+esc(o.review.comment)+'</p>':'')+'</div><div class="row wrap order-acts" style="justify-content:end"><button class="btn outline smallbtn" data-receipt="'+o.number+'">Receipt</button>'+(active(o)?'<button class="btn outline smallbtn" data-route="queue">Track</button>':'<button class="btn outline smallbtn" data-reorder="'+o.number+'">Reorder</button>')+(o.status==='collected'?'<button class="btn smallbtn" data-route="reviews">Review items</button>':'')+'</div></article>').join('')+'</div>':empty('No bookings yet','Once you place an order, it will appear here.'))+'</main>'}
function getOrder(n){return myOrders().find(o=>o.number===Number(n))}
function receiptPage(){let o=getOrder(selectedOrder);if(!o)return orderHistoryPage();return '<main class="container"><div class="receipt-wrap"><div class="confirmation"><div class="done-icon">✓</div><h2>Order placed successfully</h2><p>Your items are reserved. Keep this receipt and show your token at the pickup counter.</p></div><article class="receipt" id="receipt"><div class="receipt-header"><div class="eyebrow" style="color:#875409">MIT Campus Bite</div><h2>Order receipt</h2><p>Student pickup token</p><div class="token">'+o.token+'</div><p>'+statusName[o.status]+'</p></div><div class="receipt-details">'+[['Bill number',o.bill],['Token number',o.token],['Student name',o.student],['Roll number',o.roll],['Order date & time (IST)',dt(o.created)],['Order type',o.pickup?'Pre-booked':'Order now'],['Pickup',o.pickup?dt(o.pickup)+' (slot)':'Join live queue'],['Payment method',o.paymentMethod],['Payment status',o.paymentStatus],['Order status',statusName[o.status]]].map(([l,v])=>'<div><p class="small">'+l+'</p><strong>'+esc(v)+'</strong></div>').join('')+'</div><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>'+o.items.map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+i.qty+'</td><td>'+money(i.price)+'</td><td>'+money(i.price*i.qty)+'</td></tr>').join('')+'</tbody></table>'+ (o.discount?'<div class="summary-line receipt-subtotal"><span>Subtotal</span><strong>'+money(o.subtotal)+'</strong></div>'+discountSummary({discount:o.discount,bundles:o.offerDetails?.bundles||[],specials:o.offerDetails?.specials||[]},true):'')+'<div class="row between receipt-total"><span>Total amount</span><span>'+money(o.total)+'</span></div>'+(o.notes?'<p class="small" style="padding-top:12px">Special instructions: '+esc(o.notes)+'</p>':'')+'<p class="small" style="padding-top:17px;text-align:center">Thank you! Please collect your order with this token.</p>'+(o.paymentMethod.includes('simulated')?'<p class="small" style="text-align:center">Demo payment only — no money transferred.</p>':'')+'</article><div class="receipt-actions"><button class="btn outline" data-action="print">Print receipt</button><button class="btn" data-route="queue">Track my token</button><button class="btn outline" data-action="go-menu">View menu</button></div></div></main>'}

const eguiNumberWords={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
function eguiDraftTotal(){return [...eguiDraft].reduce((sum,[id,qty])=>sum+(findFood(id)?.price||0)*qty,0)}
function eguiDraftText(){const items=[...eguiDraft].map(([id,qty])=>{const m=findFood(id);return m?'<li>'+qty+' × '+esc(m.name)+' · '+money(m.price*qty)+'</li>':''}).join('');return items?'<ul class="egui-order-list">'+items+'</ul><strong>Total: '+money(eguiDraftTotal())+'</strong>':''}
function eguiAddText(text,replace=false){
 const lower=text.toLowerCase();
 let found=false;
 for(const m of db.menu){
  const name=m.name.toLowerCase(),plural=name.endsWith('s')?name:name+'s';
  let index=lower.indexOf(name),matched=name;
  if(index<0){index=lower.indexOf(plural);matched=plural}
  if(index<0)continue;
  found=true;const prefix=lower.slice(Math.max(0,index-18),index).trim(),tokens=prefix.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*$/);
  const qty=tokens?(eguiNumberWords[tokens[1]]||Number(tokens[1])||1):1;
  eguiDraft.set(m.id,replace?qty:(eguiDraft.get(m.id)||0)+qty);
 }
 return found;
}
function eguiReply(text){
 eguiMessages.push({from:'student',text});
 const lower=text.toLowerCase();
 if(/^(yes|confirm|place( my)? order|book( it)?|yes confirm)/.test(lower)&&eguiDraft.size&&eguiAwaitConfirm){eguiConfirmOrder();return}
 if(/cancel (my )?order|cancel booking/.test(lower)){eguiMessages.push({from:'egui',text:'Please tell me if you want to cancel an upcoming order or cancel the items in this chat. For an existing booking, open Orders or ask me for your current token and use the existing cancel control.'});eguiRenderChat();return}
 if(/track|where is|status|ready|token|how long|current order/.test(lower)){const activeOrders=myOrders().filter(o=>active(o));if(!activeOrders.length){eguiMessages.push({from:'egui',text:'I could not find an active order for you right now.'})}else{eguiMessages.push({from:'egui',text:activeOrders.map(o=>'Token '+o.token+' · '+(statusName[o.status]||o.status)+' · '+money(o.total)+(o.items?.length?' · '+o.items.map(i=>i.qty+' × '+i.name).join(', '):'')).join('<br>')})}eguiRenderChat();return}
 if(/remove (.+)|remove from/.test(lower)){const phrase=lower.replace(/^remove\s*/,'').replace(/\s+from( my)? order$/,'');const m=db.menu.find(x=>lower.includes(x.name.toLowerCase()));if(m&&eguiDraft.has(m.id)){eguiDraft.delete(m.id);eguiMessages.push({from:'egui',text:m.name+' removed from your chat order.'})}else eguiMessages.push({from:'egui',text:'I could not find that item in your current chat order.'});eguiRenderChat();return}
 if(/change .+ quantity|change (.+) to/.test(lower)){eguiAddText(lower,true);eguiMessages.push({from:'egui',text:'I updated the quantities in your chat order.'});eguiAwaitConfirm=eguiDraft.size>0;eguiRenderChat();return}
 if(/add|order|i want|i would like/.test(lower)&&eguiAddText(text)){eguiMessages.push({from:'egui',text:'Added to my notepad:<br>'+eguiDraftText()+'<br>Say “confirm” when you want me to place this order.'});eguiAwaitConfirm=true;eguiRenderChat();return}
 if(/under ₹?(\d+)/.test(lower)||/budget/.test(lower)){const match=lower.match(/under ₹?(\d+)/),budget=match?Number(match[1]):50,items=db.menu.filter(m=>m.stock>0&&m.price<=budget).sort((a,b)=>a.price-b.price).slice(0,6);eguiMessages.push({from:'egui',text:'Here are available choices under '+money(budget)+':',cards:items});eguiRenderChat();return}
 if(/special/.test(lower)){const items=dailySpecials().map(x=>x.m).filter(m=>m.stock>0).slice(0,6);eguiMessages.push({from:'egui',text:'Today’s specials:',cards:items});eguiRenderChat();return}
 if(/combo/.test(lower)){eguiMessages.push({from:'egui',text:'Here are combo offers available now:',cards:comboCatalog().slice(0,6).flatMap(c=>c.items).filter((m,i,a)=>a.findIndex(x=>x.id===m.id)===i)});eguiRenderChat();return}
 if(/available|what can i eat|recommend|hungry|craving|vegetarian|sweet|snack/.test(lower)){let items=db.menu.filter(m=>m.stock>0);if(/vegetarian|snack/.test(lower))items=items.filter(m=>['Snacks','Breakfast'].includes(m.category)||/veg|idli|dosa|vada|pongal|puff|roll|samosa/.test(m.name.toLowerCase()));if(/sweet|dessert/.test(lower))items=items.filter(m=>['Ice Creams & Desserts','Snacks'].includes(m.category)||/cake|bun|kulfi/.test(m.name.toLowerCase()));items=items.slice(0,6);eguiMessages.push({from:'egui',text:'Try one of these available options:',cards:items});eguiRenderChat();return}
 if(/place order|help me place|confirm/.test(lower)&&eguiDraft.size){eguiAwaitConfirm=true;eguiMessages.push({from:'egui',text:'Your chat order:<br>'+eguiDraftText()+'<br>Payment is Pay at Canteen. Say “confirm” to place it.'});eguiRenderChat();return}
 eguiMessages.push({from:'egui',text:'I’m not sure I caught that. Could you clarify—for example, “add two dosas”, “show specials”, “what is under ₹50”, or “track my order”?'});eguiRenderChat();
}

function eguiConfirmOrder(){
 if(!eguiDraft.size||eguiTyping||remoteBusy)return;
 const items=[...eguiDraft].map(([id,qty])=>({id,qty}));
 const invalid=items.find(i=>{const m=findFood(i.id);return !m||m.stock<i.qty});
 if(invalid){const m=findFood(invalid.id);eguiMessages.push({from:'egui',text:m?m.name+' only has '+m.stock+' available. Please adjust the quantity.':'An item is no longer available.'});eguiRenderChat();return}
 eguiTyping=true;eguiMessages.push({from:'egui',text:'Placing your Pay at Canteen order…'});eguiRenderChat();eguiRequestId=eguiRequestId||crypto.randomUUID();
 remoteDo('chat-book',{items,expectedTotal:eguiDraftTotal(),requestId:eguiRequestId},result=>{
  const total=eguiDraftTotal();eguiTyping=false;eguiMessages=eguiMessages.filter(m=>m.text!=='Placing your Pay at Canteen order…');eguiMessages.push({from:'egui',text:'Your order has been placed successfully! 🎉<div class="egui-token">Token '+esc(result.token)+'</div>Payment of '+money(total)+' is pending until pickup at the canteen counter.'});eguiDraft=new Map();eguiAwaitConfirm=false;eguiRequestId=null;eguiRenderChat();
 });
}
function eguiCards(cards=[]){return cards.length?'<div class="egui-cards">'+cards.filter(m=>m&&m.stock>0).slice(0,6).map(m=>'<article class="egui-card"><img src="assets/'+esc(m.image)+'" alt="'+esc(m.name)+'"><div><strong>'+esc(m.name)+'</strong><span>'+money(m.price)+(m.calories?' · '+m.calories+' kcal est.':'')+'</span><button data-egui-add="'+esc(m.id)+'">Add to order</button></div></article>').join('')+'</div>':''}
function eguiPlainText(html){const el=document.createElement('div');el.innerHTML=String(html||'').replace(/<br\s*\/?>/gi,'. ').replace(/<[^>]*>/g,' ');return (el.textContent||'').replace(/\s+/g,' ').trim()}
function eguiSpeak(text){
 if(!eguiVoiceEnabled||typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined')return;
 const spoken=eguiPlainText(text);if(!spoken||spoken===eguiLastSpoken)return;
 eguiLastSpoken=spoken;speechSynthesis.cancel();
 const utterance=new SpeechSynthesisUtterance(spoken);utterance.lang='en-IN';utterance.rate=.95;utterance.pitch=1;speechSynthesis.speak(utterance);
}
function eguiRenderChat(){const pane=document.getElementById('egui-chat-messages');if(!pane)return;pane.innerHTML=eguiMessages.map(m=>'<div class="egui-message '+m.from+'">'+(m.from==='egui'?'<b>EGUI</b>':'')+'<div>'+m.text+(m.cards?eguiCards(m.cards):'')+'</div></div>').join('')+(eguiTyping?'<div class="egui-message egui typing"><b>EGUI</b><div><span></span><span></span><span></span></div></div>':'');pane.scrollTop=pane.scrollHeight;
 const last=[...eguiMessages].reverse().find(m=>m.from==='egui');if(last)eguiSpeak(last.text);
}
function eguiStartListening(){
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Recognition){toast('Voice input is not supported by this browser. Please use Chrome or Edge.');return}
 if(eguiListening){eguiRecognition?.stop();return}
 eguiRecognition=new Recognition();eguiRecognition.lang='en-IN';eguiRecognition.interimResults=true;eguiRecognition.continuous=false;
 eguiRecognition.onstart=()=>{eguiListening=true;const mic=document.getElementById('egui-mic');if(mic){mic.classList.add('listening');mic.textContent='●'}};
 eguiRecognition.onend=()=>{eguiListening=false;const mic=document.getElementById('egui-mic');if(mic){mic.classList.remove('listening');mic.textContent='🎙'}};
 eguiRecognition.onerror=e=>{eguiListening=false;toast(e.error==='not-allowed'?'Microphone permission was denied.':'Voice input could not start. Please try again.')};
 eguiRecognition.onresult=e=>{
  let transcript='',final=false;
  for(let i=e.resultIndex;i<e.results.length;i++){transcript+=e.results[i][0].transcript;if(e.results[i].isFinal)final=true}
  const input=document.getElementById('egui-input');if(input)input.value=transcript;
  if(final&&transcript.trim()){if(input)input.value='';eguiReply(transcript.trim())}
 };
 eguiRecognition.start();
}
function eguiChat(){if(!eguiOpen)return '';return '<section class="egui-window" aria-label="EGUI chat"><header><div><strong>EGUI</strong><span>Your MIT Canteen Buddy</span></div><div class="egui-header-actions"><button id="egui-voice-toggle" aria-label="Toggle voice output" title="Toggle voice output">'+(eguiVoiceEnabled?'🔊':'🔇')+'</button><button id="egui-close" aria-label="Close EGUI">×</button></div></header><div class="egui-quick"><button data-egui-quick="Recommend something for me.">Recommend</button><button data-egui-quick="What is available today?">Available</button><button data-egui-quick="Show today\'s specials.">Specials</button><button data-egui-quick="Show combo offers.">Combos</button><button data-egui-quick="Help me place an order.">Place order</button></div><div id="egui-chat-messages" class="egui-messages"></div><form id="egui-form" class="egui-form"><button id="egui-mic" type="button" aria-label="Speak to EGUI" title="Speak to EGUI">🎙</button><input id="egui-input" aria-label="Message EGUI" autocomplete="off" placeholder="Ask EGUI anything…"><button type="submit">Send</button></form></section>'}

function chatMessages(chat){return (chat?.messages||[]).map(m=>'<div class="order-chat-message '+esc(m.from)+'"><small>'+ (m.from==='admin'?'Canteen':'You')+' · '+(m.created?dt(m.created):'')+'</small><p>'+esc(m.text)+'</p></div>').join('')||'<p class="small muted">No messages yet.</p>'}
function studentOrderChat(){
 const readyOrders=myOrders().filter(o=>active(o)&&o.status==='ready');
 if(!readyOrders.length)return '';
 const selected=readyOrders.find(o=>o.number===orderChatNumber)||readyOrders[0];orderChatNumber=selected.number;
 const chat=db.chats?.[selected.number]||{messages:[]};
 return '<div class="order-chat-launcher '+(orderChatOpen?'open':'')+'"><button id="order-chat-toggle" aria-label="Open order chat">💬 <span>Canteen chat</span></button>'+ (orderChatOpen?'<section class="order-chat-window"><header><div><strong>'+esc(selected.token)+'</strong><span>Canteen chat</span></div><button id="order-chat-close" aria-label="Close chat">×</button></header><div class="order-chat-selector">'+readyOrders.map(o=>'<button data-order-chat="'+o.number+'" class="'+(o.number===selected.number?'active':'')+'">'+esc(o.token)+'</button>').join('')+'</div><div class="order-chat-history">'+chatMessages(chat)+(chat.expectedPickup?'<p class="chat-expectation">Expected pickup: '+esc(chat.expectedPickup)+'</p>':'')+'</div><div class="order-chat-quick"><button data-chat-reply="I’ll be there in 5 minutes." data-order-chat-send="'+selected.number+'">In 5 min</button><button data-chat-reply="I’ll be there in 10 minutes." data-order-chat-send="'+selected.number+'">In 10 min</button><button data-chat-reply="I’m on my way." data-order-chat-send="'+selected.number+'">On my way</button></div><form id="student-chat-form" data-number="'+selected.number+'" class="order-chat-form"><input name="text" maxlength="1000" required placeholder="Write a message…"><input name="expectedPickup" maxlength="100" placeholder="Expected pickup time (optional)"><button type="submit">Send</button></form></section>':'')+'</div>';
}
function reviewModal(){let order=getOrder(reviewOrder),item=order?.items.find(i=>i.id===reviewItem);if(!item)return '';return '<div class="review-modal" role="dialog" aria-modal="true" aria-label="Review '+esc(item.name)+'"><div class="panel"><div class="row between"><h3>Review '+esc(item.name)+'</h3><button class="close-modal" data-action="close-review" aria-label="Close">×</button></div><p class="small">Share your experience with this food item.</p><div class="review-stars">'+[1,2,3,4,5].map(n=>'<button type="button" data-star="'+n+'" class="'+(n<=reviewRating?'selected':'')+'" aria-label="'+n+' stars">★</button>').join('')+'</div><form id="review-form"><label for="comment">Your review</label><textarea id="comment" maxlength="300" rows="4" placeholder="How did it taste?">'+esc(reviewText)+'</textarea><button class="btn full" style="margin-top:15px" type="submit" '+(!reviewRating?'disabled':'')+'>Submit review</button></form></div></div>'}
function orderActionModal(){let o=getOrder(pendingAction?.number);if(!o)return '';let pickup=pendingAction.type==='pickup';return '<div class="review-modal" role="dialog" aria-modal="true" aria-label="'+(pickup?'Confirm pickup':'Cancel order')+'"><div class="panel confirmation-modal"><div class="row between"><h3>'+(pickup?'Have you collected '+o.token+'?':'Cancel '+o.token+'?')+'</h3><button class="close-modal" data-action="close-order-action" aria-label="Close">×</button></div><p>'+(pickup?'Confirm only after you have received your food at the counter. This will mark your order as collected.':'Your reserved food stock will be released and your booking will be cancelled.')+'</p><div class="row wrap"><button class="btn outline" data-action="close-order-action">'+(pickup?'Not yet':'Keep booking')+'</button><button class="btn" data-action="confirm-order-action">'+(pickup?'Yes, collected':'Cancel booking')+'</button></div></div></div>'}
function reviewThanksModal(){if(!reviewThanks)return '';return '<div class="review-modal review-thanks-modal" role="dialog" aria-modal="true" aria-label="Thank you for your feedback"><div class="panel review-thanks-panel"><div class="thanks-check" aria-hidden="true">✓</div><div class="thanks-stars" aria-hidden="true">'+ '★'.repeat(reviewThanks.rating)+'</div><h3>Thank you for your feedback!</h3><p>Your '+reviewThanks.rating+'-star rating and review for <strong>'+esc(reviewThanks.item)+'</strong> help improve the MIT Canteen experience.</p><button class="btn full" data-action="close-review-thanks">Done</button></div></div>'}
function render(){applyTheme();document.body.classList.toggle('auth-body',!user&&!adminMode);if(adminMode){app.innerHTML=adminView();return}if(!user){app.innerHTML=auth();return}app.innerHTML=header()+({home:home,menu:menuPage,cart:cartPage,queue:queuePage,history:orderHistoryPage,reviews:reviewsPage,receipt:receiptPage}[page]||home)()+footer()+(pendingAction?orderActionModal():reviewOrder?reviewModal():productModal?productReviews():reviewThanksModal())+(user&&!adminMode?'<div class="egui-launcher">'+eguiChat()+'<button id="egui-open" aria-label="Open EGUI">EGUI</button></div>'+studentOrderChat():'');if(eguiOpen)requestAnimationFrame(eguiRenderChat)}

function changeQty(id,delta){refresh();if(!user||![-1,1].includes(delta))return;let m=db.menu.find(x=>x.id===id),c={...cart()},n=(c[id]||0)+delta;if(!m)return;if(n>m.stock&&delta>0){toast('Only '+m.stock+' available.');return}if(n<=0)delete c[id];else c[id]=n;db.carts[user.roll]=c;reconcileBundles();let y=window.scrollY||0;update();try{window.scrollTo(0,y)}catch{}if(delta>0)toast(m.name+' added to cart')}
function cancelOrder(n){refresh();let o=getOrder(n);if(!o||!['waiting','scheduled'].includes(o.status)||o.paymentStatus!=='Unpaid'){toast('This order can no longer be cancelled.');return}o.status='cancelled';for(const i of o.items){let m=db.menu.find(x=>x.id===i.id);if(m)m.stock=Number(m.stock)+Number(i.qty)}advance(db);update();toast('Order cancelled. Stock has been released.')}
function handleClick(e){let b=e.target.closest?.('button, a[data-route], a[data-action]');if(!b||b.disabled)return;let d=b.dataset||{};
 if(d.adminChat){orderChatNumber=Number(d.adminChat);render();return}
 if(d.orderChat){orderChatNumber=Number(d.orderChat);render();return}
 if(d.chatReply){const number=Number(d.orderChatSend);if(REMOTE)remoteDo('chat-send',{number,text:d.chatReply,expectedPickup:''},()=>render(),'Message sent.');return}
 if(b.id==='order-chat-toggle'){orderChatOpen=!orderChatOpen;render();return}
 if(b.id==='order-chat-close'){orderChatOpen=false;render();return}
 if(d.eguiAdd){const m=findFood(d.eguiAdd);if(m){eguiDraft.set(m.id,(eguiDraft.get(m.id)||0)+1);eguiMessages.push({from:'egui',text:m.name+' added to your chat order.<br>'+eguiDraftText()+'<br>Say “confirm” to place it.'});eguiAwaitConfirm=true;eguiRenderChat()}return}
 if(d.eguiQuick){eguiReply(d.eguiQuick);return}
 if(b.id==='egui-close'){eguiOpen=false;render();return}
 if(b.id==='egui-open'){eguiOpen=true;render();requestAnimationFrame(eguiRenderChat);return}
 if(b.id==='egui-mic'){eguiStartListening();return}
 if(b.id==='egui-voice-toggle'){eguiVoiceEnabled=!eguiVoiceEnabled;if(!eguiVoiceEnabled&&typeof speechSynthesis!=='undefined')speechSynthesis.cancel();eguiLastSpoken='';render();requestAnimationFrame(eguiRenderChat);return}
 if(b.tagName==='A')e.preventDefault();
 if(REMOTE&&remoteHandleClick(d))return;
 if(adminMode){handleAdminClick(d);return}
 if(!user&&!['theme','switch-auth','admin-login','student-login'].includes(d.action)&&!d.route)return;

 if(d.route){route(d.route);return}
 if(d.homeCategory){category=d.homeCategory;search='';route('menu');return}
 if(d.combo){addCombo(d.combo);return}
 if(d.category){category=d.category;document.querySelectorAll('[data-category]').forEach(x=>{x.classList.toggle('active',x.dataset.category===category);x.setAttribute('aria-selected',String(x.dataset.category===category))});document.getElementById('food-grid').innerHTML=menuCards();return}
 if(d.qty){changeQty(d.qty,Number(d.delta));return}
 if(d.remove){refresh();if(!db.carts[user.roll])return;delete db.carts[user.roll][d.remove];reconcileBundles();update();toast('Item removed');return}
 if(d.receipt){selectedOrder=Number(d.receipt);route('receipt');return}
 if(d.cancel){refresh();let o=getOrder(d.cancel);if(!o||!['waiting','scheduled'].includes(o.status)||o.paymentStatus!=='Unpaid'){toast('This order can no longer be cancelled.');return}pendingAction={type:'cancel',number:o.number};render();return}
 if(d.reorder){refresh();let o=getOrder(d.reorder);if(!o)return;let c={...cart()},added=0;for(let i of o.items){let m=db.menu.find(x=>x.id===i.id);if(m&&m.stock){let a=Math.max(0,Math.min(i.qty,m.stock-(c[i.id]||0)));if(a){c[i.id]=(c[i.id]||0)+a;added+=a}}}db.carts[user.roll]=c;update();route('cart');toast(added?'Available items added at current prices.':'These items are unavailable.');return}
 if(d.collect){refresh();let o=getOrder(d.collect);if(!o||o.status!=='ready'){toast('This token is not ready for pickup.');return}pendingAction={type:'pickup',number:o.number};render();return}
 if(d.reminder){refresh();let o=getOrder(d.reminder);if(!o||!active(o))return;o.reminderEnabled=o.reminderEnabled===false;if(o.reminderEnabled){delete o.reminderSent;toast('Pickup reminder enabled.')}else toast('Pickup reminder turned off.');update();return}
 if(d.product){productModal=d.product;render();return}
 if(d.review){refresh();let o=getOrder(d.review),i=o?.items.find(x=>x.id===d.reviewItem);if(!o||o.status!=='collected'||!o.collectionConfirmedAt||!i){toast('Collect this item before reviewing.');return}reviewOrder=o.number;reviewItem=i.id;reviewRating=o.itemReviews?.[i.id]?.rating||0;reviewText=o.itemReviews?.[i.id]?.comment||'';productModal=null;render();return}
 if(d.star){reviewRating=Number(d.star);reviewText=document.getElementById('comment')?.value??reviewText;render();return}
 switch(d.action){
 case 'theme':theme=theme==='light'?'dark':'light';local.setItem('campusbite:theme',theme);applyTheme();document.querySelectorAll('.theme-btn').forEach(el=>{el.innerHTML='<span>'+(theme==='light'?'☾':'☀')+'</span><span class="theme-label">'+(theme==='light'?'Dark':'Light')+'</span>';el.setAttribute('aria-label',theme==='light'?'Switch to dark mode':'Switch to light mode')});break;
 case 'close-product':productModal=null;render();break;
 case 'close-order-action':pendingAction=null;render();break;
 case 'confirm-order-action':{const a=pendingAction;pendingAction=null;if(!a)return;refresh();let o=getOrder(a.number);if(a.type==='pickup'){if(!o||!markCollected(o)){render();toast('Pickup is not available yet. Check the collection hours and slot.');return}update();toast('Pickup confirmed! You can now review your food.');route('reviews')}else{cancelOrder(a.number);render()}break}
 case 'admin-login':authMode='admin';render();break;
 case 'student-login':authMode='login';render();break;
 case 'home-search-menu':search=homeSearch;category='All items';route('menu');break;
 case 'search-menu':search=document.getElementById('menu-search').value;document.getElementById('food-grid').innerHTML=menuCards();break;
 case 'clear-search':search='';category='All items';render();break;
 case 'switch-auth':authMode=authMode==='register'?'login':'register';render();break;
 case 'profile':profileOpen=!profileOpen;render();break;
 case 'logout':pendingAction=null;productModal=null;reviewItem=null;session.removeItem(SESSION);user=null;authMode='login';page='home';category='All items';search='';homeSearch='';reviewOrder=null;render();syncUrl(true);toast('Logged out');break;
 case 'go-menu':goMenu();break;
 case 'print':if(typeof window.print==='function')window.print();break;
 case 'close-review':reviewOrder=null;reviewItem=null;render();break;
 case 'close-review-thanks':reviewThanks=null;render();break;
 }
}
// Staff workspace. Local demo access only; never use these credentials for a production system.
let adminPage='overview',adminSearch='',adminFilter='All',adminEditing=null,adminSound=false,adminAudio=null,adminLastUpdated=0,adminElapsedRender=0,adminAlertKeys=new Set();
const adminNav=[['overview','Overview','◈'],['menu','Menu studio','▤'],['chat','Order chats','💬'],['spot','On-spot bookings','▣'],['pre','Pre-bookings','◷'],['pending','Pending orders','☷'],['sales','Today’s sales','▥'],['alerts','Ready alerts','♧'],['settings','Canteen timings','⚙']];
function adminAuth(){return '<div class="auth-shell"><div class="auth-visual">'+brand()+'<div><div class="eyebrow">MIT Canteen · Staff</div><h1>Kitchen desk</h1></div></div><div class="auth-form-side"><div class="auth-theme">'+themeButton()+'</div><div class="auth-card"><div class="eyebrow">Staff access</div><h2>Admin login</h2><p class="intro">Manage the menu, orders and daily sales.</p><form id="admin-login-form"><div class="field"><label for="admin-user">Username</label><input id="admin-user" name="username" autocomplete="username" required></div><div class="field"><label for="admin-password">Password</label><input id="admin-password" name="password" type="password" autocomplete="current-password" required></div><div class="auth-error" id="auth-error"></div><button class="btn full" type="submit">Sign in</button></form><div class="staff-login"><button class="btn outline full" data-action="student-login">Back to student login</button></div><p class="demo-note">Hackathon demo only. Admin credentials: admin / admin. Orders and menu updates are shared across devices. Use fictional student information.</p></div></div></div>'}
function loginAdmin(e){let f=new FormData(e.target);if(f.get('username')!=='admin'||f.get('password')!=='admin'){document.getElementById('auth-error').textContent='Incorrect admin username or password.';return}session.removeItem(SESSION);session.setItem('campusbite:admin','yes');user=null;adminMode=true;adminPage='overview';adminSearch='';adminFilter='All';db=read();render();toast('Welcome, admin.')}
function adminGo(p){if(!adminNav.some(n=>n[0]===p))return;adminPage=p;adminSearch='';adminFilter='All';adminEditing=null;render();scrollTop()}
const todayOrders=()=>db.orders.filter(o=>istDate(o.created)===istDate()&&o.status!=='cancelled');
const paid=o=>String(o.paymentStatus).startsWith('Paid');
const receivedToday=()=>db.orders.filter(o=>o.status!=='cancelled'&&paid(o)&&istDate(o.paidAt||o.completed||o.created)===istDate());
const pendingOrders=()=>db.orders.filter(active).sort((a,b)=>a.number-b.number);
function metric(label,value,sub,ic,go){return '<button data-admin="'+go+'" class="admin-metric panel"><div class="metric-line"><span>'+esc(label)+'</span><span class="metric-icon">'+ic+'</span></div><strong>'+esc(value)+'</strong><p>'+esc(sub)+'</p></button>'}
function adminHead(title,desc,action=''){return '<div class="admin-head"><div><h1>'+title+'</h1><p>'+desc+'</p></div>'+action+'</div>'}
function adminChatPage(){
 const chats=db.chats||{},entries=Object.entries(chats).map(([number,c])=>({number:Number(number),chat:c,order:db.orders.find(o=>o.number===Number(number))})).filter(x=>x.order);
 if(!entries.length)return adminHead('Order chats','Conversations linked to ready student orders.')+'<div class="panel admin-empty">No order chats yet.</div>';
 const selected=entries.find(x=>x.number===orderChatNumber)||entries[0];orderChatNumber=selected.number;
 return adminHead('Order chats','Private conversations linked to actual orders.')+'<div class="admin-chat-layout"><div class="admin-chat-list">'+entries.map(x=>'<button class="'+(x.number===selected.number?'active':'')+'" data-admin-chat="'+x.number+'"><strong>'+esc(x.order.token)+'</strong><span>'+esc(x.order.student||x.chat.roll||'')+'</span><small>'+ (x.chat.expectedPickup?'Pickup '+esc(x.chat.expectedPickup):x.order.status)+'</small></button>').join('')+'</div><section class="admin-chat-thread"><h3>'+esc(selected.order.token)+' · '+esc(selected.order.student||'')+'</h3><p class="small">Expected pickup: '+esc(selected.chat.expectedPickup||'Not provided')+'</p><div class="order-chat-history">'+chatMessages(selected.chat)+'</div><form id="admin-chat-form" data-number="'+selected.number+'" class="order-chat-form"><input name="text" maxlength="1000" required placeholder="Message student…"><button type="submit">Send</button></form></section></div>';
}
function adminView(){let pages={overview:adminOverview,menu:adminMenu,chat:adminChatPage,spot:()=>adminBookings('spot'),pre:()=>adminBookings('pre'),pending:()=>adminBookings('pending'),sales:adminSales,alerts:adminAlerts,settings:adminSettings};return '<header class="header admin-header"><div class="container">'+brand()+'<span class="staff-label">Staff workspace</span><div class="account-tools">'+themeButton()+'<button class="btn outline smallbtn" data-action="admin-logout">Log out</button></div></div></header><div class="admin-shell container"><aside class="admin-sidebar"><div class="admin-side-brand"><span class="admin-avatar">A</span><div><strong>Canteen admin</strong><p class="small">MIT Campus Bite</p></div></div><nav aria-label="Admin navigation">'+adminNav.map(([id,n,ic])=>'<button data-admin="'+id+'" class="'+(id===adminPage?'active':'')+'"><span aria-hidden="true">'+ic+'</span>'+n+(id==='pending'&&pendingOrders().length?'<b>'+pendingOrders().length+'</b>':'')+'</button>').join('')+'</nav><div class="side-hours">'+canteenBadge()+'</div></aside><main class="admin-main">'+pages[adminPage]()+'</main></div>'+(adminEditing!==null?adminEditModal():'')}
function orderCard(o){let next={waiting:['preparing','Start preparing'],scheduled:['preparing','Start preparing'],preparing:['ready','Mark ready'],ready:['collected','Mark collected']}[o.status];return '<article class="admin-order panel"><div class="row between"><strong class="order-token">'+esc(o.token)+'</strong>'+status(o.status)+'</div><div class="admin-order-person"><strong>'+esc(o.student)+'</strong><p>'+esc(o.roll)+' · '+esc(o.bill)+'</p></div><div class="order-items">'+o.items.map(i=>'<div class="row between"><span>'+i.qty+' × '+esc(i.name)+'</span><span>'+money(i.price*i.qty)+'</span></div>').join('')+'</div><p class="small">'+(o.pickup?'Pickup '+dt(o.pickup):'On-spot · '+dt(o.created))+'</p>'+ (o.status==='ready'?'<p class="small ready-elapsed">Ready · '+readyElapsed(o)+'</p>':'')+(o.notes?'<p class="small">Note: '+esc(o.notes)+'</p>':'')+'<div class="row between admin-order-total"><strong>'+money(o.total)+'</strong><span class="status '+(paid(o)?'collected':'unpaid')+'">'+esc(o.paymentStatus)+'</span></div><div class="row wrap">'+(next?'<button class="btn smallbtn" data-order="'+o.number+'" data-next="'+next[0]+'"' +(next[0]==='collected'&&!canCollect(o)?' disabled':'')+'>'+next[1]+'</button>':'')+(!paid(o)&&o.status!=='cancelled'?'<button class="btn outline smallbtn" data-pay="'+o.number+'">Record counter payment</button>':'')+(['waiting','scheduled'].includes(o.status)&&!paid(o)?'<button class="btn ghost smallbtn" data-next="cancelled" data-order="'+o.number+'">Cancel</button>':'')+'</div>'+(o.status==='ready'&&!canCollect(o)?'<p class="small muted">Pickup blocked outside the collection window.</p>':'')+'</article>'}
function orderGrid(arr){return arr.length?'<div class="admin-order-grid">'+arr.map(orderCard).join('')+'</div>':'<div class="panel admin-empty"><h3>No orders here</h3><p>New student bookings will appear in this list.</p></div>'}
function adminOverview(){let t=todayOrders(),r=receivedToday(),p=pendingOrders();return adminHead('Kitchen overview','Manage today’s service and keep the queue moving.','<button class="btn" data-action="admin-toggle">'+(db.canteenOpen?'Pause canteen':'Open canteen')+'</button>')+sequenceStrip()+'<section class="admin-hero"><div><div class="eyebrow">MIT Canteen</div><h2>'+ (isOpenNow()?'Service is open':'Service is closed')+'</h2><p>'+hoursText()+'</p><div class="row wrap"><button class="btn" data-admin="menu">Manage menu</button><button class="btn outline" data-admin="settings">Edit hours</button></div></div><img src="assets/hero-mit.webp" alt="MIT canteen breakfast"></section><div class="admin-metrics">'+metric('Pending tokens',p.length,'Waiting, preparing & scheduled','◷','pending')+metric('Ready to collect',ready().length,'Awaiting student pickup','✓','alerts')+metric('Today’s bookings',t.length,'On-spot & pre-booked','▤','spot')+metric('Payments received',money(r.reduce((a,o)=>a+o.total,0)),'Demo payment records','₹','sales')+'</div><div class="row between section-header"><h2>Kitchen queue</h2><button class="btn outline smallbtn" data-admin="pending">View all orders</button></div><div class="admin-lanes">'+[['Waiting',waiting()],['Preparing',preparing()],['Ready for pickup',ready()]].map(([n,arr])=>'<section class="panel lane"><div class="row between"><h3>'+n+'</h3><span class="queue-count">'+arr.length+'</span></div>'+ (arr.length?arr.slice(0,3).map(o=>'<div class="lane-order"><strong>'+o.token+'</strong><p>'+esc(o.items.map(i=>i.qty+' × '+i.name).join(', '))+'</p><button class="btn outline smallbtn" data-admin="pending">Manage</button></div>').join(''):'<p class="small muted lane-empty">No tokens</p>')+'</section>').join('')+'</div>'}
function adminSearchBar(options){return '<div class="admin-search-row"><input id="admin-search" type="search" aria-label="Search" placeholder="'+(adminPage==='menu'?'Search menu items…':'Search name, register number or token…')+'" value="'+esc(adminSearch)+'"><select id="admin-filter" aria-label="Filter">'+options.map(c=>'<option '+(c===adminFilter?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select><button class="btn outline" data-action="admin-clear">Clear</button></div>'}
function adminMenuResults(){let q=adminSearch.toLowerCase().trim(),arr=db.menu.filter(m=>(adminFilter==='All'||m.category===adminFilter||(adminFilter==='Sold out'&&!m.stock)||(adminFilter==='Offers'&&m.offer))&&(!q||(m.name+' '+m.category+' '+(m.offer||'')).toLowerCase().includes(q)));return '<p class="result-count">'+arr.length+' items</p><div class="admin-menu-grid">'+arr.map(m=>'<article class="panel admin-food"><img src="assets/'+esc(m.image)+'" alt="'+esc(m.name)+'"><div class="admin-food-body"><div class="row between"><h3>'+esc(m.name)+'</h3><span class="price">'+money(m.price)+'</span></div><p class="small">'+esc(m.category)+' · '+m.stock+' in stock</p><div class="row wrap">'+(db.signatureId===m.id?'<span class="status">Signature</span>':'')+(m.offer?'<span class="status">'+esc(m.offer)+'</span>':'')+'<span class="status '+(m.stock?'ready':'cancelled')+'">'+(m.stock?'Available':'Sold out')+'</span></div><div class="admin-food-actions"><button class="btn outline smallbtn" data-edit="'+esc(m.id)+'">Edit item</button><button class="btn outline smallbtn" data-stock="'+esc(m.id)+'">'+(m.stock?'Sold out':'Restock')+'</button><button class="btn outline smallbtn remove-menu" data-remove-menu="'+esc(m.id)+'">Remove</button><button class="star-toggle '+(db.signatureId===m.id?'selected':'')+'" data-signature="'+esc(m.id)+'" aria-label="Toggle signature dish" title="Toggle signature dish">'+(db.signatureId===m.id?'★':'☆')+'</button></div></div></article>').join('')+'</div>'+(arr.length?'':'<div class="panel admin-empty">No matching menu items.</div>')}
function adminMenu(){return adminHead('Menu studio','Update prices, stock, offers, combo packs and the signature dish.','<button class="btn" data-edit="new">+ Add menu item</button>')+'<div class="admin-metrics compact">'+metric('Menu items',db.menu.length,'Full catalogue','▤','menu')+metric('Available',db.menu.filter(m=>m.stock).length,'Ready to order','✓','menu')+metric('Active offers',db.menu.filter(m=>m.offer).length,'Visible to students','☆','menu')+'</div>'+adminSearchBar(['All',...categories.slice(1),...promoCategories,'Sold out','Offers'])+'<div id="admin-results">'+adminMenuResults()+'</div>'}
function adminEditModal(){let m=db.menu.find(x=>x.id===adminEditing)||{},images=initialMenu.map(x=>[x.image,x.name]);return '<div class="review-modal" role="dialog" aria-modal="true" aria-label="Edit food item"><div class="panel admin-edit-modal"><div class="row between"><h3>'+(m.id?'Edit '+esc(m.name):'Add a food item')+'</h3><button class="close-modal" data-action="admin-close-edit" aria-label="Close">×</button></div><form id="admin-food-form" class="admin-form"><div class="field wide"><label>Item name</label><input name="name" required maxlength="70" value="'+esc(m.name||'')+'"></div><div class="field"><label>Category</label><select name="category">'+[...categories.slice(1),...promoCategories].map(c=>'<option '+(m.category===c?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select></div><div class="field"><label>Price (₹)</label><input name="price" type="number" min="1" max="9999" step="0.5" required value="'+(m.price||'')+'"></div><div class="field"><label>Available stock</label><input name="stock" type="number" min="0" max="9999" step="1" required value="'+(m.stock??20)+'"></div><div class="field"><label>Prep minutes</label><input name="prep" type="number" min="1" max="120" step="1" required value="'+(m.prep||5)+'"></div><div class="field wide"><label>Food photo</label><select name="image">'+images.map(([id,n])=>'<option value="'+esc(id)+'" '+(m.image===id?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></div><div class="field wide"><label>Description / combo contents</label><textarea name="description" rows="2" maxlength="200">'+esc(m.description||'')+'</textarea></div><div class="field wide nutrition-admin-heading"><strong>Nutritional information (optional)</strong><p class="small">Enter values supplied by an administrator or verified source. Leave blank if unavailable.</p></div><div class="field"><label>Calories (kcal)</label><input name="calories" type="number" min="0" max="5000" step="0.1" value="'+esc(m.calories??'')+'"></div><div class="field"><label>Protein (g)</label><input name="protein" type="number" min="0" max="500" step="0.1" value="'+esc(m.protein??'')+'"></div><div class="field"><label>Carbohydrates (g)</label><input name="carbohydrates" type="number" min="0" max="500" step="0.1" value="'+esc(m.carbohydrates??'')+'"></div><div class="field"><label>Fat (g)</label><input name="fat" type="number" min="0" max="500" step="0.1" value="'+esc(m.fat??'')+'"></div><div class="field wide"><label>Serving size</label><input name="servingSize" maxlength="60" placeholder="e.g. 1 plate (250 g)" value="'+esc(m.servingSize||'')+'"></div><div class="field wide"><label>Special offer label (optional)</label><input name="offer" maxlength="60" placeholder="e.g. Lunch special · ₹10 off" value="'+esc(m.offer||'')+'"><p class="small">Set the final discounted price above. Clear this label to remove the offer.</p></div><label class="choice wide"><input type="checkbox" name="signature" value="yes" '+(m.id&&db.signatureId===m.id?'checked':'')+'> Feature as signature dish</label><button class="btn wide" type="submit">Save and publish</button></form></div></div>'}
function adminBookingResults(){let q=adminSearch.toLowerCase().trim(),arr=db.orders.filter(o=>(adminPage==='pending'?active(o):adminPage==='pre'?!!o.pickup:!o.pickup)&&(adminFilter==='All'||statusName[o.status]===adminFilter)&&(!q||(o.student+' '+o.roll+' '+o.token+' '+o.bill+' '+o.items.map(i=>i.name).join(' ')).toLowerCase().includes(q))).sort((a,b)=>a.number-b.number);return '<p class="result-count">'+arr.length+' booking'+(arr.length===1?'':'s')+'</p>'+orderGrid(arr)}
function adminBookings(type){let title={spot:'On-spot bookings',pre:'Pre-bookings',pending:'Pending orders'}[type];return adminHead(title,type==='pending'?'All active tokens, including pending pickups.':'Student orders, register numbers, bills and food status.')+(type==='pending'?sequenceStrip():'')+'<div class="admin-page-tabs">'+[['spot','On-spot'],['pre','Pre-booking'],['pending','All pending']].map(([p,n])=>'<button class="btn '+(p===type?'':'outline')+'" data-admin="'+p+'">'+n+'</button>').join('')+'</div>'+adminSearchBar(['All',...Object.values(statusName)])+'<div id="admin-results">'+adminBookingResults()+'</div>'}
function adminSales(){let orders=todayOrders(),received=receivedToday(),unpaid=orders.filter(o=>!paid(o)),by={};for(const o of orders){const gross=o.items.reduce((sum,i)=>sum+i.price*i.qty,0);let remainder=o.total;for(const [index,i] of o.items.entries()){const share=index===o.items.length-1?roundMoney(remainder):roundMoney(gross?o.total*i.price*i.qty/gross:0);remainder=roundMoney(remainder-share);let x=by[i.name]??={qty:0,total:0,paid:0};x.qty+=i.qty;x.total=roundMoney(x.total+share);if(paid(o))x.paid=roundMoney(x.paid+share)}}let rows=Object.entries(by).sort((a,b)=>b[1].total-a[1].total),max=Math.max(1,...rows.map(r=>r[1].total));return adminHead('Today’s sales','Daily payments and item-wise sales · '+istDate()+' (IST)')+'<div class="admin-metrics">'+metric('Amount received',money(received.reduce((s,o)=>s+o.total,0)),'Recorded payments (demo)','₹','sales')+metric('Unpaid bookings',money(unpaid.reduce((s,o)=>s+o.total,0)),'Payment outstanding','◷','sales')+metric('Order value',money(orders.reduce((s,o)=>s+o.total,0)),'Placed today, excluding cancelled','▤','sales')+metric('Items ordered',orders.reduce((s,o)=>s+o.items.reduce((n,i)=>n+i.qty,0),0),'Total food units','▥','sales')+'</div><section class="panel"><div class="section-header"><h2>Sales by meal · net of offers</h2></div>'+ (rows.length?'<div class="sales-list">'+rows.map(([n,x])=>'<div class="sales-row"><div><strong>'+esc(n)+'</strong><p class="small">'+x.qty+' ordered · '+money(x.paid)+' paid</p></div><div class="sales-track"><div style="width:'+x.total/max*100+'%"></div></div><strong>'+money(x.total)+'</strong></div>').join('')+'</div>':'<p>No sales recorded today. Orders will appear here after checkout.</p>')+'</section>'}
function adminAlerts(){let r=ready(),due=preparing().filter(o=>remainingMs(o)<=0),scheduled=db.orders.filter(o=>o.status==='scheduled'&&o.pickup-Date.now()<=REMINDER_LEAD_MS);return adminHead('Kitchen alerts','Ready orders and preparation reminders. Sound works while this tab is open.','<button class="btn" data-action="sound">'+(adminSound?'Test alarm':'Enable alarm')+'</button>')+'<section class="panel alert-summary"><h3>'+r.length+' ready for pickup</h3><p>'+r.map(o=>o.token+' · '+readyElapsed(o)).join('<br>')+'</p><p>'+due.length+' preparation estimates elapsed · '+scheduled.length+' scheduled pickups approaching</p></section><div class="section-header"><h2>Ready tokens</h2></div>'+orderGrid(r)+'<div class="section-header"><h2>Time to check the kitchen</h2></div>'+orderGrid([...due,...scheduled])}
function adminSettings(){let h=db.hours;return adminHead('Canteen timings','Define the student collection window in Indian Standard Time.')+'<div class="panel settings-preview"><div>'+canteenBadge()+'</div><button class="btn outline" data-action="admin-toggle">'+(db.canteenOpen?'Pause service':'Enable service')+'</button></div><form class="panel admin-form" id="admin-hours-form"><h3 class="wide">Daily service hours</h3><div class="field"><label>Opening time (IST)</label><input type="time" name="open" required value="'+h.open+'"></div><div class="field"><label>Closing time (IST)</label><input type="time" name="close" required value="'+h.close+'"></div><div class="field"><label>Slot duration</label><select name="interval">'+[15,30,60].map(n=>'<option value="'+n+'" '+(h.interval===n?'selected':'')+'>'+n+' minutes</option>').join('')+'</select></div><div class="field"><label>Bookings per slot</label><input type="number" name="capacity" min="1" max="100" required value="'+h.capacity+'"></div><p class="small wide">On-spot orders and collection are allowed only within these hours. Students may pre-book upcoming available slots. Existing orders are retained if hours change.</p><button type="submit" class="btn wide">Save collection hours</button></form>'}
function refreshAdminResults(){let el=document.getElementById('admin-results');if(el)el.innerHTML=adminPage==='menu'?adminMenuResults():adminBookingResults()}
function adminSave(message){write(db);adminLastUpdated=istMinutes();render();toast(message)}
function adminSubmit(e){if(!adminMode)return;let f=new FormData(e.target);db=read();if(e.target.id==='admin-hours-form'){let open=String(f.get('open')),close=String(f.get('close')),interval=Number(f.get('interval')),capacity=Number(f.get('capacity'));if(!/^\d\d:\d\d$/.test(open)||!/^\d\d:\d\d$/.test(close)||minsOf(close)-minsOf(open)<interval||![15,30,60].includes(interval)||!Number.isInteger(capacity)||capacity<1||capacity>100)return toast('Enter valid service hours and slot capacity.');db.hours={open,close,interval,capacity};adminSave('Collection hours updated.')}else if(e.target.id==='admin-food-form'){let name=String(f.get('name')).trim(),price=Number(f.get('price')),stock=Number(f.get('stock')),prep=Number(f.get('prep')),cat=String(f.get('category')),image=String(f.get('image'));if(!name||!Number.isFinite(price)||price<=0||price>9999||!Number.isInteger(stock)||stock<0||!Number.isInteger(prep)||prep<1||prep>120||![...categories.slice(1),...promoCategories].includes(cat)||!initialMenu.some(m=>m.image===image))return toast('Enter valid item details.');
 const nutritionFields=['calories','protein','carbohydrates','fat'],nutrition={};for(const field of nutritionFields){const raw=String(f.get(field)||'').trim();if(!raw){nutrition[field]=null;continue}const value=Number(raw);if(!Number.isFinite(value)||value<0||(field==='calories'?value>5000:value>500))return toast('Enter valid nutritional values.');nutrition[field]=roundMoney(value)}const servingSize=String(f.get('servingSize')||'').trim();
 let m=db.menu.find(i=>i.id===adminEditing);if(!m){m={id:'item-'+crypto.randomUUID()};db.menu.push(m)}Object.assign(m,{name,price,stock,prep,category:cat,image,description:String(f.get('description')||'').trim(),offer:String(f.get('offer')||'').trim(),...nutrition,servingSize:servingSize||null});if(f.get('signature')==='yes')db.signatureId=m.id;else if(db.signatureId===m.id)db.signatureId=null;adminEditing=null;adminSave('Menu updated for students.');}}
function playAlarm(){try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;adminAudio=adminAudio||new Audio();adminAudio.resume();for(let i=0;i<3;i++){const o=adminAudio.createOscillator(),g=adminAudio.createGain(),t=adminAudio.currentTime+i*.24;o.frequency.value=740+i*100;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.19);o.connect(g);g.connect(adminAudio.destination);o.start(t);o.stop(t+.2)}}catch{}}
function adminTick(){let prev=db.updated,now=Date.now();db=read();let alerts=[...ready().map(o=>['ready-'+o.number,o.token+' ready for pickup']),...preparing().filter(o=>remainingMs(o)<=0).map(o=>['due-'+o.number,'Check '+o.token+' — estimated preparation time elapsed']),...db.orders.filter(o=>o.status==='scheduled'&&o.pickup-Date.now()<=REMINDER_LEAD_MS).map(o=>['slot-'+o.number,o.token+' scheduled pickup approaching'])];for(const [key,msg] of alerts){if(!adminAlertKeys.has(key)){adminAlertKeys.add(key);if(adminSound)playAlarm();toast(msg)}}const elapsedDue=adminPage==='alerts'&&ready().length>0&&now-adminElapsedRender>=1000&&!pointerBusy&&!adminEditing&&!document.activeElement?.matches?.('input,textarea,select,button');if(elapsedDue){adminElapsedRender=now}if((prev!==db.updated||adminLastUpdated!==istMinutes()||elapsedDue)&&!pointerBusy&&!adminEditing&&!document.activeElement?.matches?.('input,textarea,select,button')){adminLastUpdated=istMinutes();render()}}
function handleAdminClick(d){if(d.route==='home'){adminGo('overview');return}if(d.admin){adminGo(d.admin);return}if(d.action==='theme'){theme=theme==='light'?'dark':'light';local.setItem('campusbite:theme',theme);render();return}if(d.action==='admin-logout'){session.removeItem('campusbite:admin');adminMode=false;adminEditing=null;authMode='login';page='home';render();toast('Logged out');return}db=read();if(d.edit){adminEditing=d.edit;render();return}if(d.action==='admin-close-edit'){adminEditing=null;render();return}if(d.action==='admin-clear'){adminSearch='';adminFilter='All';render();return}if(d.removeMenu){const m=db.menu.find(x=>x.id===d.removeMenu);if(!m)return;if(!confirm('Remove '+m.name+' from the menu? Students will no longer see or be able to add it.'))return;db.menu=db.menu.filter(x=>x.id!==d.removeMenu);for(const roll of Object.keys(db.carts||{})){if(db.carts[roll])delete db.carts[roll][d.removeMenu]}for(const roll of Object.keys(db.cartBundles||{})){db.cartBundles[roll]=(db.cartBundles[roll]||[]).filter(b=>!Array.isArray(b.ids)||!b.ids.includes(d.removeMenu))}if(db.signatureId===d.removeMenu)db.signatureId=null;adminSave('Menu item removed for students.');return}if(d.action==='admin-toggle'){db.canteenOpen=!db.canteenOpen;adminSave(db.canteenOpen?'Service enabled.':'Service paused.');return}if(d.action==='sound'){adminSound=true;playAlarm();render();toast('Kitchen alarm enabled.');return}let m=db.menu.find(i=>i.id===(d.stock||d.signature));if(m){if(d.stock){if(m.stock){m.lastStock=m.stock;m.stock=0}else m.stock=m.lastStock||20;adminSave('Availability updated.')}else{db.signatureId=db.signatureId===m.id?null:m.id;adminSave('Signature dish updated.')}return}let o=db.orders.find(x=>x.number===Number(d.order||d.pay));if(!o)return;if(d.pay&&!paid(o)&&o.status!=='cancelled'){o.paymentStatus='Paid at counter (demo)';o.paidAt=Date.now();adminSave('Payment recorded.');return}let n=d.next;if(n==='preparing'&&['waiting','scheduled'].includes(o.status)){if(!isOpenNow())return toast('Enable service during collection hours before preparing.');if(o.pickup&&Date.now()<o.pickup-duration(o))return toast('This pre-booking is not due yet.');o.status=n;o.started=Date.now()}else if(n==='ready'&&o.status==='preparing'){o.status=n;o.readyAt=Date.now();adminAlertKeys.add('ready-'+o.number);playAlarm()}else if(n==='collected'&&o.status==='ready'){if(!canCollect(o))return toast('Pickup is outside the collection window.');o.status=n;o.completed=Date.now();o.collectionConfirmedAt=o.completed;o.collectionSource='admin';delete o.pickupNeedsConfirmation}else if(n==='cancelled'&&['waiting','scheduled'].includes(o.status)&&!paid(o)){if(!confirm('Cancel this order and return its reserved stock?'))return;o.status=n;for(const i of o.items){let food=db.menu.find(x=>x.id===i.id);if(food)food.stock+=i.qty}}else return;adminSave(o.token+' · '+statusName[o.status])}

app.addEventListener('click',e=>{try{handleClick(e)}catch(err){console.error('MIT Campus Bite click:',err);toast('That action could not be completed. Please try again.')}});
app.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='menu-search'){e.preventDefault();search=e.target.value;document.getElementById('food-grid').innerHTML=menuCards()}});
app.addEventListener('change',e=>{if(e.target.id==='calorie-filter'){calorieFilter=e.target.value;const grid=document.getElementById('food-grid');if(grid)grid.innerHTML=menuCards()}});
app.addEventListener('input',e=>{if(e.target.id==='admin-search'){adminSearch=e.target.value;refreshAdminResults();return}if(e.target.id==='home-search'){homeSearch=e.target.value;document.getElementById('home-search-results').innerHTML=homeSearchResults();return}if(e.target.id==='menu-search'){search=e.target.value;document.getElementById('food-grid').innerHTML=menuCards()}if(e.target.id==='notes')notes=e.target.value;if(e.target.id==='comment')reviewText=e.target.value;});
app.addEventListener('change',e=>{if(adminMode){if(e.target.id==='admin-filter'){adminFilter=e.target.value;refreshAdminResults()}return}if(e.target.name==='booking'){booking=e.target.value;render()}else if(e.target.name==='payment')payment=e.target.value;else if(e.target.name==='slot')slot=e.target.value});
app.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='egui-form'){const input=document.getElementById('egui-input'),text=input?.value.trim();if(text){input.value='';eguiReply(text)}return}if(e.target.id==='student-chat-form'){const f=new FormData(e.target);if(REMOTE)remoteDo('chat-send',{number:Number(e.target.dataset.number),text:f.get('text'),expectedPickup:f.get('expectedPickup')||''},()=>render(),'Message sent.');return}if(e.target.id==='admin-chat-form'){const f=new FormData(e.target);if(REMOTE)remoteDo('chat-send',{number:Number(e.target.dataset.number),text:f.get('text')},()=>render(),'Message sent.');return}if(REMOTE)return remoteSubmit(e);if(e.target.id==='admin-login-form')return loginAdmin(e);if(adminMode)return adminSubmit(e);if(e.target.id==='auth-form')return handleAuth(e);else if(e.target.id==='checkout-form')return placeOrder(e);else if(e.target.id==='review-form'){refresh();let o=getOrder(reviewOrder);if(!o||o.status!=='collected'||!o.collectionConfirmedAt||!o.items.some(i=>i.id===reviewItem)||!reviewRating){toast('Unable to submit this review.');return}o.itemReviews=o.itemReviews||{};o.itemReviews[reviewItem]={rating:reviewRating,comment:reviewText.trim(),created:Date.now()};reviewThanks={rating:reviewRating,item:o.items.find(i=>i.id===reviewItem)?.name||'this item'};reviewOrder=null;reviewItem=null;update();}} )
let pendingRefresh=false, pointerBusy=false, lastQueueHtml='';
app.addEventListener('pointerdown',()=>{pointerBusy=true});
window.addEventListener('pointerup',()=>{pointerBusy=false});
window.addEventListener('pointercancel',()=>{pointerBusy=false});
function updateLive(){
 if(!user||adminMode||pointerBusy||reviewOrder||productModal||pendingAction)return;
 const focus=document.activeElement;const editing=focus?.matches?.('input,textarea,select');
 if(page==='home'){if(pendingRefresh&&!editing&&!focus?.matches?.('button,a')){const smart=document.getElementById('smart-home');if(smart)smart.innerHTML=smartHomepage()}let el=document.getElementById('queue-strip');if(el){const html=queueStrip();if(el.innerHTML!==html)el.innerHTML=html}pendingRefresh=false;return}
 if(page==='menu'){let el=document.querySelector('.menu-open-state');if(el){let html=canteenBadge();if(el.innerHTML!==html)el.innerHTML=html}return}
 if(page==='queue'){let el=document.getElementById('queue-live');if(el&&!el.contains?.(focus)){const html=queueLive();if(html!==lastQueueHtml){el.innerHTML=html;lastQueueHtml=html}}pendingRefresh=false;return}
 if(pendingRefresh&&!editing&&['history','receipt','reviews'].includes(page)&&!focus?.matches?.('button,a')){render();pendingRefresh=false}
}
window.addEventListener('storage',e=>{
 if(REMOTE||e.key!==DB)return;
 if(adminMode){db=read();if(!document.activeElement?.matches?.('input,textarea,select')&&!adminEditing)render();return;}
 const oldUser=user;refresh();
 if(!user){render();return}
 if(!oldUser){render();return}
 pendingRefresh=true;
 if(page==='menu'){const grid=document.getElementById('food-grid');if(grid&&!pointerBusy&&!productModal){grid.innerHTML=menuCards();const pairings=document.getElementById('menu-pairings');if(pairings)pairings.innerHTML=frequentTogether(true)}const state=document.querySelector('.menu-open-state');if(state)state.innerHTML=canteenBadge()}
 else if(page==='cart'){if(!pointerBusy&&!document.activeElement?.matches?.('input,textarea,select'))render()}
 else if(page==='home'){const el=document.getElementById('home-features');if(el)el.innerHTML=homeFeatures(db.menu.find(m=>m.id===db.signatureId),db.menu.filter(m=>m.offer));updateLive()}else updateLive()
});
setInterval(()=>{
 if(REMOTE){remoteTick();return}if(adminMode){adminTick();return}if(!user)return;
 db=read();const changed=advance(db);const reminders=sendReminders(db,user.roll);
 if(changed||reminders.changed){write(db);refresh();pendingRefresh=true}
 if(reminders.messages.length)toast(reminders.messages[reminders.messages.length-1]);
 updateLive();
},1000);
window.addEventListener('popstate',restoreRoute);
window.addEventListener('hashchange',restoreRoute);
if(REMOTE){render();if(remoteToken)remotePoll(true);setInterval(()=>remotePoll(),1500);window.addEventListener('focus',()=>remotePoll());window.addEventListener('online',()=>remotePoll());document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)remotePoll()});}else if(adminMode){render()}else if(user){if(advance(db))write(db);refresh();const before=page;restoreRoute();if(page===before)render()}else render();

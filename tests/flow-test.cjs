/**
 * Interaction regression suite. Uses rendered button/link markup and real delegated
 * click, change, input and submit handlers with a small browser-shaped DOM/storage mock.
 * No live accounts or payments are used.
 */
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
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
const context=vm.createContext({console:{log:console.log,error(...x){stats.errors.push(x.join(' '))}},handlers,windowHandlers,stats,controls,getNode,assert,Date:TestDate,Intl,crypto:webcrypto,TextEncoder,Uint8Array,Number,String,Math,JSON,Array,Object,Error,Promise,Blob,URL:{createObjectURL(){return 'blob:test'},revokeObjectURL(){}},setInterval(f){timers.push(f)},setTimeout(){return 1},clearTimeout(){},localStorage:storage(),sessionStorage:storage(),location,history:browserHistory,addEventListener(type,f){windowHandlers[type]=f},scrollY:0,scrollTo(){},print(){stats.printed++},document,navigator:{},FormData:class{constructor(t){this.t=t}get(k){return this.t.fields[k]??null}},confirm:()=>true,timers,submitBtn});
context.window=context; // The browser's window and classic JS global object are the same.
const src=fs.readFileSync('dist/app.js','utf8');
const test=`
(async()=>{
 function check(ok,what){if(!ok)throw Error('FAIL: '+what);console.log('PASS: '+what)}
 function click(ds,extra=''){let b=controls(extra).find(b=>Object.entries(ds).every(([k,v])=>b.dataset[k]===String(v)));if(!b)throw Error('No rendered control '+JSON.stringify(ds));if(b.disabled)return false;handlers.click({target:{closest(){return b}},preventDefault(){}});return true}
 function form(id,fields,dataset={}){return {preventDefault(){},target:{id,fields,dataset,querySelector(){return submitBtn}}}}
 async function submit(id,fields,dataset={}){return handlers.submit(form(id,fields,dataset))}
 function input(id,value){getNode(id).value=value;handlers.input({target:{id,value}})}
 function change(name,value){handlers.change({target:{name,value}})}
 function expectPage(wanted,txt){check(page===wanted&&app.innerHTML.includes(txt),wanted+' navigation renders '+txt)}
 // Auth and theme controls.
 check(app.innerHTML.includes('Create your account'),'registration screen');
 click({action:'theme'});check(theme==='dark','dark theme toggle');click({action:'theme'});check(theme==='light','light theme toggle');
 click({action:'switch-auth'});check(authMode==='login'&&app.innerHTML.includes('Welcome back'),'login switch');click({action:'switch-auth'});
 await submit('auth-form',{roll:'TEST001',name:'Sample Student',email:'sample@example.test',password:'test-only-password',confirm:'bad-confirm'});
 check(read().users.length===0&&getNode('auth-error').textContent.includes('Passwords'),'confirm password validation');
 await submit('auth-form',{roll:'TEST001',name:'Sample Student',email:'sample@example.test',password:'test-only-password',confirm:'test-only-password'});
 check(read().users.length===1&&authMode==='login','register form persists account');
 await submit('auth-form',{roll:'TEST001',password:'bad-password'});check(!user,'invalid login rejected');
 await submit('auth-form',{roll:'TEST001',password:'test-only-password'});check(user?.roll==='TEST001','login submit succeeds');expectPage('home','View today’s menu');
 check(typeof window.history.pushState==='function','browser History API was not overwritten');
 // Navigation, actual menu count, product-level reviews and stock reservation.
 click({action:'go-menu'});expectPage('menu','Today’s menu');check(location.hash==='#menu','menu URL hash');
 for(const [id,title] of [['home','MIT Canteen'],['cart','Your cart'],['queue','Live order queue'],['history','Order history'],['reviews','Food reviews'],['menu','Today’s menu']]){click({route:id});expectPage(id,title)}
 const realPush=window.history.pushState;window.history.pushState=()=>{throw Error('SecurityError: history API restricted')};
 click({route:'home'});expectPage('home','View today’s menu');click({action:'go-menu'});expectPage('menu','Today’s menu');check(location.hash==='#menu','history fallback');window.history.pushState=realPush;
 location.hash='#home';windowHandlers.hashchange();expectPage('home','MIT Canteen');
 click({action:'go-menu'});check(initialMenu.length===46&&categories.length===7,'exact 46 food items in six categories');
 check(app.innerHTML.includes('Write a review')&&app.innerHTML.includes('No ratings yet'),'review controls adjacent to menu items');
 click({category:'Ice Creams & Desserts'});check(getNode('food-grid').innerHTML.includes('Strawberry Cup')&&!getNode('food-grid').innerHTML.includes('Idli'),'category filter');
 check(!click({qty:'strawberry-cup',delta:1},getNode('food-grid').innerHTML),'sold-out item disabled');
 click({category:'All items'});input('menu-search','idli');check(getNode('food-grid').innerHTML.includes('Idli')&&!getNode('food-grid').innerHTML.includes('Dosa'),'menu search');
 click({qty:'idli',delta:1},getNode('food-grid').innerHTML);click({qty:'idli',delta:1});click({qty:'idli',delta:-1});check(cart().idli===1,'cart quantity controls');
 input('menu-search','tea');click({qty:'tea',delta:1},getNode('food-grid').innerHTML);click({route:'cart'});check(cartTotal()===25,'cart total');
 click({qty:'tea',delta:1});check(cartTotal()===35,'quantity recalculates');click({remove:'tea'});check(cartTotal()===15,'remove item');
 await submit('checkout-form',{booking:'now',payment:'upi',notes:'No extra salt'});
 expectPage('receipt','Order receipt');let o=getOrder(selectedOrder);check(o.number===1&&o.token==='C-001'&&o.bill==='CB-000001'&&o.total===15&&o.paymentStatus==='Paid (demo)'&&o.status==='waiting','first order waits for staff');
 check(db.menu.find(m=>m.id==='idli').stock===39&&cartCount()===0&&read().menu.find(m=>m.id==='idli').stock===39,'stock reserved durably exactly once');
 check(app.innerHTML.includes('TEST001')&&app.innerHTML.includes('CB-000001')&&app.innerHTML.includes('No extra salt'),'receipt details');
 click({action:'print'});check(stats.printed===1,'print button');
 click({action:'download'});check(stats.downloaded[0]==='CB-000001-receipt.txt','receipt download');
 click({action:'go-menu'});input('menu-search','idli');check(getNode('food-grid').innerHTML.includes('39 left'),'menu displays reduced availability immediately after booking');
 input('menu-search','tea');click({qty:'tea',delta:1},getNode('food-grid').innerHTML);click({route:'cart'});await submit('checkout-form',{booking:'now',payment:'counter',notes:''});check(getOrder(2).status==='waiting'&&getOrder(2).token==='C-002'&&read().menu.find(m=>m.id==='tea').stock===49,'second order waits and reduces stock');
 click({route:'queue'});expectPage('queue','Live order queue');
 check(!app.innerHTML.includes('Queue demo')&&!app.innerHTML.includes('Staff controls')&&!app.innerHTML.includes('Advance kitchen'),'staff/demo controls removed');
 check(preparing().length===0&&waiting().length===2&&ready().length===0&&collected().length===0&&aheadOf(getOrder(2))===1,'correct actual queue counts, position and active tokens');
 check(app.innerHTML.includes('Pickup reminder on')&&app.innerHTML.includes('Your active bookings'),'student booking reminder and token cards');
 click({reminder:2});check(getOrder(2).reminderEnabled===false,'reminder disabled');click({reminder:2});check(getOrder(2).reminderEnabled===true,'reminder enabled');
 // Admin login and real staff-controlled workflow.
 click({action:'profile'});click({action:'logout'});click({action:'admin-login'});
 await submit('admin-login-form',{username:'admin',password:'wrong'});check(!adminMode,'invalid staff credentials rejected');
 await submit('admin-login-form',{username:'admin',password:'admin'});check(adminMode&&app.innerHTML.includes('Kitchen overview'),'staff login and dashboard');
 click({admin:'spot'});check(app.innerHTML.includes('TEST001')&&app.innerHTML.includes('C-001'),'on-spot booking records');
 click({admin:'pending'});click({order:1,next:'preparing'});check(read().orders[0].status==='preparing','staff starts preparing');
 db.orders[0].started=Date.now()-duration(db.orders[0])-1000;write(db);timers[0]();check(read().orders[0].status==='preparing','elapsed estimate does not mark ready');
 click({order:1,next:'ready'});check(read().orders[0].status==='ready','staff marks food ready');
 click({order:2,next:'preparing'});click({order:2,next:'ready'});check(read().orders.every(o=>o.status==='ready'),'both tokens await collection');
 click({admin:'sales'});check(app.innerHTML.includes('₹15')&&app.innerHTML.includes('Idli'),'daily sales show payments and meals');
 click({admin:'menu'});click({signature:'idli'});check(read().signatureId==='idli','admin can change signature');
 click({edit:'tea'});await submit('admin-food-form',{name:'Tea',category:'Beverages',price:'10',stock:'49',prep:'2',image:'tea.webp',description:'Hot tea',offer:'Tea special'});check(read().menu.find(m=>m.id==='tea').offer==='Tea special','admin offer published');
 click({admin:'settings'});await submit('admin-hours-form',{open:'08:00',close:'17:00',interval:'15',capacity:'10'});check(read().hours.close==='17:00','collection hours saved');
 check(slots().every(x=>inHours(x.time)&&x.time>Date.now()),'pickup slots must be future and within configured hours');
 check(!canCollect({status:'ready'},Date.parse('2026-12-18T18:00:00+05:30')),'collection outside operating hours rejected');
 check(!canCollect({pickup:Date.parse('2026-12-18T13:00:00+05:30')},Date.now()),'pre-booked collection before the slot rejected');
 click({admin:'menu'});input('admin-search','tea');check(getNode('admin-results').innerHTML.includes('Tea')&&!getNode('admin-results').innerHTML.includes('Idli'),'admin search filters food cards');
 click({edit:'new'});await submit('admin-food-form',{name:'Breakfast Combo',category:'Combo packs',price:'40',stock:'8',prep:'5',image:'idli.webp',description:'Idli with tea',offer:'Combo special'});check(read().menu.some(m=>m.name==='Breakfast Combo'&&m.category==='Combo packs'),'admin can publish combo packs');
 click({admin:'pre'});check(app.innerHTML.includes('Pre-bookings'),'separate pre-booking page');
 click({action:'admin-logout'});await submit('auth-form',{roll:'TEST001',password:'test-only-password'});click({route:'queue'});timers[0]();refresh();render();
 check(getOrder(1).reminderSent?.ready,'ready reminder emitted');
 check(getOrder(1).status==='ready'&&getOrder(2).status==='ready'&&collected().length===0,'ready tokens remain until explicit pickup');
 check(getOrder(2).paymentStatus==='Unpaid','cash payment not marked paid prematurely');
 check(app.innerHTML.includes('Confirm pickup')&&app.innerHTML.includes('Ready to collect'),'ready controls and waiting list');
 click({collect:1});check(getOrder(1).status==='ready'&&app.innerHTML.includes('Yes, collected'),'opening confirmation does not collect');click({action:'close-order-action'});check(getOrder(1).status==='ready','Not yet preserves ready status');click({collect:1});click({action:'confirm-order-action'});expectPage('reviews','Food reviews');check(getOrder(1).status==='collected'&&!!getOrder(1).collectionConfirmedAt&&getOrder(2).status==='ready','only confirmed student token becomes collected');
 // Review directly on the item card after pickup.
 click({route:'menu'});input('menu-search','idli');click({review:1,reviewItem:'idli'},getNode('food-grid').innerHTML);check(app.innerHTML.includes('Review Idli'),'write review directly beside item');
 click({star:5});input('comment','Great idli');await submit('review-form',{});
 check(getOrder(1).itemReviews.idli.rating===5&&foodCard(db.menu.find(x=>x.id==='idli')).includes('Great idli'),'rating and review shown beside product');
 click({product:'idli'});check(app.innerHTML.includes('Idli reviews')&&app.innerHTML.includes('Great idli'),'read product review');click({action:'close-product'});
 click({route:'history'});click({receipt:1});expectPage('receipt','Order receipt');click({route:'history'});click({reorder:1});expectPage('cart','Your cart');check(cart().idli===1,'reorder uses stock');
 // Closed canteen blocks new bookings and leaves availability unchanged.
 db.canteenOpen=false;write(db);refresh();render();check(app.innerHTML.includes('Canteen closed'),'closed canteen student indicator');
 await submit('checkout-form',{booking:'now',payment:'counter',notes:''});check(db.orders.length===2&&cart().idli===1&&read().menu.find(m=>m.id==='idli').stock===39,'closed canteen blocks booking and stock deduction');
 db.canteenOpen=true;write(db);refresh();render();change('booking','later');let future=slots()[0].time;change('slot',String(future));
 await submit('checkout-form',{booking:'later',payment:'counter',notes:'',slot:String(future)});
 check(getOrder(3).status==='scheduled'&&getOrder(3).pickup===future&&getOrder(3).reminderEnabled===true,'prebook slot and reminder');
 check(read().menu.find(m=>m.id==='idli').stock===38,'scheduled booking reserves stock immediately');
 click({route:'queue'});check(app.innerHTML.includes('reserved pickup slot')&&app.innerHTML.includes('5 minutes before'),'scheduled booking and reminder visible in queue');
 let sched=getOrder(3);let reminder=sendReminders(db,user.roll,sched.pickup-REMINDER_LEAD_MS+1);check(reminder.messages.some(m=>m.includes(sched.token)),'prebook reminder fires within five minutes');write(db);refresh();render();
 click({cancel:3});click({action:'confirm-order-action'});check(getOrder(3).status==='cancelled'&&db.menu.find(m=>m.id==='idli').stock===39,'cancellation releases stock exactly once');
 // Legacy automatic collection is repaired; preserve all real order data.
 db=read();db.queueVersion=3;delete db.canteenOpen;db.orders.push({number:99,token:'C-099',roll:user.roll,student:user.name,status:'collected',completed:Date.now()-1000,readyAt:Date.now()-1000,paymentMethod:'Pay at counter',paymentStatus:'Paid at counter (demo)',prep:2,items:[{id:'tea',name:'Tea',qty:1,price:10,image:'tea.webp'}],total:10,created:Date.now()-3000});db.orders.push({number:98,token:'C-098',demo:true,status:'ready',prep:2});write(db);refresh();render();
 check(getOrder(99).status==='ready'&&getOrder(99).pickupNeedsConfirmation&&getOrder(99).paymentStatus==='Unpaid','legacy unconfirmed pickup restored to ready and unpaid');
 check(getOrder(1).status==='collected'&&getOrder(1).collectionConfirmedAt&&!db.orders.some(x=>x.demo),'verified pickup retained and old sample tokens removed');

 // Phase 2: transaction fixtures exist only in this isolated test browser, never in the deployed app.
 const sample=makeSeed(),tx=(roll,ids,status='collected',confirmed=true)=>({roll,status,collectionConfirmedAt:confirmed?Date.now():null,items:ids.map(id=>({id,name:id,qty:1,price:10,image:id+'.webp',prep:2}))});
 sample.orders=[tx('A',['tea','cake']),tx('A',['tea','cake']),tx('B',['dosa','coffee']),tx('B',['dosa','coffee']),tx('A',['tea','vada'],'waiting'),tx('B',['tea','vada'],'collected',false),{...tx('A',['tea','vada']),demo:true}];
 const mined=mineApriori(sample),rule=mined.rules.find(r=>r.from==='tea'&&r.to==='cake');
 check(mined.n===4&&rule.support===.5&&rule.confidence===1&&rule.lift===2,'Apriori computes support, confidence and lift from confirmed real transactions');
 check(!mined.rules.some(r=>r.to==='vada'||r.from==='vada'),'uncollected, unverified and demo transactions excluded');
 check(preferenceScores(sample,'A').ranked[0].id!==preferenceScores(sample,'B').ranked[0].id&&preferenceScores(sample,'A').ranked.slice(0,2).some(m=>m.id==='tea'),'personalized preferences differ by student');
 check(preferenceScores(sample,'NEW').all===4&&preferenceScores(makeSeed(),'NEW').ranked[0].id==='idli','cold-start actual popularity and empty history fallback');
 check(comboCatalog(sample).length===8&&comboCatalog(sample).some(c=>c.key==='cake|tea'&&c.rule),'sample combos stay distinct from real association signals');
 sample.orders.push(tx('B',['samosa','coffee']),tx('B',['samosa','coffee']));
 const learned={...sample,orders:[...sample.orders]};
 check(comboCatalog(learned).some(c=>c.key==='coffee|samosa'&&c.source==='Popular pairing'),'new strong associations create dynamic combos');
 db=read();db.orders.push({...tx(user.roll,['tea','cake']),number:100,created:Date.now(),completed:Date.now()},{...tx(user.roll,['tea','cake']),number:101,created:Date.now(),completed:Date.now()});db.dailySpecials={[istDate()]:[{id:'tea',discount:2},{id:'cake',discount:5}]};db.next=102;write(db);refresh();
 click({route:'home'});check(['Today’s Specials','Recommended for You','Combo Offers','Frequently Bought Together','Explore the menu'].every(t=>app.innerHTML.includes(t)),'all student homepage discovery sections');
 input('home-search','tea');check(getNode('home-search-results').innerHTML.includes('Tea')&&getNode('home-search-results').innerHTML.includes('Add to cart'),'personalized homepage search suggestions');
 click({action:'home-search-menu'});check(page==='menu'&&search==='tea','homepage search opens menu with query');
 click({route:'home'});click({homeCategory:'Breakfast'});check(page==='menu'&&category==='Breakfast','homepage category navigation');
 click({route:'home'});click({combo:'cake|tea'});check(cart().tea===1&&cart().cake===1&&cartCount()===2&&cartTotal()===31,'one-click combo applies real discounted price without stacking specials');
 click({route:'cart'});check(app.innerHTML.includes('Total savings')&&app.innerHTML.includes('₹31'),'cart summary displays actual combo savings');
 click({qty:'tea',delta:1});check(cartTotal()===39,'daily special applies only to units outside combo');
 click({remove:'cake'});check(cartTotal()===16&&cartBundles().length===0,'removing a combo component releases its bundle discount');
 check(frequentTogether(true).includes('Add Cake')&&frequentTogether(true).includes('Confidence'),'contextual genuine association offers direct add to cart');
 click({qty:'cake',delta:1});check(cart().cake===1&&cartTotal()===36,'complement directly added; separate special prices apply');
 click({remove:'tea'});click({remove:'cake'});click({route:'home'});click({combo:'cake|tea'});
 const teaStock=findFood('tea').stock,cakeStock=findFood('cake').stock;
 click({route:'cart'});await submit('checkout-form',{booking:'now',payment:'upi',notes:''});
 const discounted=getOrder(selectedOrder);
 check(discounted.total===31&&discounted.subtotal===35&&discounted.discount===4&&discounted.offerDetails.bundles.length===1,'checkout persists original price, applied savings and payable total');
 check(findFood('tea').stock===teaStock-1&&findFood('cake').stock===cakeStock-1&&cartBundles().length===0,'combo checkout deducts both stocks and clears selections');
 check(app.innerHTML.includes('Total savings')&&app.innerHTML.includes('₹31'),'receipt shows final discount and amount');
 db=read();findFood('cake').stock=0;write(db);refresh();route('home');
 check(!click({combo:'cake|tea'})&&cartCount()===0,'sold-out combo cannot be partially added');
 check(dailySpecials(db).find(x=>x.m.id==='tea').price===8,'current date-specific special price loaded');
 click({action:'profile'});check(profileOpen,'account dropdown');click({action:'logout'});check(!user,'logout');
 check(stats.errors.length===0,'no delegated click exceptions');
 check(read().orders.some(x=>x.number===1&&x.itemReviews?.idli),'order and review persist');
 console.log('ALL INTERACTION REGRESSIONS PASSED');
})()
`;
vm.runInContext(src+'\n'+test,context).catch(e=>{console.error(e);process.exitCode=1});

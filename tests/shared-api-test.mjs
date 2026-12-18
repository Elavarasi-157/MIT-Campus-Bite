import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
// Real SQLite persistence, using a small D1 API adapter. No live data touched.
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync('drizzle/0000_campus_shared.sql','utf8'));
const DB={prepare(sql){const statement=sqlite.prepare(sql);let args=[];return {bind(...v){args=v;return this},async first(){return statement.get(...args)||null},async run(){return {meta:{changes:Number(statement.run(...args).changes)}}}}}};
const source=readFileSync('dist/server/index.js','utf8'),worker=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
const originalNow=Date.now;let now=Date.parse('2026-12-18T11:00:00+05:30');Date.now=()=>now;
async function request(path,body,auth){const r=await worker.fetch(new Request('https://test.campus.local'+path,{method:body===undefined?'GET':'POST',headers:{...(auth?{authorization:'Bearer '+auth}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})}),{DB});const data=await r.json();return {status:r.status,...data}}
const check=(truth,message)=>{assert.ok(truth,message);console.log('PASS:',message)};
const action=async(t,action,fields={},expected=200)=>{let r=await request('/api/action',{action,...fields},t);assert.equal(r.status,expected,JSON.stringify(r));return r};
const state=t=>request('/api/state',undefined,t);
const food=(s,id)=>s.state.menu.find(m=>m.id===id);
const order=(s,n)=>s.state.orders.find(o=>o.number===n);
const book=(t,total,fields={})=>action(t,'book',{booking:'now',payment:'counter',expectedTotal:total,requestId:crypto.randomUUID(),...fields});
const reg=async(roll)=>{const b={roll,name:'Fictional '+roll,email:roll.toLowerCase()+'@example.test',password:'test-password',confirm:'test-password'};const r=await request('/api/register',b);assert.equal(r.status,201);return (await request('/api/login',{roll,password:b.password})).sessionToken};
try{
 const health=await request('/api/health');check(health.sharedDatabase&&health.version===0,'database initializes from migration and menu seed');
 check((await state()).status===401,'anonymous access denied');
 const a=await reg('STUDENT-A'),b=await reg('STUDENT-B'),admin=(await request('/api/admin/login',{username:'admin',password:'admin'})).sessionToken;
 check(a&&b&&admin&&new Set([a,b,admin]).size===3,'three independent authenticated browser sessions');
 check((await request('/api/admin/login',{username:'admin',password:'wrong'})).status===401,'invalid admin login rejected');
 check(!(await state(a)).state.users[0].hash&&!(await state(admin)).state.users.length,'password hashes never exposed in state snapshots');
 check((await action(a,'service',{open:false},400)).error,'student cannot modify admin settings');
 check((await action(admin,'quantity',{id:'tea',delta:1},400)).error,'admin cannot modify student cart');
 await action(admin,'hours',{open:'10:30',close:'11:30',interval:15,capacity:1});
 check((await state(a)).state.hours.open==='10:30'&&(await state(b)).state.hours.capacity===1,'admin service hours/capacity propagate to both students');
 await action(admin,'service',{open:false});await action(a,'quantity',{id:'idli',delta:1});
 await action(a,'book',{booking:'now',payment:'counter',expectedTotal:15,requestId:crypto.randomUUID()},400);
 check(food(await state(b),'idli').stock===40,'closed canteen blocks booking and does not reserve stock');
 await action(admin,'service',{open:true});
 let r=await book(a,15),number=r.result.number;check(number===1&&order(await state(admin),number).roll==='STUDENT-A','student order appears at kitchen immediately');
 check(food(await state(b),'idli').stock===39&&food(await state(admin),'idli').stock===39,'stock decrements once for both roles');
 check(order(await state(b),number).roll==='__anonymous__'&&!order(await state(b),number).notes&&!order(await state(b),number).paymentStatus,'other students receive anonymous queue data only');
 await action(b,'collect',{number},404);await action(admin,'status',{number,status:'ready'},409);
 await action(admin,'status',{number,status:'preparing'});check(order(await state(a),number).status==='preparing','admin preparing status visible to student');
 await action(admin,'status',{number,status:'ready'});check(order(await state(a),number).status==='ready','ready state visible across sessions');
 await action(admin,'payment',{number});check(order(await state(a),number).paymentStatus==='Paid at counter (demo)','counter payment status synchronized');
 await action(a,'collect',{number});check(order(await state(admin),number).status==='collected','student pickup updates admin');
 await action(a,'review',{number,id:'idli',rating:5,comment:'Good'});check(order(await state(admin),number).itemReviews.idli.rating===5,'verified student review persists and is visible to admin');
 let edited={id:'tea',name:'Tea',price:12,stock:3,prep:2,category:'Beverages',image:'tea.webp',offer:'Tea offer',description:'Fresh tea',signature:true,originalStock:50};
 await action(admin,'menu-save',edited);let ss=await state(b);check(food(ss,'tea').price===12&&food(ss,'tea').stock===3&&food(ss,'tea').offer==='Tea offer'&&ss.state.signatureId==='tea','menu price, stock, offer, and signature propagate');
 await action(admin,'stock',{id:'tea'});check(food(await state(a),'tea').stock===0,'sold-out toggle propagates');
 await action(a,'quantity',{id:'tea',delta:1},400);
 await action(admin,'stock',{id:'tea'});check(food(await state(a),'tea').stock===3,'restock propagates');
 await action(a,'quantity',{id:'tea',delta:1});await action(b,'quantity',{id:'tea',delta:1});
 let eguiRequest='egui-chat-'+crypto.randomUUID();await action(a,'chat-book',{items:[{id:'idli',qty:2}],expectedTotal:30,requestId:eguiRequest});
 let eguiState=await state(a);
 check(eguiState.state.orders.some(o=>o.notes==='EGUI conversation order'&&o.paymentMethod==='Pay at canteen'&&o.total===30),'EGUI chat order saved with counter payment');
 // Slot capacity is respected under simultaneous requests.
 let pickup=Date.parse('2026-12-18T11:15:00+05:30'),p=(t)=>request('/api/action',{action:'book',booking:'later',payment:'counter',slot:pickup,expectedTotal:12,requestId:crypto.randomUUID()},t);
 let both=await Promise.all([p(a),p(b)]),wins=both.filter(x=>x.status===200);check(wins.length===1&&both.some(x=>x.status===400),'simultaneous prebooking enforces shared slot capacity');
 let win=both[0].status===200?a:b,lose=win===a?b:a,scheduled=wins[0].result.number;
 check(order(await state(admin),scheduled).pickup===pickup,'prebooking visible at kitchen with exact slot');
 await action(win,'cancel',{number:scheduled});check(food(await state(admin),'tea').stock===3&&order(await state(admin),scheduled).status==='cancelled','student cancellation releases stock once');
 await action(win,'cancel',{number:scheduled},400);
 await action(admin,'menu-save',{...edited,stock:1,originalStock:3});
 await action(win,'quantity',{id:'tea',delta:1});
 // The losing cart is intact; simultaneous checkout cannot oversell one remaining tea.
 const makeReq=()=>({action:'book',booking:'now',payment:'counter',expectedTotal:12,requestId:crypto.randomUUID()});
 const requestA=makeReq(),requestB=makeReq();let bookings=await Promise.all([request('/api/action',requestA,win),request('/api/action',requestB,lose)]);
 check(bookings.filter(x=>x.status===200).length===1&&food(await state(admin),'tea').stock===0,'concurrent stock reservation prevents overselling');
 let winner=bookings[0].status===200?win:lose,original=bookings[0].status===200?requestA:requestB,created=bookings.find(x=>x.status===200).result.number;
 const repeated=await request('/api/action',original,winner);check(repeated.status===200&&repeated.result.number===created&&food(await state(admin),'tea').stock===0,'checkout retry is idempotent');
 await action(admin,'status',{number:created,status:'cancelled'});check(order(await state(winner),created).status==='cancelled'&&food(await state(admin),'tea').stock===1,'admin cancellation synchronizes and releases stock');
 await action(admin,'status',{number:created,status:'cancelled'});check(food(await state(admin),'tea').stock===1,'double cancellation does not duplicate stock');
 // Combo pricing is recalculated server-side, and cart persists across sign-ins.
 await action(lose,'remove',{id:'tea'});await action(admin,'menu-save',{...edited,stock:5,originalStock:1});
 await action(a,'remove',{id:'tea'});await action(a,'combo',{key:'cake|tea'});
 let newLogin=(await request('/api/login',{roll:'STUDENT-A',password:'test-password'})).sessionToken;
 check((await state(newLogin)).state.carts['STUDENT-A'].cake===1,'cart is synchronized across devices for one account');
 let price=37-Math.floor(37*.12);let bad=await action(newLogin,'book',{booking:'now',payment:'upi',expectedTotal:1,requestId:crypto.randomUUID()},409);check(bad.error.includes('Prices'),'server refuses tampered totals');
 let combo=await book(newLogin,price,{payment:'upi'});let co=order(await state(admin),combo.result.number);check(co.total===price&&co.discount===4&&co.paymentStatus==='Paid (demo)','discount and simulated payment computed on server');
 // Admin closing hours apply immediately, and pending ready token stays available until explicitly collected.
 await action(admin,'hours',{open:'08:00',close:'10:00',interval:15,capacity:10});
 check((await state(a)).state.hours.close==='10:00','new hours reflected in existing student session');
 await action(admin,'status',{number:co.number,status:'preparing'},400);
 await action(admin,'hours',{open:'08:00',close:'17:00',interval:15,capacity:10});
 await action(admin,'status',{number:co.number,status:'preparing'});await action(admin,'status',{number:co.number,status:'ready'});now+=900000;
 check(order(await state(a),co.number).status==='ready','ready order never auto-collects');
 await action(admin,'status',{number:co.number,status:'collected'});check(order(await state(a),co.number).status==='collected','staff pickup confirmation synced');

 // All eligible orders, including finalizations and scheduled orders, occupy a single sequence across roles.
 const qa=(await state(a)).state,qb=(await state(b)).state,qstaff=(await state(admin)).state;
 check(JSON.stringify(qa.queue.map(o=>[o.token,o.status]))===JSON.stringify(qb.queue.map(o=>[o.token,o.status]))&&JSON.stringify(qb.queue.map(o=>[o.token,o.status]))===JSON.stringify(qstaff.queue.map(o=>[o.token,o.status])),'all students and staff see exactly the same token ledger, including cancellations');
 check(qa.queue.every((o,i)=>o.number===i+1)&&new Set(qa.queue.map(o=>o.token)).size===qa.queue.length,'all issued tokens are consecutive and unique; cancelled tokens retain their numbers');
 check(qa.queue.every(o=>!o.roll&&!o.student&&!o.items&&!o.notes),'shared ledger exposes only anonymous token information');
 const saved=sqlite.prepare('SELECT payload FROM campus_state WHERE id=1').get();const stale=JSON.parse(saved.payload);const expectedNext=stale.orders.length+1;stale.next=1;sqlite.prepare('UPDATE campus_state SET payload=?,version=version+1 WHERE id=1').run(JSON.stringify(stale));
 await action(a,'quantity',{id:'idli',delta:1});let healed=await book(a,15);
 check(healed.result.number===expectedNext,'even a stale stored counter cannot reuse a previously issued token');
 const healedHealth=await request('/api/health');check(healedHealth.queueVersion==='shared-v8'&&healedHealth.queue.lastIssued===healed.result.token,'live health reports canonical server token sequence without personal data');
 await action(admin,'menu-remove',{id:'tea'});let removed=await state(a);check(!removed.state.menu.some(m=>m.id==='tea'),'removed menu item absent from student state');
 await request('/api/logout',{},admin);check((await state(admin)).status===401,'logout revokes only staff session');
 check((await state(newLogin)).status===200,'separate student session remains active');
 const site=await worker.fetch(new Request('https://test.campus.local/'),{DB});check(site.status===200&&(await site.text()).includes('MIT Campus Bite'),'Worker serves original website HTML');
 const image=await worker.fetch(new Request('https://test.campus.local/assets/idli.webp'),{DB});check(image.status===200&&image.headers.get('content-type')==='image/webp','Worker serves real food photos');
 console.log('ALL SHARED DATABASE INTEGRATION TESTS PASSED');
}finally{Date.now=originalNow;sqlite.close()}

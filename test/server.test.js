import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
test('two-player multiplayer flow, privacy, wallet accounting, and persistence',async()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'river-test-'));const port=31000+Math.floor(Math.random()*1000);let child;
  const launch=()=>new Promise((resolve,reject)=>{child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),DATA_DIR:dir},stdio:['ignore','pipe','pipe']});child.stdout.once('data',resolve);child.once('error',reject);child.stderr.on('data',d=>reject(Error(String(d))));});
  const post=async(endpoint,body,token)=>{const r=await fetch(`http://127.0.0.1:${port}/api/${endpoint}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  const get=async token=>(await fetch(`http://127.0.0.1:${port}/api/state`,{headers:{Authorization:`Bearer ${token}`}})).json();
  const stop=()=>new Promise(resolve=>{child.once('exit',resolve);child.kill();});
  try{
    await launch();const a=(await post('session',{name:'Alice'})).data,b=(await post('session',{name:'Bob'})).data;
    assert.notEqual(a.user.id,b.user.id);
    assert.equal(a.user.balance,1000000);assert.equal(a.user.dailyBonus,100000);assert.ok(a.user.nextBonusAt>Date.now());
    assert.equal((await post('session',{token:a.token})).data.user.balance,1000000,'logging in again must not reset or duplicate starter chips');
    assert.equal((await post('action',{action:'refill'},a.token)).status,400,'unlimited refills are removed');
    let r=await post('action',{action:'create',name:'Friends',stakes:'low'},a.token);const id=r.data.table.id;assert.equal(r.data.user.balance,990000);
    r=await post('action',{action:'join',tableId:id},b.token);assert.equal(r.status,200);assert.equal(r.data.table.owner,false);
    assert.equal((await post('action',{action:'start'},b.token)).status,400);
    assert.equal((await post('action',{action:'autoDeal'},b.token)).status,400);
    const ad=await post('action',{action:'autoDeal'},a.token);assert.equal(ad.status,200);assert.equal(ad.data.table.autoDeal,true);assert.ok(ad.data.table.autoDealAt>Date.now());
    const adOff=await post('action',{action:'autoDeal'},a.token);assert.equal(adOff.data.table.autoDeal,false);assert.equal(adOff.data.table.autoDealAt,null);
    assert.ok(!(await get(b.token)).tables.some(t=>t.id===id),'private rooms must be unlisted');
    const controller=new AbortController();
    const events=await fetch(`http://127.0.0.1:${port}/api/events`,{headers:{Authorization:`Bearer ${b.token}`},signal:controller.signal});
    const reader=events.body.getReader();await reader.read();
    r=await post('action',{action:'start'},a.token);assert.equal(r.status,200);
    const pushed=new TextDecoder().decode((await reader.read()).value);assert.ok(pushed.includes('preflop'),'other players receive live state');controller.abort();
    const av=await get(a.token),bv=await get(b.token);assert.equal(av.table.deck,undefined);assert.ok(av.table.players.find(p=>p.id===a.user.id).cards.every(Boolean));assert.deepEqual(av.table.players.find(p=>p.id===b.user.id).cards,[null,null]);assert.deepEqual(bv.table.players.find(p=>p.id===a.user.id).cards,[null,null]);
    assert.equal(av.table.handInfo.cards.length,2);assert.equal(av.table.handInfo.starting,true);assert.equal(av.table.log,undefined);
    assert.ok(Array.isArray(av.table.feed)&&av.table.feed.length>0);
    assert.equal((await post('action',{action:'chat',text:''},a.token)).status,400);
    const ch=await post('action',{action:'chat',text:'Good luck!'},a.token);assert.equal(ch.status,200);
    assert.equal(ch.data.table.feed[0].text,'Good luck!');assert.equal(ch.data.table.feed[0].chat,true);assert.equal(ch.data.table.feed[0].author,'Alice');
    assert.equal((await post('action',{action:'leave'},a.token)).status,400);
    const actor=av.table.turn===a.user.id?a:b;
    assert.equal((await post('action',{action:'bet',type:'fold'},actor.token)).status,200);
    assert.equal((await get(a.token)).table.phase,'complete');
    // Play a whole second hand through all streets and showdown as two humans.
    await post('action',{action:'start'},a.token);
    const streets=new Set();let steps=0;
    while(true){
      const current=await get(a.token),table=current.table;streets.add(table.phase);
      if(table.phase==='complete'){assert.equal(table.board.length,5);assert.equal(table.result.showdown,true);assert.ok(table.players.every(p=>p.cards.every(Boolean)));assert.equal(table.handInfo.cards.length,5);assert.ok(Object.keys(table.result.awards).length>0);break;}
      const player=table.turn===a.user.id?a:b,personal=player===a?current:await get(b.token);
      assert.equal((await post('action',{action:'bet',type:personal.table.legal.fullCall?'call':'check'},player.token)).status,200);
      assert.ok(++steps<20);
    }
    assert.deepEqual([...streets],['preflop','flop','turn','river','complete']);
    await post('action',{action:'leave'},a.token);await post('action',{action:'leave'},b.token);
    const aa=await get(a.token),bb=await get(b.token);assert.equal(aa.user.balance+bb.user.balance,2000000);
    await stop();await launch();const restored=(await post('session',{token:a.token})).data;assert.equal(restored.user.id,a.user.id);assert.equal(restored.user.balance,aa.user.balance);
    await stop();
    const stored=JSON.parse(readFileSync(path.join(dir,'state.json'),'utf8'));
    stored.users[a.user.id].lastBonusAt=Date.now()-3*86400000;stored.users[a.user.id].bonusCount=0;
    writeFileSync(path.join(dir,'state.json'),JSON.stringify(stored));await launch();
    const credited=(await post('session',{token:a.token})).data;
    assert.equal(credited.user.balance,aa.user.balance+300000);assert.equal(credited.user.bonusCount,3);
    assert.equal((await get(a.token)).user.balance,credited.user.balance);
    await stop();await launch();assert.equal((await get(a.token)).user.balance,credited.user.balance,'restart does not credit a bonus twice');
    assert.equal((await fetch(`http://127.0.0.1:${port}/data/state.json`)).status,404);
    assert.equal((await post('action',{action:'refill'})).status,401);
  } finally {if(child?.exitCode===null)await stop();rmSync(dir,{recursive:true,force:true});}
});

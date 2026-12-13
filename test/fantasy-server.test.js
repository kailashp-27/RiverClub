import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
test('multiplayer fantasy draft, private X-Ray, river interrupt, surrender, prize and restart',async()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'river-fantasy-')),port=33000+Math.floor(Math.random()*1000);let child;
  const launch=()=>new Promise((resolve,reject)=>{child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),DATA_DIR:dir},stdio:['ignore','pipe','pipe']});child.stdout.once('data',resolve);child.once('error',reject);child.stderr.on('data',d=>reject(Error(String(d))));});
  const post=async(body,token,endpoint='action')=>{const r=await fetch(`http://127.0.0.1:${port}/api/${endpoint}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  const get=async token=>(await fetch(`http://127.0.0.1:${port}/api/state`,{headers:{Authorization:`Bearer ${token}`}})).json();
  const stop=()=>new Promise(resolve=>{child.once('exit',resolve);child.kill();});
  try{
    await launch();const a=(await post({name:'Alice'},null,'session')).data,b=(await post({name:'Bob'},null,'session')).data,c=(await post({name:'Chris'},null,'session')).data;
    let r=await post({action:'create',mode:'fantasy',draftMode:'snake',stakes:'low',name:'Draft night'},a.token);assert.equal(r.status,200);const id=r.data.table.id;assert.equal(r.data.table.players[0].stack,10000);
    await post({action:'join',tableId:id},b.token);assert.equal((await post({action:'beginDraft'},b.token)).status,400);await post({action:'beginDraft'},a.token);
    assert.equal((await post({action:'join',tableId:id},c.token)).status,400);
    assert.equal((await post({action:'draft',avatar:'oracle'},b.token)).status,400);
    for(const [player,avatar] of [[a,'oracle'],[b,'gambler'],[b,'thief'],[a,'illusionist'],[a,'oracle'],[b,'gambler']])assert.equal((await post({action:'draft',avatar},player.token)).status,200);
    assert.equal((await get(a.token)).table.fantasy.status,'playing');assert.equal((await post({action:'bot'},a.token)).status,400);assert.equal((await post({action:'rebuy'},a.token)).status,400);
    await post({action:'start'},a.token);r=await post({action:'power',targetId:b.user.id},a.token);assert.equal(r.status,200);assert.ok(r.data.table.intel.card);assert.equal(r.data.table.power.available,false);
    const other=await get(b.token);assert.equal(other.table.intel,null);assert.deepEqual(other.table.players.find(p=>p.id===a.user.id).cards,[null,null]);
    for(const secret of ['deck','handSecrets','privateKnowledge','discards'])assert.equal(other.table[secret],undefined);
    assert.equal((await post({action:'bet',type:'call'},a.token)).status,400);assert.equal((await post({action:'power',targetId:b.user.id},a.token)).status,400);
    await stop();await launch();assert.ok((await get(a.token)).table.intel.card);assert.equal((await get(a.token)).table.players.find(p=>p.id===a.user.id).powerUsed,true);
    // Give the server-owned animation timer time to resume after restart.
    await new Promise(resolve=>setTimeout(resolve,1850));
    let steps=0,riverUsed=false;
    while(true){
      const s=await get(a.token),t=s.table;if(t.phase==='complete')break;
      if(t.powerWindow){
        const old=t.board[4];r=await post({action:'power'},b.token);assert.equal(r.status,200);assert.notDeepEqual(r.data.table.board[4],old);riverUsed=true;
        assert.equal((await post({action:'power'},b.token)).status,400);await new Promise(resolve=>setTimeout(resolve,1850));
      }else{const who=t.turn===a.user.id?a:b,personal=who===a?s:await get(b.token);assert.equal((await post({action:'bet',type:personal.table.legal.fullCall?'call':'check'},who.token)).status,200);}
      assert.ok(++steps<25);
    }
    assert.ok(riverUsed);assert.equal((await get(a.token)).table.powerLogs.length,2);
    r=await post({action:'surrender'},b.token);assert.equal(r.status,200);assert.equal(r.data.table.fantasy.status,'finished');
    const winner=await get(a.token);assert.equal(winner.user.balance,1010000);assert.equal(winner.fantasy.me.wins,1);assert.equal(winner.fantasy.me.played,1);
    assert.equal((await post({action:'surrender'},b.token)).status,400);await stop();await launch();assert.equal((await get(a.token)).user.balance,1010000);
    await post({action:'leave'},a.token);await post({action:'leave'},b.token);assert.equal((await get(a.token)).table,null);
    assert.equal((await get(a.token)).user.balance+(await get(b.token)).user.balance,2000000);
    // The alternative auction route is also reachable through the real API.
    r=await post({action:'create',mode:'fantasy',draftMode:'auction',blindSpeed:'turbo',tier:'Public',stakes:'micro',name:'Auction'},a.token);const auctionId=r.data.table.id;
    assert.equal(r.data.table.fantasy.blindInterval,3);
    assert.ok((await get(c.token)).tables.some(t=>t.id===auctionId&&t.mode==='fantasy'&&t.name==='Auction'));
    await post({action:'join',tableId:auctionId},b.token);await post({action:'beginDraft'},a.token);
    assert.equal((await post({action:'draft',type:'bid',amount:10000},a.token)).status,400);
    await post({action:'draft',type:'bid',amount:500},a.token);r=await post({action:'draft',type:'pass'},b.token);assert.equal(r.data.table.fantasy.status,'playing');assert.equal(r.data.table.players.find(p=>p.id===a.user.id).stack,9500);assert.equal(r.data.table.fantasy.auctionSink,500);
    // Once draft begins, public Fantasy tournament leaves the open lobby list.
    assert.ok(!(await get(c.token)).tables.some(t=>t.id===auctionId));
    // Verify turbo blind interval doubles on hand 4 (index 3).
    for(let h=0;h<4;h++){await post({action:'start'},a.token);const cur=await get(a.token);if(h===3)assert.equal(cur.table.bb,200);const turn=cur.table.turn===a.user.id?a:b;await post({action:'bet',type:'fold'},turn.token);}
    await post({action:'surrender'},b.token);await post({action:'leave'},a.token);await post({action:'leave'},b.token);
    // After all humans leave finished public Fantasy table, it is pruned.
    assert.ok(!(await get(c.token)).tables.some(t=>t.id===auctionId));
  }finally{if(child?.exitCode===null)await stop();rmSync(dir,{recursive:true,force:true});}
});

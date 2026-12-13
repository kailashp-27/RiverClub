import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeFantasy,beginDraft,draftAction,autoDraft,powerAvailability,usePower,resumeInterrupt,passRiver,finishFantasyHand,syncFantasy,seasonKey,botPower,shouldBotReplaceRiver,shouldAutoDeal} from '../fantasy.js';
import {startHand,act,legal,settle,botAction} from '../engine.js';
const cards=s=>s.split(' ').map(c=>({r:'23456789TJQKA'.indexOf(c[0])+2,s:c[1]}));
function table(n=3,method='snake'){
  const t={id:'test',players:Array.from({length:n},(_,seat)=>({id:String(seat),name:`P${seat}`,seat,stack:10000,cards:[],bot:false})),buyin:10000,sb:50,bb:100,phase:'waiting',hand:0,dealer:5,log:[]};initializeFantasy(t,method);return t;
}
function playing(n=3,roles=['oracle','illusionist','gambler']){
  const t=table(n);beginDraft(t);while(t.fantasy.status!=='playing')autoDraft(t);t.players.forEach((p,i)=>p.avatar=roles[i%roles.length]);return t;
}
function unpause(t){if(t.interrupt){t.interrupt.until=0;resumeInterrupt(t);}}
function checkDown(t){let moves=0;while(t.phase!=='complete'){if(t.interrupt)unpause(t);else if(t.powerWindow)passRiver(t,t.powerWindow.candidate);else{const p=t.players.find(p=>p.id===t.turn),l=legal(t,p);act(t,p.id,l.fullCall?'call':'check');}assert.ok(++moves<100);}}
function showdown(hands,board,totals=[3000,3000]){
  const t=playing(hands.length);startHand(t);t.board=cards(board);t.phase='river';
  t.players.forEach((p,i)=>Object.assign(p,{cards:cards(hands[i]),bet:0,total:totals[i],stack:10000-totals[i],inHand:true,folded:false}));return t;
}
test('six-seat snake reverses order and locks exactly one active avatar',()=>{
  const t=table(6);beginDraft(t);const picked=[];
  while(t.fantasy.status==='drafting'){picked.push(t.draft.turn);autoDraft(t);}
  assert.deepEqual(picked,['0','1','2','3','4','5','5','4','3','2','1','0']);assert.ok(t.players.every(p=>p.roster.length===2));
  while(t.fantasy.status==='selecting')autoDraft(t);assert.ok(t.players.every(p=>p.roster.includes(p.avatar)&&!p.powerUsed));assert.equal(t.phase,'waiting');
  assert.throws(()=>beginDraft(t));assert.throws(()=>draftAction(t,'0',{avatar:'oracle'}));
});
test('draft rejects wrong turns, unavailable picks, and unowned active personas',()=>{
  const t=table(2);beginDraft(t);const before=JSON.stringify(t);
  assert.throws(()=>draftAction(t,'1',{avatar:'oracle'}));assert.throws(()=>draftAction(t,'0',{avatar:'invented'}));assert.equal(JSON.stringify(t),before);
  while(t.fantasy.status==='drafting')autoDraft(t);
  const p=t.players.find(p=>p.id===t.draft.turn),missing=['oracle','gambler','thief','illusionist'].find(id=>!p.roster.includes(id));assert.throws(()=>draftAction(t,p.id,{avatar:missing}));
});
test('auction removes only the winning bid and protects the minimum stack',()=>{
  const t=table(3,'auction');beginDraft(t);
  const before=JSON.stringify(t);assert.throws(()=>draftAction(t,'0',{type:'bid',amount:10000}));assert.throws(()=>draftAction(t,'0',{type:'bid',amount:150}));assert.equal(JSON.stringify(t),before);
  draftAction(t,'0',{type:'bid',amount:1200});draftAction(t,'1',{type:'pass'});draftAction(t,'2',{type:'pass'});
  assert.equal(t.players[0].stack,8800);assert.equal(t.players[0].avatar,'oracle');assert.equal(t.fantasy.auctionSink,1200);
  while(t.fantasy.status!=='playing')autoDraft(t);assert.ok(t.players.every(p=>p.avatar));assert.equal(t.players.reduce((n,p)=>n+p.stack,0)+t.fantasy.auctionSink,30000);
});
test('auction auto-passes terminate without bids; all six players receive a persona',()=>{
  const t=table(6,'auction');beginDraft(t);let n=0;while(t.fantasy.status!=='playing'){autoDraft(t);assert.ok(++n<60);}assert.ok(t.players.every(p=>p.stack===10000&&p.roster.length===1));
});
test('Oracle reveals one card privately, pauses the clock, and stays single-use after restart',()=>{
  let t=playing();startHand(t);assert.equal(t.turn,'0');const before=JSON.stringify(t);
  assert.throws(()=>usePower(t,'1',{targetId:'0'}));assert.throws(()=>usePower(t,'0',{targetId:'0'}));assert.equal(JSON.stringify(t),before);
  usePower(t,'0',{targetId:'1'});assert.ok(t.players[1].cards.some(c=>JSON.stringify(c)===JSON.stringify(t.privateKnowledge['0'].card)));assert.equal(Object.keys(t.privateKnowledge).length,1);assert.equal(t.players[0].powerUsed,true);assert.equal(legal(t,t.players[0]),null);assert.ok(t.interrupt.remaining<=30000);assert.equal(t.deadline,null);
  t=JSON.parse(JSON.stringify(t));unpause(t);assert.ok(t.deadline>Date.now());assert.throws(()=>usePower(t,'0',{targetId:'2'}));assert.equal(t.powerLogs.length,1);
});
test('Illusionist consumes one deck card and permanently removes the selected card',()=>{
  const t=playing(3,['illusionist','oracle','thief']);startHand(t);const old={...t.players[0].cards[1]},replacement={...t.deck.at(-1)},length=t.deck.length;
  assert.throws(()=>usePower(t,'0',{cardIndex:2}));assert.equal(t.players[0].powerUsed,false);
  usePower(t,'0',{cardIndex:1});assert.deepEqual(t.players[0].cards[1],replacement);assert.deepEqual(t.discards,[old]);assert.equal(t.deck.length,length-1);
  const live=[...t.deck,...t.players.flatMap(p=>p.cards),...t.discards];assert.equal(new Set(live.map(c=>c.r+c.s)).size,live.length);unpause(t);assert.throws(()=>usePower(t,'0',{cardIndex:0}));
});
test('Gambler gets a river window before betting and can replace exactly once',()=>{
  const t=playing(2,['gambler','oracle']);startHand(t);
  while(!t.powerWindow){const p=t.players.find(p=>p.id===t.turn),l=legal(t,p);act(t,p.id,l.fullCall?'call':'check');}
  assert.equal(t.phase,'river');assert.equal(t.turn,null);assert.equal(t.players.reduce((n,p)=>n+p.bet,0),0);assert.throws(()=>act(t,'0','check'));
  const old={...t.board[4]},replacement={...t.deck.at(-1)};usePower(t,'0');assert.deepEqual(t.board[4],replacement);assert.ok(t.discards.some(c=>c.r===old.r&&c.s===old.s));unpause(t);assert.throws(()=>usePower(t,'0'));checkDown(t);assert.equal(t.board.length,5);
});
test('Gambler interrupts all-in runouts, passes safely, and multiple candidates resolve in order',()=>{
  const t=playing(2,['gambler','gambler']);t.players.forEach(p=>p.stack=100);startHand(t);act(t,t.turn,'call');assert.ok(t.powerWindow);assert.notEqual(t.phase,'complete');
  const first=t.powerWindow.candidate;assert.throws(()=>passRiver(t,first==='0'?'1':'0'));passRiver(t,first);assert.ok(t.powerWindow);usePower(t,t.powerWindow.candidate);assert.equal(t.phase,'complete');assert.equal(t.players.reduce((n,p)=>n+p.stack,0),200);
});
test('expired river and betting windows reject powers without consuming them',()=>{
  const t=playing(2,['gambler','oracle']);startHand(t);
  while(!t.powerWindow){const p=t.players.find(p=>p.id===t.turn),l=legal(t,p);act(t,p.id,l.fullCall?'call':'check');}
  t.powerWindow.until=Date.now()-1;assert.throws(()=>usePower(t,t.powerWindow.candidate));assert.equal(t.players[0].powerUsed,false);passRiver(t,t.powerWindow.candidate);checkDown(t);
  const s=playing();startHand(s);s.deadline=Date.now()-1;assert.throws(()=>usePower(s,'0',{targetId:'1'}));assert.equal(s.players[0].powerUsed,false);
});
test('Thief folds only against a qualifying all-in and takes 10% of the main pot',()=>{
  const t=playing(3,['thief','oracle','oracle']);startHand(t);assert.equal(powerAvailability(t,t.players[0]).available,false);assert.throws(()=>usePower(t,'0'));
  Object.assign(t.players[0],{stack:7000,bet:3000,total:3000});Object.assign(t.players[1],{stack:7000,bet:3000,total:3000});Object.assign(t.players[2],{stack:0,bet:6000,total:6000});t.currentBet=6000;t.minRaise=3000;t.turn='0';
  usePower(t,'0');assert.equal(t.players[0].folded,true);unpause(t);checkDown(t);
  assert.equal(t.result.pots[0].amount,15000);assert.equal(t.result.steals['0'],1500);assert.equal(t.players[0].stack,8500);assert.equal(Object.values(t.result.payouts).reduce((n,v)=>n+v,0),15000);assert.equal(t.result.hands['0'],undefined);assert.equal(t.fantasy.events.find(e=>e.playerId==='0'&&e.kind==='power').points,10);
});
test('Thief respects side pots and splits; ordinary pot winners are paid after the steal',()=>{
  const t=showdown(['2c 3d','Qs Qd','Ks Kd','As Ad'],'2h 5s 8c Th Jd',[3000,3000,5000,5000]);t.players[0].folded=true;t.rakeClaims=['0'];settle(t);
  assert.equal(t.result.steals['0'],1200);assert.equal(t.result.awards['3'],14800);assert.equal(t.result.pots[1].distributed,4000);assert.equal(t.result.payouts['0'],1200);
});
test('cracking Aces scores 20; counterfactual power win adds 10 only above 50 BB',()=>{
  const t=showdown(['Kc Kd','As Ad'],'Kh 3s 4d 8c 9s');t.handSecrets.uses=[{id:'swap',actor:'0',avatar:'illusionist',oldCards:cards('2c 7d')}];settle(t);
  assert.equal(t.players[0].fp,30);assert.deepEqual(t.fantasy.events.filter(e=>e.playerId==='0').map(e=>e.points),[20,10]);const n=t.fantasy.events.length;finishFantasyHand(t);assert.equal(t.fantasy.events.length,n);
  const small=showdown(['Kc Kd','As Ad'],'Kh 3s 4d 8c 9s',[2500,2500]);small.handSecrets.uses=[{id:'scan',actor:'0',avatar:'oracle'}];settle(small);assert.equal(small.players[0].fp,20);
});
test('folded contributions cannot evade or inflate the 50-BB real-pot scoring threshold',()=>{
  const t=showdown(['Kc Kd','As Ad','2h 7d'],'Kh 3s 4d 8c 9s',[3000,3000,100]);t.players[2].folded=true;t.handSecrets.uses=[{id:'scan',actor:'0',avatar:'oracle'}];settle(t);
  assert.equal(t.result.pots.length,1);assert.equal(t.result.pots[0].amount,6100);assert.equal(t.players[0].fp,30);
});
test('multiple Thieves split off each 10% exactly once before a tied main-pot payout',()=>{
  const t=showdown(['2c 3d','4c 5d','6c 7d','8c 9d'],'As Ks Qs Js Ts',[3000,3000,3000,3000]);t.players[0].folded=true;t.players[1].folded=true;t.rakeClaims=['0','1'];settle(t);
  assert.deepEqual(t.result.steals,{'0':1200,'1':1200});assert.equal(t.result.awards['2'],4800);assert.equal(t.result.awards['3'],4800);assert.equal(Object.values(t.result.payouts).reduce((n,v)=>n+v,0),12000);
});
test('winning without showdown scores 5 but tied boards and folded Aces do not crack Aces',()=>{
  const t=playing(2);startHand(t);act(t,t.turn,'fold');assert.equal(t.fantasy.events.length,1);assert.equal(t.fantasy.events[0].points,5);
  const tie=showdown(['As Ad','Kc Kd'],'2h 3h 4h 5h 6h');settle(tie);assert.equal(tie.fantasy.events.length,0);
});
test('Gambler scores a counterfactual win only when the new river changes the winner',()=>{
  const t=showdown(['Ks Kc','As Ad'],'2h 3d 4s 9c Kh');t.handSecrets.uses=[{id:'river',actor:'0',avatar:'gambler',oldRiver:cards('8d')[0]}];settle(t);assert.equal(t.players[0].fp,30);
  const unchanged=showdown(['Ks Kc','As Ad'],'2h 3d 4s 9c Kh');unchanged.handSecrets.uses=[{id:'river',actor:'0',avatar:'gambler',oldRiver:cards('Kd')[0]}];settle(unchanged);assert.equal(unchanged.players[0].fp,20);
});
test('season points and tournament prizes settle exactly once, including after persistence',()=>{
  let t=showdown(['Ks Kc','As Ad'],'2h 3d 4s 9c Kh',[10000,10000]);settle(t);assert.equal(t.fantasy.status,'finished');assert.equal(t.players[0].place,1);assert.equal(t.players[1].place,2);
  const state={users:{'0':{balance:0,name:'P0'},'1':{balance:0,name:'P1'}}};syncFantasy(t,state);assert.equal(state.users['0'].balance,20000);assert.equal(state.seasons[t.fantasy.season].entries['0'].points,20);
  t=JSON.parse(JSON.stringify(t));syncFantasy(t,state);assert.equal(state.users['0'].balance,20000);assert.equal(state.seasons[t.fantasy.season].entries['0'].wins,1);assert.equal(state.seasons[t.fantasy.season].entries['0'].played,1);
  assert.equal(seasonKey(Date.parse('2026-10-31T18:29:00Z')),'2026-10');assert.equal(seasonKey(Date.parse('2026-10-31T18:30:00Z')),'2026-11');
});
test('bots can start and finish a tournament after the only human surrenders before the first deal',()=>{
  const t=playing();t.players[1].bot=true;t.players[2].bot=true;assert.equal(shouldAutoDeal(t),false);
  t.players[0].eliminated=true;t.players[0].stack=0;assert.equal(t.phase,'waiting');assert.equal(shouldAutoDeal(t),true);
  startHand(t);assert.equal(shouldAutoDeal(t),false);checkDown(t);assert.equal(shouldAutoDeal(t),t.fantasy.status==='playing');
  t.fantasy.status='finished';assert.equal(shouldAutoDeal(t),false);
});
test('ten complete bot tournaments conserve chips, finish drafts, and never reuse powers',()=>{
  for(const method of ['snake','auction'])for(let n=2;n<=6;n++){
    const t=table(n,method);t.players.forEach(p=>p.bot=true);beginDraft(t);let steps=0;
    while(t.fantasy.status!=='playing'){autoDraft(t);assert.ok(++steps<200);}
    while(t.fantasy.status!=='finished'){
      startHand(t);let moves=0;
      while(t.phase!=='complete'){
        if(t.interrupt)unpause(t);else if(t.powerWindow){const id=t.powerWindow.candidate;if(Math.random()<.5)usePower(t,id);else passRiver(t,id);}else{const p=t.players.find(p=>p.id===t.turn);if(!botPower(t,p))botAction(t,p);}assert.ok(++moves<300);
      }
      assert.equal(t.players.reduce((n,p)=>n+p.stack,0)+t.fantasy.auctionSink,n*10000);assert.ok(t.hand<120);
    }
    assert.equal(new Set(t.powerLogs?.map(p=>p.actor)).size,t.powerLogs?.length||0);assert.equal(new Set(t.fantasy.events.map(e=>e.id)).size,t.fantasy.events.length);
  }
});

test('bot river replacement keeps strong made hands and Illusionist/Thief preserve premiums',()=>{
  const t=playing(3,['gambler','illusionist','thief']);
  t.board=cards('As Ks 7d 2c 4h');
  assert.equal(shouldBotReplaceRiver({board:t.board},{cards:cards('Ac Kh')}),false);
  assert.equal(shouldBotReplaceRiver({board:t.board},{cards:cards('Ad 9d')}),false);
  startHand(t);
  const ill=t.players.find(p=>p.avatar==='illusionist');
  if(ill){ill.cards=cards('As Ad');t.turn=ill.id;t.phase='preflop';assert.equal(botPower(t,ill),false);}
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deck,rank5,evaluate,startHand,act,legal,botAction,botStrength,settle,describeHand} from '../engine.js';
import {rankings,exampleCards} from '../public/table-ui.js';
const cards=s=>s.split(' ').map(s=>({r:'23456789TJQKA'.indexOf(s[0])+2,s:s[1]}));
function table(stacks=[10000,10000,10000]){return {players:stacks.map((stack,seat)=>({id:String(seat),name:`P${seat}`,seat,stack})),sb:50,bb:100,phase:'waiting',hand:0,dealer:5,log:[]};}
test('deck contains 52 unique cards',()=>{const d=deck();assert.equal(d.length,52);assert.equal(new Set(d.map(c=>c.r+c.s)).size,52);});
test('live hand labels distinguish starting cards, best five, and royal flush',()=>{
  assert.equal(describeHand(cards('As Kd')).detail,'Ace high');assert.equal(describeHand(cards('Qs Qh')).label,'One pair');assert.equal(describeHand(cards('Qs Qh')).starting,true);
  const h=describeHand(cards('2d 3h As Ks Qs Js Ts'));assert.equal(h.label,'Royal flush');assert.equal(h.cards.length,5);assert.ok(h.cards.every(c=>c.s==='s'));assert.equal(h.starting,false);
  assert.equal(describeHand(cards('As 2d 3s 4h 5c Kc Qc')).detail,'5-high straight');
  assert.equal(describeHand(cards('Ah Ad As Kh Kd 2c 3c')).detail,'Aces full of Kings');
});
test('all ten illustrated hand-guide examples match the poker evaluator',()=>{
  assert.equal(rankings.length,10);
  for(const [label,text] of rankings){const sample=exampleCards(text);assert.equal(sample.length,5);assert.equal(new Set(sample.map(c=>c.r+c.s)).size,5);assert.equal(describeHand(sample).label,label);}
});
test('actions have structured labels for live seats and retain their street',()=>{
  const t=table();startHand(t);act(t,'0','raise',200);assert.equal(t.lastMove.type,'raise');assert.equal(t.lastMove.to,200);assert.equal(t.lastMove.street,'preflop');assert.equal(t.players[0].lastMove.id,'0');
  act(t,'1','call');act(t,'2','call');assert.equal(t.phase,'flop');assert.equal(t.players[1].lastMove.street,'preflop');act(t,t.turn,'check',undefined,{timeout:true});assert.equal(t.lastMove.type,'check');assert.equal(t.lastMove.timeout,true);assert.equal(t.lastMove.street,'flop');
});
test('all nine hand categories and ace-low straight rank correctly',()=>{
  ['As Kd 9s 8h 2c','As Ad 9s 8h 2c','As Ad 9s 9h 2c','As Ad Ac 8h 2c','As 2d 3s 4h 5c','As Js 9s 8s 2s','As Ad Ac 8h 8c','As Ad Ac Ah 2c','9s Ts Js Qs Ks'].forEach((s,i)=>assert.equal(rank5(cards(s))[0],i));
  assert.deepEqual(rank5(cards('As 2d 3s 4h 5c')),[4,5]);
  assert.deepEqual(evaluate(cards('As Ad Ac Ks Kd Kh 2s')),[6,14,13]);
  assert.deepEqual(evaluate(cards('As Ks Qs Js Ts 2d 3c')),[8,14]);
});
test('heads-up button posts small blind and acts first preflop, last postflop',()=>{
  const t=table([10000,10000]);startHand(t);assert.equal(t.dealer,0);assert.equal(t.players[0].bet,50);assert.equal(t.turn,'0');act(t,'0','call');assert.equal(t.turn,'1');act(t,'1','check');assert.equal(t.phase,'flop');assert.equal(t.turn,'1');
});
test('wrong turn, under-raise, check facing bet, and excess raise reject without taking chips',()=>{
  const t=table();startHand(t);const id=t.turn;const before=JSON.stringify(t);
  assert.throws(()=>act(t,'missing','fold'));assert.throws(()=>act(t,id,'raise',150));assert.throws(()=>act(t,id,'check'));assert.throws(()=>act(t,id,'raise',1000000));assert.equal(JSON.stringify(t),before);
});
test('big blind retains option after calls',()=>{
  const t=table();startHand(t);act(t,t.turn,'call');act(t,t.turn,'call');assert.equal(t.phase,'preflop');assert.equal(legal(t,t.players.find(p=>p.id===t.turn)).fullCall,0);act(t,t.turn,'check');assert.equal(t.phase,'flop');
});
test('short big blind does not reduce minimum preflop bring-in',()=>{
  const t=table([10000,10000,30]);startHand(t);assert.equal(t.currentBet,100);assert.equal(legal(t,t.players[0]).fullCall,100);
});
test('short all-in does not reopen raising for a player who already acted',()=>{
  const t=table([10000,10000,250]);startHand(t);act(t,'0','raise',200);act(t,'1','call');act(t,'2','raise',250);assert.equal(t.turn,'0');assert.equal(legal(t,t.players[0]).canRaise,false);act(t,'0','call');assert.equal(legal(t,t.players[1]).canRaise,false);act(t,'1','call');assert.equal(t.phase,'flop');
});
test('full raise reopens action',()=>{
  const t=table();startHand(t);act(t,'0','raise',200);act(t,'1','raise',400);act(t,'2','call');assert.equal(t.turn,'0');assert.equal(legal(t,t.players[0]).canRaise,true);assert.equal(legal(t,t.players[0]).minRaiseTo,600);
});
test('fold win preserves chips and completes immediately',()=>{
  const t=table();startHand(t);act(t,t.turn,'fold');act(t,t.turn,'fold');assert.equal(t.phase,'complete');assert.equal(t.board.length,0);assert.equal(t.players.reduce((s,p)=>s+p.stack,0),30000);assert.equal(t.result.showdown,false);
});
test('all-in runout completes five-card board with no pointless betting',()=>{
  const t=table([100,100]);startHand(t);act(t,t.turn,'call');assert.equal(t.phase,'complete');assert.equal(t.board.length,5);assert.equal(t.players.reduce((s,p)=>s+p.stack,0),200);
});
test('a short all-in big blind already covered by the small blind runs out automatically',()=>{
  const t=table([10000,30]);startHand(t);assert.equal(t.phase,'complete');assert.equal(t.board.length,5);assert.equal(t.players.reduce((s,p)=>s+p.stack,0),10030);
});
test('multiple short all-ins cumulatively reopen action after a full raise amount',()=>{
  const t=table([10000,250,300,10000]);startHand(t);act(t,'3','raise',200);act(t,'0','call');act(t,'1','raise',250);act(t,'2','raise',300);assert.equal(t.turn,'3');assert.equal(legal(t,t.players[3]).canRaise,true);assert.equal(legal(t,t.players[3]).minRaiseTo,400);
});
test('side pots, uncalled refund, and folded contributions',()=>{
  const t=table([0,0,0,0]);t.board=cards('2s 3d 7c 9h Js');t.dealer=0;
  const hands=['As Ad','Ks Kd','Qs Qd','Ts Td'],totals=[100,300,500,300];
  t.players.forEach((p,i)=>Object.assign(p,{cards:cards(hands[i]),total:totals[i],inHand:true,folded:i===3}));settle(t);
  assert.deepEqual(t.players.map(p=>p.stack),[400,600,200,0]);assert.equal(t.result.pots.length,2);
  assert.deepEqual(t.result.awards,{'0':400,'1':600});assert.deepEqual(t.result.refunds,{'2':200});
});
test('odd split chips go clockwise from dealer',()=>{
  const t=table([0,0,0]);t.board=cards('As Ks Qs Js Ts');t.dealer=0;
  t.players.forEach((p,i)=>Object.assign(p,{cards:cards(['2d 3d','4d 5d','6d 7d'][i]),total:1,inHand:true,folded:i===2}));settle(t);assert.deepEqual(t.players.map(p=>p.stack),[1,2,0]);
});
test('small folded contributions do not split a real main pot into artificial side pots',()=>{
  const t=table([0,0,0]);t.board=cards('2s 3d 7c 9h Js');t.dealer=0;
  t.players.forEach((p,i)=>Object.assign(p,{cards:cards(['As Ad','Ks Kd','Qs Qd'][i]),total:[100,300,300][i],inHand:true,folded:i===0}));settle(t);
  assert.equal(t.result.pots.length,1);assert.equal(t.result.pots[0].amount,700);assert.equal(t.result.awards['1'],700);
});
test('500 simulated bot hands maintain legal action and chip conservation',()=>{
  for(let h=0;h<500;h++){
    const t=table(Array.from({length:2+h%5},(_,i)=>51+((h*103+i*317)%20000))),total=t.players.reduce((s,p)=>s+p.stack,0);startHand(t);let moves=0;
    while(t.phase!=='complete'){const p=t.players.find(p=>p.id===t.turn);assert.ok(p);botAction(t,p);assert.ok(++moves<500);assert.ok(t.players.every(p=>p.stack>=0&&Number.isInteger(p.stack)));}
    assert.equal(t.players.reduce((s,p)=>s+p.stack,0),total);assert.ok([0,3,4,5].includes(t.board.length));
    const exposed=t.players.filter(p=>p.inHand).flatMap(p=>p.cards).concat(t.board);assert.equal(new Set(exposed.map(c=>c.r+c.s)).size,exposed.length);
  }
});

test('botStrength recognizes suited connectors and postflop flush or straight draws',()=>{
  assert.equal(botStrength(cards('As Ad')),3);
  assert.equal(botStrength(cards('8s 7s')),1);
  assert.equal(botStrength(cards('7d 2c')),0);
  assert.equal(botStrength(cards('Ah 9h'),cards('2h 5h Kd')),1);
  assert.equal(botStrength(cards('8c 9d'),cards('7s Th 2c')),1);
});

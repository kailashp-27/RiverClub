import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID, randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {startHand,act,legal,botAction,log,describeHand} from './engine.js';
import {STARTING_BALANCE,DAILY_BONUS,nextNoon,initializeWallet,creditDailyBonus} from './wallet.js';
import {initializeFantasy,beginDraft,draftAction,autoDraft,powerAvailability,usePower,passRiver,botPower,shouldBotReplaceRiver,resumeInterrupt,syncFantasy,seasonKey,finishTournament,shouldAutoDeal} from './fantasy.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const dataDir=process.env.DATA_DIR||path.join(root,'data'); fs.mkdirSync(dataDir,{recursive:true});
const saveFile=path.join(dataDir,'state.json');
const presets=[['Table 01','Public',50,100,10000],['Table 02','Public',100,200,20000],['Table 03','Public',500,1000,100000]];
const newTable=(name,sb,bb,buyin,tier='Private',preset=false)=>({id:randomBytes(4).toString('hex'),name,tier,preset,sb,bb,buyin,players:[],phase:'waiting',hand:0,dealer:5,board:[],log:[],owner:null,autoDeal:false,autoDealAt:null,created:Date.now()});
let state={users:{},tables:presets.map(([name,tier,sb,bb,buyin])=>newTable(name,sb,bb,buyin,tier,true))};
if(fs.existsSync(saveFile)) state=JSON.parse(fs.readFileSync(saveFile,'utf8'));
for(const u of Object.values(state.users)) initializeWallet(u);
state.tables.filter((t,i)=>t.preset||(i<3&&t.tier!=='Private'&&!t.custom)).forEach((t,i)=>{t.name=`Table ${String(i+1).padStart(2,'0')}`;t.tier='Public';t.preset=true;});
const pruneTables=()=>{state.tables=state.tables.filter(t=>t.preset||t.players.some(p=>!p.bot&&!p.left));};
const save=()=>{fs.writeFileSync(saveFile+'.tmp',JSON.stringify(state));fs.renameSync(saveFile+'.tmp',saveFile);};
const streams=new Map(); const botNames=['Atlas','Luna','Maverick','Cleo','Ace','Nova'];
const seated=id=>state.tables.find(t=>t.players.some(p=>p.id===id&&!p.left));
function view(t,id) {
  const me=t.players.find(p=>p.id===id);
  return {...t,deck:undefined,handSecrets:undefined,privateKnowledge:undefined,discards:undefined,intel:t.privateKnowledge?.[id]||null,power:powerAvailability(t,me),handInfo:me?.cards?.length?describeHand([...me.cards,...t.board]):null,owner:t.owner===id,log:undefined,feed:(t.log||[]).slice(0,30),players:t.players.map(p=>({...p,cards:p.id===id||(t.result?.showdown&&p.inHand&&!p.folded)?p.cards:p.cards?.map(()=>null)})),legal:legal(t,me),pot:t.phase==='complete'?t.pot:t.players.reduce((s,p)=>s+(p.total||0),0)};
}
function snapshot(id) {
  const u=state.users[id],t=seated(id);
  const season=seasonKey(),leaderboard=Object.values(state.seasons?.[season]?.entries||{}).sort((a,b)=>b.points-a.points||b.wins-a.wins||a.name.localeCompare(b.name)).map(({awards,...e},i)=>({...e,rank:i+1}));
  const history=Object.fromEntries(Object.entries(state.seasons||{}).map(([key,value])=>[key,Object.values(value.entries).sort((a,b)=>b.points-a.points||b.wins-a.wins||a.name.localeCompare(b.name)).slice(0,50).map(({awards,...e},i)=>({...e,rank:i+1}))]));
  return {fantasy:{season,history,leaderboard:leaderboard.slice(0,50),me:leaderboard.find(e=>e.id===id)||null,awards:state.seasons?.[season]?.entries[id]?.awards||[]},user:{id,name:u.name,balance:u.balance,bonusCount:u.bonusCount,dailyBonus:DAILY_BONUS,nextBonusAt:nextNoon(u.lastBonusAt)},tables:state.tables.filter(t=>t.tier!=='Private'&&(t.mode!=='fantasy'||t.fantasy?.status==='lobby')).map(t=>({id:t.id,name:t.name,tier:t.tier,mode:t.mode||'classic',method:t.fantasy?.method||null,sb:t.sb,bb:t.bb,buyin:t.buyin,seats:t.players.length,bots:t.players.filter(p=>p.bot).length,phase:t.phase})),table:t?view(t,id):null};
}
function broadcast(){for(const t of state.tables)syncFantasy(t,state);pruneTables();save(); for(const [id,set] of streams) for(const res of set) res.write(`data: ${JSON.stringify(snapshot(id))}\n\n`); }
function creditDueBonuses(){let changed=false;for(const u of Object.values(state.users))if(creditDailyBonus(u))changed=true;if(changed)broadcast();}
creditDueBonuses();for(const t of state.tables)syncFantasy(t,state);pruneTables();save();
const cleanName=(v,max=24)=>String(v||'').trim().replace(/[<>\x00-\x1f]/g,'').slice(0,max);
function join(t,u){
  if(seated(u.id)) throw Error('Leave your current table first.');
  if(t.mode==='fantasy'&&t.fantasy.status!=='lobby')throw Error('This tournament has started. Create a new tournament to join.');
  if(t.players.length>=6) throw Error('This table is full.');
  if(u.balance<t.buyin) throw Error('Insufficient play balance. Choose a smaller buy-in or wait for your daily bonus.');
  const seat=Array.from({length:6},(_,i)=>i).find(s=>!t.players.some(p=>p.seat===s));
  u.balance-=t.buyin;
  t.players.push({id:u.id,name:u.name,seat,stack:t.mode==='fantasy'?10000:t.buyin,bot:false,cards:[],inHand:false,bet:0,total:0});
  if(!t.owner) t.owner=u.id;
  log(t,`${u.name} joined the table`);
}
const active=t=>!['waiting','complete'].includes(t.phase);
function command(u,body){
  let t=seated(u.id);
  switch(body.action){
    case 'profile': {
      const name=cleanName(body.name); if(name.length<2) throw Error('Use at least two characters.');
      u.name=name; if(t) t.players.find(p=>p.id===u.id).name=name; break;
    }
    case 'join': t=state.tables.find(x=>x.id===body.tableId); if(!t) throw Error('Table not found.'); join(t,u); break;
    case 'create': {
      if(seated(u.id)) throw Error('Leave your current table first.');
      const stakes={micro:[25,50,5000],low:[50,100,10000],mid:[100,200,20000],high:[500,1000,100000]}[body.stakes];
      if(!stakes) throw Error('Choose a stakes level.');
      if(body.mode&&!['classic','fantasy'].includes(body.mode))throw Error('Choose classic or fantasy.');
      const tier=body.tier==='Public'?'Public':'Private';
      const speeds={turbo:3,standard:5,deep:8};
      const blindInterval=speeds[body.blindSpeed]??Number(body.blindSpeed||5);
      t=newTable(cleanName(body.name,32)||`${u.name}’s table`,...stakes,tier);t.custom=true;if(body.mode==='fantasy'){initializeFantasy(t,body.draftMode||'snake',blindInterval);t.sb=50;t.bb=100;}join(t,u); state.tables.push(t); break;
    }
    case 'bot': {
      if(!t||t.owner!==u.id) throw Error('Only the host can add bots.');
      if(active(t)||t.mode==='fantasy'&&t.fantasy.status!=='lobby') throw Error('Add bots before the tournament draft.');
      if(t.players.length>=6) throw Error('All seats are taken.');
      const seat=Array.from({length:6},(_,i)=>i).find(s=>!t.players.some(p=>p.seat===s));
      const name=botNames.find(n=>!t.players.some(p=>p.name===n))||'Bot';
      t.players.push({id:randomUUID(),name,seat,stack:t.mode==='fantasy'?10000:t.buyin,bot:true,cards:[],inHand:false,bet:0,total:0}); log(t,`${name} (bot) joined`); break;
    }
    case 'removeBot': if(!t||t.owner!==u.id||active(t)||t.mode==='fantasy'&&t.fantasy.status!=='lobby') throw Error('Remove bots before drafting.'); t.players=t.players.filter(p=>!p.bot||p.id!==body.id); break;
    case 'beginDraft':if(!t||t.owner!==u.id||t.mode!=='fantasy')throw Error('Only the fantasy host can start the draft.');beginDraft(t);break;
    case 'draft':if(!t||t.mode!=='fantasy')throw Error('Join a fantasy tournament first.');if(Date.now()>t.draft?.deadline)throw Error('Your draft clock expired.');draftAction(t,u.id,body);break;
    case 'power':if(!t)throw Error('Join a table first.');usePower(t,u.id,body);break;
    case 'passPower':if(!t)throw Error('Join a table first.');passRiver(t,u.id);break;
    case 'surrender':{
      if(!t||t.mode!=='fantasy'||t.fantasy.status!=='playing'||active(t))throw Error('Surrender between hands in a running tournament.');
      const p=t.players.find(p=>p.id===u.id);if(p.eliminated)throw Error('Already eliminated.');
      p.place=t.players.filter(p=>!p.eliminated).length;p.eliminated=true;t.fantasy.forfeited=(t.fantasy.forfeited||0)+p.stack;p.stack=0;finishTournament(t);break;
    }
    case 'start': if(!t||t.owner!==u.id) throw Error('Only the host can deal.'); if(active(t)) throw Error('A hand is already in progress.'); t.autoDealAt=null; startHand(t); break;
    case 'chat': {
      if(!t) throw Error('Join a table first.');
      const text=cleanName(body.text,120); if(!text) throw Error('Enter a message.');
      log(t,text,{chat:true,author:u.name}); break;
    }
    case 'autoDeal': {
      if(!t||t.owner!==u.id) throw Error('Only the host can toggle auto-deal.');
      t.autoDeal=!t.autoDeal;
      const canDeal=t.autoDeal&&['waiting','complete'].includes(t.phase)&&(t.mode!=='fantasy'||t.fantasy.status==='playing')&&t.players.filter(p=>p.stack>0).length>=2;
      t.autoDealAt=canDeal?Date.now()+4000:null;
      break;
    }
    case 'bet': if(!t) throw Error('Join a table first.'); act(t,u.id,body.type,body.amount); break;
    case 'rebuy': {
      if(t?.mode==='fantasy')throw Error('Tournament rebuys are disabled.');
      if(!t||active(t)) throw Error('Rebuy between hands.'); const p=t.players.find(p=>p.id===u.id),cost=t.buyin-p.stack;
      if(cost<=0) throw Error('Your stack is already at the table buy-in.'); if(u.balance<cost) throw Error('Insufficient wallet balance.'); u.balance-=cost; p.stack+=cost; break;
    }
    case 'leave': {
      if(!t) break;
      const p=t.players.find(p=>p.id===u.id);
      if(t.mode==='fantasy'){
        if(t.fantasy.status==='lobby'){u.balance+=t.buyin;t.players=t.players.filter(p=>p.id!==u.id);}
        else{if(!p.eliminated&&t.fantasy.status!=='finished')throw Error('Finish the tournament or surrender between hands before leaving.');p.left=true;}
        if(t.owner===u.id)t.owner=t.players.find(p=>!p.bot&&!p.left)?.id||null;
        break;
      }
      if(active(t)&&p.inHand) throw Error('Finish this hand before cashing out.');
      u.balance+=p.stack; t.players=t.players.filter(p=>p.id!==u.id);
      if(t.owner===u.id) t.owner=t.players.find(p=>!p.bot)?.id||null;
      if(!t.owner) { t.players=[]; t.phase='waiting'; t.board=[]; t.result=null; t.turn=null; t.autoDeal=false; t.autoDealAt=null; }
      break;
    }
    default: throw Error('Unknown command.');
  }
  broadcast(); return snapshot(u.id);
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')) {
      if(req.method==='POST'&&req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`&&req.headers.origin!==`https://${req.headers.host}`) return json(res,403,{error:'Origin not allowed.'});
      let body={};
      if(req.method==='POST'){let raw=''; for await(const chunk of req){raw+=chunk;if(raw.length>8192) return json(res,413,{error:'Request too large.'});} body=JSON.parse(raw||'{}');}
      if(url.pathname==='/api/session'&&req.method==='POST'){
        let u=Object.values(state.users).find(x=>x.token===body.token);
        if(!u){const id=randomUUID();u={id,token:randomBytes(32).toString('hex'),name:cleanName(body.name)||'You',balance:STARTING_BALANCE};initializeWallet(u);state.users[id]=u;save();}
        creditDueBonuses();
        return json(res,200,{token:u.token,...snapshot(u.id)});
      }
      const token=req.headers.authorization?.replace('Bearer ','');
      const u=Object.values(state.users).find(x=>x.token===token);
      if(!u) return json(res,401,{error:'Please reconnect.'});
      creditDueBonuses();
      if(url.pathname==='/api/state') return json(res,200,snapshot(u.id));
      if(url.pathname==='/api/events') {
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
        if(!streams.has(u.id)) streams.set(u.id,new Set()); streams.get(u.id).add(res);
        res.write(`data: ${JSON.stringify(snapshot(u.id))}\n\n`);
        req.on('close',()=>{streams.get(u.id)?.delete(res);if(!streams.get(u.id)?.size)streams.delete(u.id);});return;
      }
      if(url.pathname==='/api/action'&&req.method==='POST') return json(res,200,command(u,body));
      return json(res,404,{error:'Unknown endpoint.'});
    }
    const pathname=url.pathname==='/'?'/index.html':url.pathname;
    if(!['/index.html','/app.js','/table-ui.js','/fantasy-catalog.js','/fantasy-ui.js','/styles.css'].includes(pathname)) {res.writeHead(404);return res.end('Not found');}
    const content=fs.readFileSync(path.join(root,'public',pathname));
    res.writeHead(200,{'Content-Type':pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'text/html','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; script-src 'self'"});res.end(content);
  }catch(e){json(res,400,{error:e.message});}
});
const timers=new Map();
setInterval(()=>{
  creditDueBonuses();
  for(const t of state.tables){
    if(t.mode==='fantasy'){
      if(shouldAutoDeal(t)){
        if(!timers.has(t.id))timers.set(t.id,{key:'auto-deal',at:Date.now()+2000});
        if(Date.now()>timers.get(t.id).at){startHand(t);timers.delete(t.id);broadcast();}continue;
      }
      if(['drafting','selecting'].includes(t.fantasy.status)){
        const p=t.players.find(p=>p.id===t.draft.turn),key=`draft:${t.fantasy.id}:${t.fantasy.status}:${t.draft.step}:${t.draft.turn}:${t.draft.deadline}`;
        if(timers.get(t.id)?.key!==key)timers.set(t.id,{key,at:Date.now()+1000});
        if(p?.bot&&Date.now()>timers.get(t.id).at||Date.now()>t.draft.deadline){autoDraft(t);timers.delete(t.id);broadcast();}continue;
      }
      if(t.interrupt){if(resumeInterrupt(t))broadcast();continue;}
      if(t.powerWindow){
        const p=t.players.find(p=>p.id===t.powerWindow.candidate),key=`river:${t.hand}:${p.id}:${t.powerWindow.until}`;
        if(timers.get(t.id)?.key!==key)timers.set(t.id,{key,at:Date.now()+1000});
        if(p.bot&&Date.now()>timers.get(t.id).at||Date.now()>t.powerWindow.until){if(p.bot&&Date.now()<=t.powerWindow.until&&shouldBotReplaceRiver(t,p))usePower(t,p.id);else passRiver(t,p.id);timers.delete(t.id);broadcast();}continue;
      }
    }
    if(t.autoDeal&&['waiting','complete'].includes(t.phase)&&(t.mode!=='fantasy'||t.fantasy.status==='playing')&&t.players.filter(p=>p.stack>0).length>=2){
      if(!t.autoDealAt){t.autoDealAt=Date.now()+4000;broadcast();}
      else if(Date.now()>=t.autoDealAt){t.autoDealAt=null;startHand(t);timers.delete(t.id);broadcast();}
      continue;
    } else if(t.autoDealAt){t.autoDealAt=null;}
    if(!active(t)||!t.turn) {timers.delete(t.id);continue;}
    const p=t.players.find(p=>p.id===t.turn);
    if(p?.bot){
      const key=`${t.hand}:${t.phase}:${t.turn}:${t.log[0]?.at}`;
      if(timers.get(t.id)?.key!==key) timers.set(t.id,{key,at:Date.now()+900+Math.random()*1100});
      if(Date.now()>=timers.get(t.id).at){if(t.mode!=='fantasy'||!botPower(t,p))botAction(t,p);timers.delete(t.id);broadcast();}
    } else if(Date.now()>t.deadline){act(t,p.id,legal(t,p).fullCall?'fold':'check',undefined,{timeout:true});broadcast();}
  }
},250).unref();
setInterval(()=>{for(const set of streams.values())for(const res of set)res.write(': keepalive\n\n');},15000).unref();
const port=Number(process.env.PORT)||3000;
server.listen(port,'0.0.0.0',()=>console.log(`River Club is ready: http://localhost:${port}`));

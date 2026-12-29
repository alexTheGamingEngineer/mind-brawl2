// Server di gioco: calcola le partite al posto dei telefoni.
// Uso: server.js, package.json e index.html nella stessa cartella, poi: npm install && npm start
const fs=require('fs'),vm=require('vm'),http=require('http'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const code=[...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n;\n')+`
;globalThis.srv={
 join(id,n,j){peers={...peers,[id]:{n,j:Number.isFinite(j)?j:Date.now(),in:[0,0,0,0,0,9]}};if(!S)lobby()},
 leave(id){const o={...peers};delete o[id];peers=o},
 input(id,a){if(peers[id])peers[id].in=a},
 cmd(id,c,v){if(real()[0]!==id||!S)return;if(c=="start"){const r=[3,5,7,10].includes(v&&v.rounds)?v.rounds:5;pick=v&&v.pick!="lobby"&&Object.hasOwn(MAPS,v.pick)?v.pick:"*";startMatch(r)}else if(c=="bot")S.bots=Math.max(0,Math.min(9,S.bots+(v>0?1:-1)));else if(c=="stop")lobby()},
 tick(dt){if(S)step(dt)},state(){return S?JSON.stringify(pack()):null}};`;
const script=new vm.Script(code);
// il codice del gioco gira senza grafica: tutto ciò che è del browser è finto
const fake=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:k===Symbol.iterator?function*(){}:k==='length'?0:(t['_'+String(k)]??=fake()),set:(t,k,v)=>(t['_'+String(k)]=v,true),apply:()=>fake(),construct:()=>fake()});
function makeGame(){
  const c={console,TextEncoder,performance,URLSearchParams,devicePixelRatio:1,innerWidth:400,innerHeight:800,setInterval(){},setTimeout(){},clearTimeout(){},requestAnimationFrame(){},addEventListener(){},fetch:async()=>({ok:false}),localStorage:{getItem:()=>null,setItem(){}}};
  for(const k of ['document','window','navigator','location','history','THREE','crypto','Option','RTCPeerConnection','matchMedia','sessionStorage','EventSource'])c[k]=fake();
  vm.createContext(c);script.runInContext(c);return c.srv;
}
module.exports={makeGame};
if(require.main===module){
  const {WebSocketServer}=require('ws');
  const web=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html; charset=utf-8'});r.end(html.replace('const GAME_SERVER="";','const GAME_SERVER=location.origin.replace("http","ws");'))});
  const wss=new WebSocketServer({server:web,maxPayload:2000,perMessageDeflate:false}),rooms=new Map();
  wss.on('connection',ws=>{let room=null,id=null;ws.alive=true;ws.on('pong',()=>ws.alive=true);ws.on('error',()=>{});
    ws.on('message',raw=>{try{const m=JSON.parse(raw);
      if(m.t==='join'&&!room){const key=String(m.room).replace(/\W/g,'').slice(0,8)||'lobby';if(!/^p_\w{1,12}$/.test(m.id))return ws.close();
        let r=rooms.get(key);if(!r){if(rooms.size>=50)return ws.close();rooms.set(key,r={key,game:makeGame(),socks:new Map()})}
        if(r.socks.size>=12||r.socks.has(m.id))return ws.close();room=r;id=m.id;r.socks.set(id,ws);r.game.join(id,String(m.n).slice(0,14),m.j)}
      else if(room&&m.t==='in'&&Array.isArray(m.in)&&m.in.length===6&&m.in.every(Number.isFinite))room.game.input(id,m.in);
      else if(room&&m.t==='cmd')room.game.cmd(id,m.c,m.v)}catch(e){console.error(e.message)}});
    ws.on('close',()=>{if(!room)return;room.socks.delete(id);room.game.leave(id);if(!room.socks.size)rooms.delete(room.key)})});
  let last=performance.now(),acc=0,n=0;
  setInterval(()=>{const now=performance.now();acc=Math.min(.25,acc+(now-last)/1000);last=now;
    while(acc>=1/60){acc-=1/60;n++;for(const r of rooms.values())try{r.game.tick(1/60)}catch(e){console.error(e)}
      if(n%2===0)for(const r of rooms.values()){const s=r.game.state();if(s)for(const w of r.socks.values())if(w.readyState===1&&w.bufferedAmount<20000)w.send(s)}}},8);
  setInterval(()=>{for(const w of wss.clients){if(!w.alive){w.terminate();continue}w.alive=false;w.ping()}},5000);
  const port=process.env.PORT||8080;web.listen(port,()=>console.log('Server di gioco sulla porta '+port));
}

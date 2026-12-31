const assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript"),path=require("node:path"),Module=require("node:module");

const resolve=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return resolve.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args)};
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);

const {newGame,modes,nations,candidates,recruit,offseason,finish,simulate,renew,slotOf,maxSpend,weekOf}=require("@/lib/arena");
console.log("Nations",nations());
assert(nations().length>=4);
const fixed=newGame("challenge","iu");
assert.equal(fixed.seed,weekOf());
assert.deepEqual(candidates(fixed),candidates(newGame("challenge","iu",4321)));
const blind=newGame("blind","iu",42),card=candidates(blind)[0];
const sealed=recruit(blind,card.id,18);
assert.equal(sealed.funds[0],82);
assert.equal(blind.funds[0],100);
assert.match(sealed.log[0],/Rival offers/);
assert.equal(newGame("mini","iu").squads[0].length,8);
assert.equal(newGame("mega","iu").squads[0].length,0);
for(const name of nations()){
 let w=newGame("world",name,444);
 for(let i=0;i<11;i++)w=recruit(w,candidates(w)[0].id,1);
 assert(w.squads[0].every(x=>x.p.nationality===name));
}
console.log("PASS all eligible nations, sealed settlement and deterministic weekly draw");
for(const mode in modes){
 let g=newGame(mode,mode==="world"?nations()[0]:"iu",123);
 for(let y=1;y<=(mode==="career"?12:1);y++){
   if(y>1){
     const old=g;g=offseason(g);
     for(const {p} of old.squads.flat()){
       const next=g.squads.flat().find(x=>x.p.id===p.id);
       if(p.age===37)assert(g.retired.includes(p.id));else assert.equal(next.p.age,p.age+1);
     }
     assert.throws(()=>renew(g,["not-in-squad"]));
     assert(g.squads.flat().every(x=>x.p.age<38));
     g=renew(g,g.squads[0].slice(-6).map(x=>x.p.id));
   }
   let count=0;
   while(slotOf(g)>=0){
     assert(count++<50);
     const p=candidates(g)[0];
     assert(p);
     assert.throws(()=>recruit(g,p.id,maxSpend(g)+1));
     g=recruit(g,p.id,Math.min(maxSpend(g),count%2===0?1:9));
   }
   assert(g.funds.every(n=>n>=0));
   assert.equal(new Set(g.squads.flat().map(x=>x.p.id)).size,44);
   if(mode==="world")g.squads.forEach((s,i)=>assert(s.every(x=>x.p.nationality===g.clubs[i].name)));
   g=finish(g);
   const cup=simulate(g);
   assert.equal(cup.games.at(-1).winner,g.history.at(-1).winner);
   assert.equal(cup.games.length,mode==="knockout"?3:9);
   assert.equal(g.history.length,y);
 }
 console.log("PASS",mode,g.year,g.retired.length);
}

const {contracted,exchanges,finalsTeams,tourGame}=require("@/lib/arena");
const {rainTarget,makeSide,playMatch,matchSides}=require("@/lib/tournament");
let club=newGame("career","iu",4398);
while(slotOf(club)>=0)club=recruit(club,candidates(club)[0].id,Math.min(maxSpend(club),7));
club.coach="Batting";club.sponsor="Win bonus";
const initial=simulate(club,true),pair=exchanges(club)[0];
club=finish({...club,exchange:[pair.give.id,pair.get.id]});
assert.deepEqual(simulate(club).games.slice(0,6),initial.games);
assert(finalsTeams(club)[0].some(x=>x.p.id===pair.get.id));
const tour=tourGame(club);
assert.equal(new Set(tour.squads.flat().map(x=>x.p.id)).size,44);
assert.equal(simulate(tour).games.length,9);
const next=offseason(club);
const signed=renew(next,next.squads[0].slice(0,4).map(x=>x.p.id),3);
assert.equal(contracted(signed).length,4);
assert.throws(()=>renew({...signed,phase:"renew",year:3},[]));
assert.equal(signed.funds[0],76+club.history[0].bonus);
const pool=new Map(initial.players.map(p=>[p.id,p]));
const sides=club.clubs.map(c=>makeSide(c,initial.players,11));
const a=sides[0],out=a.xi[0],sub="standin";
pool.set(sub,{...pool.get(out),id:sub});a.bench=[sub];
const plan={sub:{[a.id]:[out,sub]},phases:{[a.id]:["Attack","Defend","Balanced"]}};
assert(matchSides(sides,plan,pool)[0].xi.includes(sub));
const rain=playMatch({home:a.id,away:sides[1].id,stage:"League"},sides,pool,5,plan,{detail:true,weather:"Rain delay",changes:[],readiness:{}});
assert.equal(rain.target,rainTarget(rain.first.runs));assert(rain.second.balls.length<=90);
for(const inn of [rain.first,rain.second])assert.equal(inn.runs,inn.balls.reduce((n,b)=>n+b.runs+Number(!!b.extra),0));
console.log("PASS protected deals, transfer checkpoint, tour, substitution and interrupted chase");

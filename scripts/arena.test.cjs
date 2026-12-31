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

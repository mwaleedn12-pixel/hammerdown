const assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript"),path=require("node:path"),Module=require("node:module");

const resolve=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return resolve.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args)};
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);

const {newGame,modes,candidates,recruit,finish,simulate,slotOf,maxSpend}=require("@/lib/arena");

const {performance}=require("node:perf_hooks");
const entries=()=>Object.keys(modes).map((mode,i)=>newGame(mode,mode==="world"?"India":"iu",233+i));
function run(){
 let digest="",picks=0;
 for(let g of entries()){
   while(slotOf(g)>=0){
     const pool=candidates(g);
     digest+=pool.map(x=>x.id).join();
     const p=pool[0];
     g=recruit(g,p.id,Math.min(maxSpend(g),7));picks++;
   }
   const r=finish(g);
   digest+=simulate(r).games.at(-1).winner;
 }
 return [picks,require("crypto").createHash("sha256").update(digest).digest("hex").slice(0,12)];
}
const reference=run();
let samples=[];
for(let k=0;k<9;k++){
  const start=performance.now(),result=run();
  samples.push(Math.round(performance.now()-start));
  assert.deepEqual(result,reference,"Draw order or winner changed on repeat play");
}
samples.sort((a,b)=>a-b);
console.log({picks:reference[0],digest:reference[1],medianMs:samples[4],samples});

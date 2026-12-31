const assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript"),path=require("node:path"),Module=require("node:module");

const resolve=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return resolve.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args)};
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);


const {available,classic}=require("@/lib/arena");
const {ratingsFor}=require("@/lib/ratings");
const roster=[];
for(const [kind,players] of [["open",available()],["classic",classic()]]){
 const groups=new Map();
 for(const p of players){
  const key=p.nationality+p.primaryRole;
  const count=groups.get(key)||0;
  if(kind==="open"&&count>=10)continue;
  groups.set(key,count+1);
  roster.push([p.id,p.name,p.primaryRole,p.nationality,ratingsFor(p).overall,kind]);
 }
}
const source=fs.readFileSync("supabase/staging/arena-source.sql","utf8");
const output=source.replace("/*seed*/[]",()=>JSON.stringify(roster).replaceAll("'","''"));
fs.writeFileSync("supabase/staging/arena.sql",output);

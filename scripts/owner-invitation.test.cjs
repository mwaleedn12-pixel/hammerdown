// Mount the real join page and auction provider without writing to a live room.
const fs=require("node:fs"), path=require("node:path"), Module=require("node:module");
const assert=require("node:assert/strict"), React=require("react"), ts=require("typescript");
const {create,act}=require("react-test-renderer");
const resolve=Module._resolveFilename;
Module._resolveFilename=function(id,...args){
  return resolve.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args);
};
require.extensions[".css"]=()=>{};
require.extensions[".tsx"]=require.extensions[".ts"]=(m,file)=>m._compile(
  ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }}).outputText,file);
const stub=(name,exports)=>{require.cache[require.resolve(name)]={exports}};
const room=crypto.randomUUID();
const scoped=!process.argv.includes("--legacy");
const user={email:"test@example.invalid",id:"user",user_metadata:{display_name:"Test Owner"}};
let tree,session,profile,route,calls;
const client={
  auth:{
    getSession:async()=>({data:{session}}),
    getUser:async()=>({data:{user:session.user}}),
    signInWithPassword:async({password})=>{
      calls.push("login");
      if(password!=="correct")return {data:{},error:{message:"Wrong password"}};
      return {data:{user}};
    },
    signUp:async()=>{calls.push("signup");return {data:{user,session:{user}}}},
    refreshSession:async()=>({}),
    signOut:async()=>{session=null;return {error:null}},
  },
  rpc:async(name,{r,op,payload,p_code,p_display_name,p_franchise_id})=>{
    calls.push("claim");
    if(!scoped){
      assert.equal(name,"psl_claim_franchise");
      assert.equal(p_franchise_id,"pz");
      assert.equal(p_display_name,"Test Owner");
      return p_code==="VALID"?{data:"pz"}:{error:{message:"Invitation invalid or expired"}};
    }
    assert.equal(name,"hd_private");
    assert.equal(r,room);
    assert.equal(op,"claim");
    assert.equal(payload.team,"pz");
    assert.equal(payload.name,"Test Owner");
    if(payload.code!=="valid")return {error:{message:"Invitation invalid or expired"}};
    return {data:"pz"};
  },
};
stub("@/lib/supabase",{getSupabase:()=>client,isSupabaseConfigured:()=>false,scoped,originalProfile:async()=>({data:profile}),
  DEFAULT_ROOM_ID:room,multiRoomEnabled:true,scopedProfile:async()=>({data:profile})});
stub("next/navigation",{useRouter:()=>({replace:url=>{route=url}})});
stub("next/link",({children})=>children);
stub("@/components/HammerdownFrame",{HammerdownFrame:({children})=>children,InfoLink:({children})=>children});
stub("@/components/HammerdownArtwork",{HammerdownArtwork:()=>null});
const {AuctionProvider}=require("@/context/AuctionContext");
const Join=require("@/app/join/page").default;
global.fetch=async()=>({ok:true});
global.location={origin:"http://localhost",pathname:"/join",search:scoped?"?auction="+room:""};
global.history={replaceState(){location.hash=""},state:{}};
const cache=new Map();
global.localStorage=global.sessionStorage={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
global.BroadcastChannel=undefined;
global.window={location,setInterval,clearInterval,setTimeout,addEventListener(){},removeEventListener(){}};
global.document={addEventListener(){},removeEventListener(){},visibilityState:"visible"};
async function open({code="valid",signedIn=false,seat=null}={}){
  if(tree)await act(async()=>tree.unmount());
  session=signedIn?{user}:null;profile=seat;route="";calls=[];cache.clear();
  location.hash="#team=pz&invite="+code;
  await act(async()=>{tree=create(React.createElement(AuctionProvider,null,React.createElement(Join)))});
}
const text=()=>JSON.stringify(tree.toJSON());
const click=label=>act(async()=>{
  const button=tree.root.findAllByType("button").find(b=>b.children.some(t=>typeof t==="string" && t.trim()===label));
  assert.ok(button,"Expected button "+label);
  await button.props.onClick();
});
const input=id=>tree.root.findAllByType("input").find(n=>n.props.id==="hd-"+id);
const fill=(id,value)=>act(async()=>input(id).props.onChange({target:{value}}));
const submit=()=>act(async()=>tree.root.findByType("form").props.onSubmit({preventDefault(){}}));
const squad="/auction"+location.search+"#squad";
async function main(){
  await open();
  assert.equal(tree.root.findByType("main").props["data-access"],"login");
  await fill("email",user.email);await click("Sign up");await click("Sign in");
  assert.equal(input("email").props.value,user.email);
  await fill("password","wrong");await submit();
  assert.match(text(),/Wrong password/);
  assert.equal(route,"");
  await fill("password","correct");await submit();
  assert.deepEqual(calls,["login","login","claim"]);
  assert.equal(route,squad);
  assert(!cache.has(scoped?"pendingInvite."+room:"pendingInvite"));
  await open({seat:{role:"team_owner",franchise_id:"pz"}});
  await fill("password","correct");await submit();
  assert.equal(route,squad);assert.deepEqual(calls,["login"]);
  await open({seat:{role:"team_owner",franchise_id:"iu"}});
  await fill("password","correct");await submit();
  assert.equal(route,"");assert.deepEqual(calls,["login"]);
  await open({code:"expired"});
  await fill("password","correct");await submit();
  assert.match(text(),/invalid or expired/);assert.equal(route,"");
  await open({signedIn:true});assert.match(text(),/Signed in as/);
  await submit();assert.deepEqual(calls,["claim"]);assert.equal(route,squad);
  await open({signedIn:true});await click("Use a different account");
  await click("Sign up");await fill("name","Test Owner");await fill("email",user.email);
  await fill("password","example-test");await fill("confirm","example-test");await submit();
  assert.deepEqual(calls,["signup","claim"]);assert.equal(route,squad);
  console.log("PASS",scoped?"multi-room":"legacy","owner invite login, retry, membership, wrong team, expired invite, saved session, switch, signup and squad routing");
}
main().catch(e=>{console.error(e.message,e.stack?.split("\n")[1]);process.exitCode=1}).finally(()=>act(async()=>tree?.unmount()));

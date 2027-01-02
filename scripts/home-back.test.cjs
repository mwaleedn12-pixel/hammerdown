// Render the branch screens without a browser session or network.
const React=require("react"),renderer=require("react-test-renderer"),assert=require("assert/strict");
const Module=require("module"),path=require("path"),fs=require("fs"),ts=require("typescript");
const original=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return original.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args)};
require.extensions[".tsx"]=require.extensions[".ts"]=(m,file)=>m._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
 jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
require.extensions[".css"]=()=>{};
const stub=(id,exports)=>require.cache[require.resolve(id)]={exports};
const {act}=renderer;
const destinations=[];
const router={push:url=>destinations.push(url),replace:url=>destinations.push(url)};
let session;
stub("next/navigation",{useRouter:()=>router});
stub("@/context/AuctionContext",{useAuction:()=>session});
stub("@/lib/supabase",{isSupabaseConfigured:()=>true});
stub("@/components/HammerdownAuthPage",{HammerdownAuthPage:()=>null});
stub("@/components/HammerdownLandingPage",{HammerdownLandingPage:()=>null});
stub("@/components/HammerdownFrame",{HammerdownFrame:props=>React.createElement("button",{onClick:props.onSignIn},props.dashboard?"Dashboard":"Login")});
const Home=require("@/app/page").default;
global.location={pathname:"/",hash:"",search:""};
global.window={location,scrollTo(){},addEventListener(){},removeEventListener(){}};
for(const role of ["admin","team_owner"]){
  const target=role==="admin"?"/admin":"/auction#dashboard";
  for(const hash of ["","#home","#login"]){
    destinations.length=0;
    location.hash=hash;
    session={authReady:false,role:"spectator"};
    let view;
    act(()=>{view=renderer.create(React.createElement(Home))});
    session={authReady:true,role,adminUser:role==="admin"?{id:"test"}:null};
    act(()=>view.update(React.createElement(Home)));
    if(hash!=="#login"){
      assert.deepEqual(destinations,[],"A restored session must not hijack home");
      const button=view.root.findByType("button");
      assert.equal(button.children[0],"Dashboard");
      act(()=>button.props.onClick());
    }
    assert.deepEqual(destinations,[target]);
    act(()=>view.unmount());
  }
  console.log("PASS",role,"Back stays on home and account entry opens the dashboard");
}

// A saved seat can finish loading after Back. Check both profile lookups
// with local rows only, including the sign-in path that should open a team.
async function checkSeat(){
  delete require.cache[require.resolve("@/lib/supabase")];
  process.env.NEXT_PUBLIC_ISOLATED_ROOMS="true";
  global.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
  window.location=global.location=new URL("http://localhost/#home");
  const routes=[];
  location.replace=path=>routes.push(path);
  location.assign=()=>assert.fail("Restoring a seat must not add a redirect loop");
  const {originalProfile,scopedProfile}=require("@/lib/supabase");
  const seat={room_id:"room-id",role:"team_owner"};
  const db={from:table=>({
    select(){return this},eq(){return this},limit(){return this},order(){return this},
    data:[seat],maybeSingle(){return {data:table==="hd_seats"?seat:null}}
  })};
  for(const resolve of [originalProfile,scopedProfile]){
    location.hash="#home";
    await resolve(db,"test");
    assert.deepEqual(routes,[]);
    location.hash="#login";
    await resolve(db,"test");
    assert.deepEqual(routes.splice(0),["/auction?auction=room-id#squad"]);
  }
  console.log("PASS seat restoration respects home and replaces the login entry");
}
checkSeat().catch(e=>{console.error(e);process.exitCode=1});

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
const {baseline}=require("@/lib/platform");
const {DeskContext,newDraft}=require("@/app/admin/model");
const sample=newDraft({},"Test","2030-01-01");
const app={...sample,authReady:true,auctionStatus:"Ready",role:"admin",adminUser:{id:"host",name:"Test",email:"host@example.org"},watchlists:[]};
const db={
  from:()=>({select:()=>({eq:()=>({returns:async()=>({data:[]})})})}),
  rpc:async(name,args)=>{
    if(name==="hd_create")made=args.p_state;
    else if(name==="hd_visibility")listing=args;
    else if(name==="hd_career")return {data:{history:[]}};
    else if(name==="hd_draft_links"){
      if(args.action==="generate")for(const t of made.franchises)codes[t.id]={code:crypto.randomUUID(),expires:new Date().toISOString()};
      if(args.action==="cancel")delete codes[args.club];
      return {data:{...codes}};
    }else throw Error(name);
    return {};
  }
};
let made,listing,opened,view,codes={},copied;
stub("@/context/AuctionContext",{useAuction:()=>app});
stub("@/lib/supabase",{scoped:true,multiRoomEnabled:true,getSupabase:()=>db,visitRoom:id=>opened=id});
stub("@/components/AccountBar",{AccountBar:()=>null});
stub("@/components/SurfaceMotion",{SurfaceMotion:()=>null});
stub("@/components/PauseRequests",{PauseRequests:()=>null});
stub("@/components/HammerdownFrame",{usePreference:()=>[false,()=>{}],useMotionPreference:()=>({moving:false})});
stub("@/app/admin/platformRequest",{platformRequest:async()=>({config:baseline})});
stub("@/app/admin/Overview",{trackAuctions:async()=>{}});
stub("next/navigation",{useRouter:()=>({})});
stub("@/app/auction/useRoomPresence",{useRoomPresence:()=>({present:new Set(),ready:new Set(),spectators:2,joined:true})});
global.location={hash:"#drafts",origin:"https://local.example"};
global.window={location,history:{pushState:(_,__,value)=>{location.hash=value}},addEventListener(){},removeEventListener(){},scrollTo(){}};
global.sessionStorage={getItem:()=>null};
Object.defineProperty(global,"navigator",{value:{clipboard:{writeText:async v=>copied=v}},configurable:true});
const Admin=require("@/app/admin/page").default;
const Links=require("@/app/admin/DraftLinks").DraftLinks;
const Header=require("@/app/auction/DraftHeader").default;
const Panel=require("@/app/auction/DraftPanels").default;
const text=node=>node.children?node.children.map(text).join(""):node;
const buttons=label=>view.root.findAllByType("button").filter(b=>text(b).trim().startsWith(label));
const mount=async (Component,props)=>act(async()=>{
  if(view)view.unmount();
  view=renderer.create(React.createElement(Component,props),{createNodeMock:()=>({showModal(){},close(){},querySelector(){}})});
});
const click=async b=>act(async()=>{assert(b);assert(!b.props.disabled);await b.props.onClick()});
async function test(){
 try{
   for(const [league,count,price] of [["TATA IPL",10,125],["International",18,45],["HBL PSL",8,45]]){
     location.hash="";
     await mount(Admin);
     await click(buttons("Create competition")[0]);
     await click(buttons("Auction")[0]);
     await click(buttons(league)[0]);
     await click(buttons("Mixed")[0]);
     assert(buttons("Review competition")[0].props.disabled);
     for(const [type,value] of [["date","2030-01-01"],["time","16:30"],["number",String(price+1)]]){
       act(()=>view.root.findByProps({type}).props.onChange({target:{value}}));
     }
     const control=view.root.findAllByType("select").find(s=>s.props.value==="private");
     act(()=>control.props.onChange({target:{value:"watch"}}));
     const choices=view.root.findAllByProps({type:"checkbox"});
     act(()=>choices[1].props.onChange({target:{checked:false}}));
     await click(buttons("Review competition")[0]);
     await click(buttons("Create auction")[0]);
     assert.equal(made.franchises.length,count-1);
     assert.equal(made.settings.totalPursePerTeam,(price+1)*1e7);
     assert(made.franchises.every(t=>t.remainingPurse===made.settings.totalPursePerTeam));
     assert.equal(Object.keys(made.settings.aiOwners).length,count-2);
     assert.equal(made.settings.botBiddingEnabled,true);
     assert.equal(made.settings.draft,undefined);
     assert.equal(listing.r,made.settings.id);
     assert.equal(listing.visibility,"watch");
   }
   console.log("PASS mixed PSL, IPL and International wizard, visibility, teams and purse");
   location.hash="#drafts";
   await mount(Admin);
   await click(buttons("Create PSL draft")[0]);
   await click(buttons("Multiplayer")[0]);
   for(const [type,value] of [["date","2030-01-01"],["time","16:30"]]){
     act(()=>view.root.findByProps({type}).props.onChange({target:{value}}));
   }
   await click(buttons("Review competition")[0]);
   await click(buttons("Create draft")[0]);
   assert(made,text(view.root).slice(-300));
   assert.equal(made.settings.id,opened);
   assert.equal(made.settings.draft.seconds,30);
   assert(!made.settings.allowRetentions&&made.settings.signingsLocked);
   assert(made.players.length>=144);
   assert.equal(made.franchises.length,8);
   Object.assign(app,made);
   await mount(()=>React.createElement(DeskContext.Provider,{value:{room:app,active:true,setInvite:()=>{}}},React.createElement(Links)));
   const cards=()=>view.root.findAll(node=>typeof node.type==="string"&&node.props.className?.split(" ").includes("draft-card"));
   assert.equal(cards().filter(c=>c.type==="article"&&c.props.style["--tone"]).length,8);
   await click(buttons("Generate missing")[0]);
   assert.equal(buttons("Copy private")[0].props.disabled,false);
   assert.equal(buttons("Copy private").length,8);
   await click(buttons("Copy private")[0]);
   const url=new URL(copied),fragment=new URLSearchParams(url.hash.slice(1));
   assert.equal(fragment.get("invite"),codes[app.franchises[0].id].code);
   assert.equal(fragment.get("team"),app.franchises[0].id);
   assert.equal(url.searchParams.get("auction"),opened);
   assert.equal(url.pathname,"/join");
   await click(buttons("Revoke")[0]);
   assert.equal(buttons("Copy private").length,7);
   await click(buttons("Copy viewer")[0]);
   assert.equal(new URL(copied).searchParams.get("role"),"spectator");
   assert(!copied.includes("invite"));
   console.log("PASS admin creates a shared PSL draft, generates eight links, copies, revokes and shares a separate viewer URL");
   for(const role of ["admin","spectator","team_owner"]){
     app.role=role;app.activeFranchise=role==="team_owner"?app.franchises[0]:null;
     await mount(Header,{tab:"dashboard"});
     assert.equal(cards().filter(c=>c.props.href==="#teams"&&c.props.style["--tone"]).length,8);
     assert.equal(text(view.root).includes("Setup & links"),role==="admin");
     assert.equal(!!buttons("My squad").length,role==="team_owner");
     assert.equal(!!buttons("Pick trades").length,role==="team_owner");
     assert.equal(!!buttons("Shortlist").length,role==="team_owner");
     assert.equal(!!buttons("I'm ready").length,role==="team_owner");
     await mount(Panel,{tab:"teams"});
     assert.equal(view.root.findAllByType("progress").length,8);
     assert(!text(view.root).includes("Purse"));
     assert.equal(cards().length,8);
     await mount(Panel,{tab:"rules"});
     assert.equal(cards().filter(c=>c.props["data-tier"]).length,6);
     await mount(Panel,{tab:"players"});
     assert(cards().some(c=>c.props.style?.["--tone"]),"player cards carry their colours");
     assert.equal(view.root.findAllByType("button").some(b=>b.props["aria-label"]?.startsWith("Shortlist ")),role==="team_owner");
   }
   console.log("PASS host, viewer and owner navigation, role controls, squads and private pool");
 }finally{if(view)act(()=>view.unmount())}
}
test().catch(e=>{console.error(e);process.exitCode=1});

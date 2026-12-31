// Exercise the mounted owner page using an isolated room and hash navigation.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const Module = require("node:module");
const React = require("react");
const ts = require("typescript");
const renderer = require("react-test-renderer");
const original = Module._resolveFilename;
Module._resolveFilename = function(id,...args){
  return original.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args);
};
require.extensions[".tsx"]=require.extensions[".ts"]=(mod,file)=>mod._compile(
  ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true
  }}).outputText,file);
// On Windows Room.tsx and room.css have the same stem.
require.extensions[".css"]=()=>{};
const stub=(name,exports)=>{require.cache[require.resolve(name)]={exports}};
stub("@/components/AccountBar",{AccountBar:({children})=>children});
stub("@/components/SurfaceMotion",{SurfaceMotion:()=>null});
stub("@/components/HammerdownFrame",{usePreference:()=>[false,()=>{}],useMotionPreference:()=>({moving:false})});
stub("@/components/AudioToggle",{AudioToggle:()=>null});
stub("@/lib/supabase",{getSupabase:()=>null,DEFAULT_ROOM_ID:"psl12-main",multiRoomEnabled:false,scoped:false});
const {newDraft}=require("@/app/admin/model");
const room=newDraft({},"Test auction","");
const [mine,other]=room.franchises;
room.players=require("@/data/initialPlayers").INITIAL_PLAYERS.slice(0,5).map((p,i)=>({
  ...p,status:i<2?"sold":"upcoming",soldToFranchiseId:i<2?mine.id:undefined
}));
room.players[0].primaryRole="Batter";
room.players[1].primaryRole="Wicketkeeper";
mine.xiSlots=[room.players[0].id,room.players[1].id];
const held=require("@/data/expandedPlayers").addedPlayers.find(p=>!p.photoUrl);
room.players.push(held);
const refreshed=[];
let lineup;
const app={...room,role:"team_owner",activeFranchise:mine,authReady:true,auctionStatus:"Live",
  currentBids:[],eventLogs:[],messages:[],currentPlayer:null,timer:30,
  watchlists:[{playerId:room.players[2].id,franchiseId:mine.id,priority:"High",maxIntendedBid:5000000},
    {playerId:held.id,franchiseId:mine.id,priority:"High"}],
  refreshAuction:async lists=>{refreshed.push(lists)},
  ownerAction:async command=>{lineup=command;return ""},
  tradeOffers:[
    {id:"a",fromFranchiseId:mine.id,toFranchiseId:other.id,status:"pending",offeredCash:500000},
    {id:"b",fromFranchiseId:other.id,toFranchiseId:mine.id,status:"pending",offeredCash:900000}
  ]
};
stub("@/context/AuctionContext",{useAuction:()=>app});
const Auction=require("@/app/auction/page").default;
const handlers={};
global.location={hash:"#room"};
global.window={location,scrollTo(){},addEventListener(k,fn){handlers[k]=fn},removeEventListener(){}};
let tree;
const buttons=()=>tree.root.findAllByType("button");
const click=async text=>{
  const button=buttons().find(b=>b.children.some(c=>typeof c==="string" && c.trim()===text)||b.props["aria-label"]===text);
  assert.ok(button&&!button.props.disabled,"Missing or disabled: "+text);
  await renderer.act(async()=>{await button.props.onClick()});
};
const visit=async tab=>renderer.act(async()=>{location.hash="#"+tab;handlers.hashchange()});
async function main(){
  await renderer.act(async()=>{tree=renderer.create(React.createElement(Auction),{
    createNodeMock:node=>node.type==="dialog"?{showModal(){},querySelector(){return null},close(){}}:null
  })});
  const links = href => tree.root.findAllByType("a").filter(a=>a.props.href===href);
  for(const status of ["Paused","Live"]){
    app.auctionStatus=status;
    assert.equal(links("#dashboard").length,1);
    await visit("dashboard");
    assert.ok(tree.root.findByProps({"aria-label":"Owner dashboard"}));
    assert.ok(links("#room").some(a=>a.props.className.includes("hd-membership")));
    assert.doesNotMatch(JSON.stringify(tree.toJSON()),/Create auction|Auction settings|Super admin/);
    await click("My teams");
    assert.equal(links("#squad").length,1);
    await click("Refresh Owner dashboard");
    await visit("squad");
    assert.equal(links("#dashboard").length,1);
    await visit("room");
  }
  console.log("PASS live and paused owner dashboard, teams, refresh and return to room");
  const db=require("@/lib/supabase");
  const old={...db};
  const second="12345678-1234-1234-1234-123456789abc";
  const filters=[];
  Object.assign(db,{multiRoomEnabled:true,DEFAULT_ROOM_ID:"psl12-main",getSupabase:()=>({
    auth:{getSession:async()=>({data:{session:{user:{id:"owner"}}}})},
    from(table){
      return {
        select(){return this;},
        eq(key,value){filters.push([key,value]);return this;},
        order:async()=>({data:[
          {room_id:second,franchise_id:other.id},
          {room_id:"archived",franchise_id:other.id}
        ]}),
        in:async()=>({data:[
          {room_id:second,name:"Second auction",status:"Live"},
          {room_id:"archived",name:"Old auction",deleted:"true"},
          {room_id:"unrelated",name:"Private auction"}
        ]})
      };
    }
  })});
  await visit("dashboard");
  assert.deepEqual(filters,[["user_id","owner"],["role","team_owner"]]);
  assert.equal(links("/auction?auction="+second+"#room").length,1);
  assert.doesNotMatch(JSON.stringify(tree.toJSON()),/Old auction|Private auction/);
  await click("My teams");
  assert.equal(links("/auction?auction="+second+"#squad").length,1);
  Object.assign(db,old);
  await visit("room");
  console.log("PASS owner memberships, room and squad links, deleted and unrelated auctions excluded");
  for(const [tab,title] of Object.entries({room:"Auction room",squad:"My squad",players:"All players",
      rules:"Rules",signings:"Pre-auction signings",trades:"Trades",teams:"My teams",results:"Standings so far",xi:"Playing XI"})){
    await visit(tab);
    assert.equal(links("#dashboard").length,1,tab);
    const nav=tree.root.findByProps({"aria-label":"Auction room tabs"});
    if(tab==="room")assert.doesNotMatch(JSON.stringify(tree.toJSON()),/undefined s|NaN s/);
    const navButtons=nav.findAllByType("button");
    assert.equal(navButtons[0].props.className,"hd-room-tab",tab);
    assert.equal(navButtons.length,10,tab);
    assert.equal(navButtons[0].props["aria-pressed"],tab==="room");
    assert.equal(nav.findAllByProps({className:"ad-btn hd-tab-refresh"}).length,0);
    assert.equal(buttons().filter(b=>b.children.includes("Request pause")).length,Number(tab==="room"),tab);
    const before=refreshed.length;
    await click("Refresh "+title);
    assert.equal(refreshed.length,before+1,tab);
    if(tab==="players"){
      await click("Wishlist");
      assert.match(location.hash,/wishlist$/);
      await visit("wishlist");
      await click("Refresh Wishlist");
      assert.ok(refreshed.at(-1));
      assert.match(tree.root.findByProps({className:"hd-saved-price"}).children.join(""),/High priority/);
      app.editTarget=async item=>{
        app.watchlists=app.watchlists.map(w=>w.playerId===item.playerId?item:w);
        return true;
      };
      const plan="Bid plan for "+room.players[2].name;
      await click(plan);
      const price=()=>tree.root.findByProps({"aria-label":"Target price"});
      const note=()=>tree.root.findByType("textarea");
      await renderer.act(async()=>{
        price().props.onChange({target:{value:"72.5",validity:{valid:true}}});
        note().props.onChange({target:{value:"  Top order target  "}});
      });
      await click("Save bid plan");
      assert.equal(tree.root.findAllByType("dialog").length,0);
      assert.equal(app.watchlists[0].maxIntendedBid,7250000);
      await click(plan);
      assert.equal(price().props.defaultValue,72.5);
      assert.equal(note().props.value,"Top order target");
      await click("Close");
      console.log("PASS wishlist target and notes save and reopen");
      assert.ok(!buttons().some(b=>b.children.includes("Hidden players")));
      const panel=()=>JSON.stringify(tree.root.findByProps({role:"tabpanel"}).findAllByType("strong").map(n=>n.children[0]));
      assert.ok(!panel().includes(held.name));
      await click("All players");
      assert.match(location.hash,/players$/);
      await visit("players");
      assert.ok(!panel().includes(held.name));
    }
    if(tab==="trades"){
      await click("Incoming");
      assert.equal(tree.root.findAllByProps({className:"ad-sign ad-inset hd-trade"}).length,1);
      await click("Outgoing");
      assert.equal(tree.root.findAllByProps({className:"ad-sign ad-inset hd-trade"}).length,1);
    }
  }
  console.log("PASS all ten tab refresh actions, room-only pause, Wishlist and trade inbox");
  await click("Ground view");
  assert.equal(tree.root.findAllByProps({className:"hd-field-marker"}).length,2);
  const marker=i=>buttons().find(b=>typeof b.props["data-keeper"]==="boolean" && b.props.title===room.players[i].name);
  const selectPlayer=i=>renderer.act(async()=>marker(i).props.onClick({stopPropagation(){}}));
  const tap=(x,y)=>renderer.act(async()=>tree.root.findByProps({className:"hd-ground"}).props.onClick({
    clientX:x,clientY:y,currentTarget:{getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})}
  }));
  await selectPlayer(0);
  await tap(31,52);
  assert.deepEqual(marker(0).props.style,{left:"31%",top:"52%"});
  await selectPlayer(1);
  await tap(70,52);
  assert.deepEqual(marker(1).props.style,{left:"50%",top:"26%"});
  await selectPlayer(0);
  await click("Captain");
  console.log("PASS free field placement, fixed keeper and independent batting order");
  const before=refreshed.length;
  await click("Refresh Playing XI");
  assert.equal(refreshed.length,before);
  assert.match(JSON.stringify(tree.toJSON()),/Save your XI before refreshing/);
  await click("Save XI");
  assert.equal(lineup.slots[0],room.players[0].id);
  assert.equal(lineup.captain,room.players[0].id);
  assert.equal(lineup.slots[10],"");
  await selectPlayer(1);
  await click("Vice-captain");
  await click("Remove");
  await selectPlayer(0);
  await click("Replace");
  await click("Save XI");
  assert.equal(lineup.slots[0],room.players[1].id);
  assert.equal(lineup.slots[1],"");
  assert.equal(lineup.captain,undefined);
  assert.equal(lineup.vice,undefined);
  const previousAction=app.ownerAction;
  let saves=0;
  app.ownerAction=async command=>{saves++;lineup=command;return saves===1?"Offline test":""};
  await selectPlayer(1);
  await click("Captain");
  await click("Vice-captain");
  await renderer.act(async()=>{await new Promise(r=>setTimeout(r,1250))});
  assert.equal(saves,1);
  assert.equal(lineup.vice,room.players[1].id);
  assert.match(JSON.stringify(tree.toJSON()),/Offline test/);
  await click("Retry save");
  assert.equal(saves,2);
  await click("Captain");
  await visit("players");
  assert.equal(saves,3);
  assert.equal(lineup.captain,room.players[1].id);
  app.ownerAction=previousAction;
  console.log("PASS XI autosave, grouped changes, offline retry and save on navigation");
  const {PanelRecovery}=require("@/components/PanelRecovery");
  let unavailable=true;
  function SamplePanel(){
    if(unavailable)throw Error("Test panel unavailable");
    return React.createElement("p",null,"Recovered");
  }
  const originalError=console.error;
  let recovery;
  try {
    console.error=(...args)=>{if(!String(args[0]).includes("SamplePanel")) originalError(...args)};
    await renderer.act(async()=>{recovery=renderer.create(React.createElement(PanelRecovery,null,React.createElement(SamplePanel)))});
    unavailable=false;
    await renderer.act(async()=>recovery.root.findAllByType("button")[0].props.onClick());
    assert.equal(recovery.root.findByType("p").children[0],"Recovered");
    console.log("PASS failed panel retries without reloading the auction");
  }finally{console.error=originalError;recovery?.unmount()}
  const roomButton=tree.root.findByProps({className:"hd-room-tab"});
  await renderer.act(async()=>{roomButton.props.onClick()});
  assert.equal(location.hash,"room");
  console.log("PASS ground move, replace, remove, captaincy, unsaved protection, save and return to room");
  const {DeskContext}=require("@/app/admin/model");
  const {Pool}=require("@/app/admin/Players");
  const {Platform}=require("@/app/admin/Platform");
  const {baseline,catalogueGroups}=require("@/lib/platform");
  const {hidden,visible}=catalogueGroups(baseline);
  const mount=async(component,props={})=>{
    await renderer.act(async()=>tree.update(React.createElement(DeskContext.Provider,
      {value:{room,locked:false,defaults:baseline}},React.createElement(component,{...props,key:props.mode}))));
  };
  await mount(Pool);
  assert.doesNotMatch(JSON.stringify(tree.toJSON()),/Hidden players|Awaiting photo/);
  assert.ok(!tree.root.findAllByType("strong").some(n=>n.children.includes(held.name)));
  await mount(Platform,{data:{config:baseline,elevated:true,storage:"local"},update(){}});
  await click("Player catalogue");
  const cards=()=>tree.root.findAllByType("article");
  assert.ok(cards().every(c=>!c.props["data-hidden"]));
  await click("Hidden players");
  assert.ok(cards().length>0 && cards().every(c=>c.props["data-hidden"]));
  await click("Available");
  await click("Hide");
  await click("Hidden players");
  const search=tree.root.findByProps({"aria-label":"Find a player"});
  await renderer.act(async()=>search.props.onChange({target:{value:visible[0].name}}));
  await click("Restore");
  assert.equal(buttons().filter(b=>b.children.includes("Restore")).length,0);
  console.log("PASS only Super Admin has hidden player access, search, hide and restore",hidden.length);
  const {PlayerList}=require("@/app/auction/Room");
  const group=["A","B","C","D"].map((id,i)=>({...room.players[0],id,name:"Test "+id,status:"upcoming",soldToFranchiseId:undefined,
    primaryRole:i===2?"Bowler":"Batter",basePrice:i===3?6000000:11000000}));
  let picked;
  Object.assign(app,{role:"team_owner",players:group,activeFranchise:mine,currentPlayer:null,
    sendMessage:async(channel,text)=>{
      app.messages=[...app.messages,{channel,text,timestamp:Date.now(),franchiseId:mine.id,senderRole:"team_owner"}];
      return true;
    }});
  await mount(PlayerList);
  await click("Request Test B");
  app.players=Array.from({length:82},(_,i)=>({...group[0],name:"Test Player "+i,id:"trial-"+i}));
  await mount(PlayerList);
  assert.ok(buttons().some(b=>b.props["aria-label"]==="Request Test Player 81"));
  assert.doesNotMatch(JSON.stringify(tree.toJSON()),/Show more players/);
  console.log("PASS owner can request the last player without loading another page");
  const queue=app.players.slice(0,5).map(p=>p.id);
  app.role="admin";
  app.activeFranchise=undefined;
  app.settings={...app.settings,customQueue:queue};
  await mount(PlayerList,{mode:"Manage player openings"});
  const queueTab=buttons().find(b=>b.findAllByType("strong").some(s=>s.children.includes("Custom queue")));
  assert.equal(queueTab.findAllByProps({className:"ad-face"}).length,3);
  assert.equal(queueTab.findByProps({className:"hd-faces-more"}).children.join(""),"+2");
  assert.match(queueTab.findByType("small").children.join(""),/5 lined up/);
  app.settings={...app.settings,customQueue:[]};
  console.log("PASS compact custom queue preview and total");
  Object.assign(app,{role:"admin",players:group,activeFranchise:undefined,openRun:ids=>picked=ids});
  await mount(PlayerList,{mode:"Manage player openings"});
  const requestedButton=buttons().find(b=>b.findAllByType("strong").some(s=>s.children.includes("Requested players")));
  await renderer.act(async()=>requestedButton.props.onClick());
  await click("Open");
  assert.deepEqual(picked,["B"]);
  console.log("PASS owner player request to host openings");
  await mount(PlayerList,{mode:"Browse"});
  const choose=async(name,value)=>renderer.act(async()=>tree.root.findByProps({"aria-label":name}).props.onChange({target:{value}}));
  {
    const previous=app.settings, before=room.settings;
    const international=newDraft({},"World","","international").settings;
    const entries=group.map((p,i)=>({...p,nationality:i<2?"India":"England",isOverseas:true,isUncapped:i===1 || i===2}));
    app.settings=room.settings=international;
    app.players=entries;
    await mount(PlayerList,{mode:"Manage player openings"});
    assert.doesNotMatch(JSON.stringify(tree.toJSON()),/Overseas|Pakistani/);
    await choose("Country","India");
    await click("🌟 Uncapped only");
    const start=buttons().find(b=>b.children.some(c=>typeof c==="string" && c.includes("Start the category")));
    assert.ok(start);
    await renderer.act(async()=>start.props.onClick());
    assert.deepEqual(picked,["B"]);
    const {PlayerGrid}=require("@/app/admin/PlayerGrid");
    await mount(PlayerGrid,{players:entries});
    await choose("Country","England");
    await click("🌟 Uncapped only");
    const markup=JSON.stringify(tree.toJSON());
    assert.match(markup,/Test C/);
    assert.doesNotMatch(markup,/Test [ABD]|Overseas|Pakistani/);
    await click("Clear all");
    assert.equal(tree.root.findAllByType("article").length,4);
    app.settings=previous;
    room.settings=before;
    app.players=group;
    await mount(PlayerList,{mode:"Browse"});
    console.log("PASS International country and uncapped filters in Players and live category openings");
  }
  await choose("Role","Batter");
  await choose("Price","PKR 1.1 Cr");
  await click("Open");
  assert.deepEqual(picked,["A","B"]);
  await click("Start group");
  assert.deepEqual(picked.slice().sort(),["A","B"]);
  const {RoomSettings}=require("@/app/auction/RoomPanels");
  const {Room}=require("@/app/auction/Room");
  let saved;
  app.updateSettings=patch=>{saved=patch;};
  app.settings={...app.settings,allowTradesAfterAuction:false,autoOpenNext:true,openingQueue:["B"]};
  await mount(RoomSettings,{close(){}});
  const post=()=>tree.root.findByProps({"aria-label":"Post-auction trades"});
  assert.deepEqual(post().children,["No"]);
  await click("Post-auction trades");
  assert.deepEqual(post().children,["Yes"]);
  await click("Save");
  assert.equal(saved.allowTradesAfterAuction,true);
  assert.ok(!("allowTradesBeforeAuction" in saved));
  app.currentPlayer=group[0];
  await mount(Room);
  const stopButtons=()=>buttons().filter(b=>b.children.includes("Stop auto"));
  assert.equal(stopButtons().length,1);
  app.settings={...app.settings,autoOpenNext:false};
  await mount(Room);
  assert.equal(stopButtons().length,0);
  app.currentPlayer=null;
  console.log("PASS live admin Stop auto visibility and post-auction Yes/No save");
  await mount(PlayerList,{mode:"Browse"});
  await click("Open");
  assert.deepEqual(picked,["A"]);
  app.role="spectator";
  await mount(PlayerList,{mode:"Browse"});
  assert.ok(!buttons().some(b=>b.children.includes("Open")));
  console.log("PASS filtered player opening by role and price, manual mode and spectator permissions");
  const {downloadResults}=require("@/app/auction/resultsReport");
  const dir=fs.mkdtempSync(path.join(require("os").tmpdir(),"hammer-report-"));
  const originalDir=process.cwd();
  const results=[{team:mine,squad:room.players.slice(0,2).map(p=>({...p,soldPrice:7350000})),spent:14700000}];
  try{
    process.chdir(dir);
    await downloadResults("PDF",room.settings,results);
    await downloadResults("Excel",room.settings,results);
    const output=fs.readdirSync(dir);
    const pdf=fs.readFileSync(output.find(f=>f.endsWith(".pdf")));
    assert.equal(pdf.subarray(0,5).toString(),"%PDF-");
    const workbook=require("xlsx").readFile(output.find(f=>f.endsWith(".xlsx")));
    assert.equal(workbook.Sheets.Standings.E2.v,14700000);
    assert.equal(workbook.Sheets.Squads.F3.v,7350000);
    console.log("PASS generated PDF and Excel with franchise totals and individual prices");
  }finally{
    process.chdir(originalDir);
    for(const name of fs.readdirSync(dir))if(/^Hammerdown-.*\.(pdf|xlsx)$/.test(name))fs.unlinkSync(path.join(dir,name));
    fs.rmdirSync(dir);
  }
  await renderer.act(async()=>tree.unmount());
  {
    const {RosterDialog}=require("@/app/admin/Rosters");
    const tradeDesk={save:value=>{saved=value},locked:false,room:{...room,settings:{...room.settings,allowTradesBeforeAuction:true,allowTradesAfterAuction:true,tradeFormats:undefined}}};
    Object.assign(app,{role:"admin",auctionStatus:"Ready",activeFranchise:undefined});
    const modal=kind=>React.createElement(DeskContext.Provider,{value:tradeDesk},React.createElement(RosterDialog,{popup:{kind}}));
    await renderer.act(async()=>{tree=renderer.create(modal("tradeRules"),{createNodeMock:()=>({showModal(){},querySelector(){return null},close(){}})})});
    const boxes=()=>tree.root.findAllByType("input").filter(n=>n.props.type==="checkbox");
    const toggle=i=>renderer.act(async()=>boxes()[i].props.onChange({target:{checked:!boxes()[i].props.checked}}));
    assert.deepEqual(boxes().map(b=>b.props.checked),[true,true,true,true,true]);
    await toggle(1);await toggle(2);await toggle(4);
    await toggle(3);
    assert.ok(tree.root.findAllByType("button").find(b=>b.children.includes("Save trade rules")).props.disabled);
    await toggle(3);
    await click("Save trade rules");
    assert.equal(saved.settings.allowTradesAfterAuction,false);
    assert.deepEqual(saved.settings.tradeFormats,{swap:false,cash:true,mixed:false});
    tradeDesk.room={...tradeDesk.room,...saved};
    Object.assign(app,{role:"team_owner",activeFranchise:mine});
    await renderer.act(async()=>tree.update(modal("trade")));
    const choices=tree.root.findAllByType("button").filter(n=>n.props.className==="hd-choice");
    assert.deepEqual(choices.map(c=>c.props.disabled),[true,false,true]);
    assert.equal(choices[1].props["aria-pressed"],true);
    console.log("PASS five trade rules, validation, save and owner default for cash-only trades");
  }
  {
    const {TeamDialogs}=require("@/app/admin/Teams");
    const {stadiumSurface}=require("@/lib/stadiumSurface");
    const {supportsAnthems}=require("@/lib/anthem");
    const {invalidSetup,rebalance}=require("@/app/admin/model");
    const world=newDraft(room.settings,"World test","","international");
    assert.equal(supportsAnthems(world.settings.season),false);
    assert.equal(supportsAnthems("TATA IPL 2027"),false);
    assert.equal(supportsAnthems("HBL PSL 2027"),true);
    const desk={room:world,invites:{},save:change=>{saved=rebalance(world,{...world,...change})}};
    const dialog=React.createElement(DeskContext.Provider,{value:desk},React.createElement(TeamDialogs,{popup:{kind:"teams"}}));
    await renderer.act(async()=>{tree.update(dialog)});
    const inputs=()=>tree.root.findAllByType("input");
    const change=(index,value)=>renderer.act(async()=>inputs()[index].props.onChange({target:{value}}));
    await change(0,"Test Stars");
    await change(3,"#123456");
    await change(4,"#654321");
    const logo="data:image/webp;base64,dGVzdA==";
    const prevDoc=global.document;
    global.createImageBitmap=async()=>({width:300,height:150,close(){}});
    global.document={createElement:()=>({getContext:()=>({drawImage(){}}),toDataURL:()=>logo})};
    try{
      await renderer.act(async()=>inputs()[2].props.onChange({target:{files:[{type:"image/png",size:500}]}}));
      await click("Add to selection");
      const options=tree.root.findByProps({className:"ad-choices"}).findAllByType("button");
      assert.equal(options.length,19);
      await renderer.act(async()=>options[1].props.onClick());
      await click("Save teams");
      assert.equal(saved.franchises.length,18);
      const club=saved.franchises.find(t=>t.name==="Test Stars");
      assert.equal(club.logo,logo);
      assert.equal(club.remainingPurse,world.settings.totalPursePerTeam);
      assert.match(stadiumSurface(club).backgroundImage,/#123456.*#654321/);
      assert.equal(invalidSetup(saved),"");
      console.log("PASS International club upload, colours, selection, budget and PSL-only anthem policy");
    }finally{
      global.document=prevDoc;
      delete global.createImageBitmap;
    }
  }
  {
    const {CatalogueRows}=require("@/components/CatalogueRows");
    const callbacks=[],nodes=new Set();
    global.IntersectionObserver=class {
      constructor(cb){callbacks.push(cb)}
      observe(node){nodes.add(node)}
      unobserve(node){nodes.delete(node)}
      disconnect(){nodes.clear()}
    };
    let catalogue;
    try {
      const items=Array.from({length:784},(_,i)=>i);
      await renderer.act(async()=>{
        catalogue=renderer.create(React.createElement(CatalogueRows,{
          items,className:"hd-catalogue-grid",render:id=>React.createElement("article",{key:id},id)
        }),{createNodeMock:()=>({contains:()=>false})});
      });
      assert.equal(catalogue.root.findAllByType("article").length,12);
      assert.equal(catalogue.root.findAllByType("div").length,Math.ceil(items.length/12));
      assert.equal(callbacks.length,1);
      assert.equal(nodes.size,Math.ceil(items.length/12));
      await renderer.act(async()=>callbacks[0]([{target:[...nodes].at(-1),isIntersecting:true}]));
      assert.equal(catalogue.root.findAllByType("article").at(-1).children[0],"783");
      console.log("PASS 12 of 784 full cards mounted initially, last batch opens on scroll");
    } finally {
      await renderer.act(async()=>catalogue?.unmount());
      assert.equal(nodes.size,0);
      delete global.IntersectionObserver;
    }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>tree?.unmount());

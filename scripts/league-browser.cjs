// Run against a local production build. Route every remote call to the embedded test database.
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const {PGlite}=require("@electric-sql/pglite");
const fs=require("node:fs"),assert=require("node:assert/strict");
const root="http://127.0.0.1:3047",db=new PGlite();
const id=crypto.randomUUID();
async function main(){
 await db.exec("create role anon;create role authenticated;create schema auth;create function auth.uid() returns uuid language sql as $$select current_setting('qa.uid')::uuid$$;create table psl_user_roles(user_id uuid,role text,display_name text);");
 await db.exec(require("./build-rooms.cjs")());
 for(const file of ["future-draft","arena"])await db.exec(fs.readFileSync("supabase/staging/"+file+".sql","utf8"));
 await db.query("select set_config('qa.uid',$1,false)",[id]);
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [320,390,768,1366]){
   const page=await browser.newPage({viewport:{width,height:840},isMobile:width<700});
   const errors=[];
   page.on("pageerror",err=>errors.push(err.message));
   page.setDefaultTimeout(10000);
   await page.routeWebSocket("**/*",ws=>ws.close());
    await page.route("**/*",async r=>{
     const req=r.request(),url=req.url();
     if(url.startsWith(root+"/"))return r.continue();
     const respond=json=>r.fulfill({json,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*","Access-Control-Allow-Methods":"POST,OPTIONS"}});
     if(req.method()==="OPTIONS")return respond({});
     if(!url.endsWith("/hd_arena"))return r.abort();
     const {op,args}=req.postDataJSON();
     try{return respond((await db.query("select hd_arena($1,$2) data",[op,JSON.stringify(args)])).rows[0].data)}
     catch(e){errors.push(e.message);return r.abort()}
   });
   const click=name=>page.getByRole("button",{name}).first().click();
   async function verify(label){
     const size=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
     assert(size[1]<=size[0]+1,[width,label,...size].join(" "));
     assert.deepEqual(errors,[]);
   }
   await page.goto(root+"/league");
   await page.getByLabel("Online format").selectOption("mini");
   await click("Host private room");
   await page.getByText("Ready check").waitFor();
   await verify("lobby");
   await click("I'm ready");
   await click("Start game");
   for(let i=9;i<=11;i++){
     await page.getByText(new RegExp("Round "+i+" of 11")).waitFor();
     await verify("pick");
     await page.locator(".arena-tile").first().click();
     if(i===9){
       await click("Increase offer");
       await click(/Vote ·/);
       await page.getByRole("button",{name:/Commit 6 credits/}).waitFor();
       assert.equal(await page.locator(".arena-tile[aria-pressed=true]").count(),1);
     }
     await click(/Commit/);
   }
   await page.getByText("CHAMPIONS",{exact:true}).waitFor();
   await verify("final");
   await click(/Private rematch/);
   await page.getByText("Ready check").waitFor();
   await verify("rematch");
   console.log("PASS",width,"private room, ready check, bidding, trophy and rematch");
   await page.close();
  }
  const owners=Array.from({length:5},()=>crypto.randomUUID());
  for(let i=0;i<4;i++){
    await db.query("select set_config('qa.uid',$1,false)",[owners[i]]);
    await db.query("select hd_alias($1)",["Ace"+i]);
  }
  let pending=Promise.resolve(),hints=0;
  // Simulate Supabase channel membership locally. Only empty invalidations travel here.
  const sockets=new Map();
  function channel(ws){
    ws.onClose(()=>sockets.delete(ws));
    ws.onMessage(raw=>{
      if(typeof raw!=="string"){
        const topic=sockets.get(ws);
        if(!topic||!Buffer.from(raw).includes("changed"))return;
        assert(Buffer.from(raw).toString().endsWith("{}"));
        hints++;
        for(const [peer,joined] of sockets)if(ws!==peer&&topic===joined)
          peer.send(JSON.stringify([null,null,topic,"broadcast",{event:"changed",type:"broadcast",payload:{}}]));
        return;
      }
      const [join,ref,topic,event]=JSON.parse(raw);
      if(event==="phx_join")sockets.set(ws,topic);
      ws.send(JSON.stringify([join,ref,topic,"phx_reply",{status:"ok",response:{}}]));
    });
  }
  const pages=await Promise.all(owners.map(async(owner,i)=>{
    const page=await browser.newPage({viewport:{width:i===1?390:1120,height:850}});
    page.setDefaultTimeout(16000);
    await page.routeWebSocket("**/*",channel);
    await page.route("**/*",async r=>{
      const req=r.request(),url=req.url();
      if(url.startsWith(root+"/"))return r.continue();
      const respond=json=>r.fulfill({json,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*","Access-Control-Allow-Methods":"POST,OPTIONS"}});
      if(req.method()==="OPTIONS")return respond({});
      if(!url.endsWith("/hd_arena"))return r.abort();
      const {op,args}=req.postDataJSON();
      pending=pending.then(async()=>{
        await db.query("select set_config('qa.uid',$1,false)",[owner]);
        const result=await db.query("select hd_arena($1,$2) data",[op,JSON.stringify(args)]);
        await respond(result.rows[0].data);
      }).catch(async e=>{console.error(e.message);await r.abort().catch(()=>{})});
      return pending;
    });
    return page;
  }));
  const players=pages.slice(0,4);
  await Promise.all(players.map(async page=>{
    await page.goto(root+"/league");
    await page.getByLabel("Online format").selectOption("mini");
    await page.getByRole("button",{name:"Find ranked match"}).click();
    await page.getByRole("button",{name:"I'm ready"}).click();
  }));
  assert.equal(new Set(players.map(page=>page.url())).size,1);
  await pages[4].goto(players[0].url());
  await pages[4].getByText(/Spectating/).waitFor();
  assert.equal(await pages[4].getByRole("button",{name:"Start game"}).count(),0);
  await pages[0].getByRole("button",{name:"Start game"}).click();
  for(let i=9;i<=11;i++){
    await Promise.all(players.map(async (page,j)=>{
      await page.getByText(new RegExp("Round "+i+" of 11")).waitFor();
      await page.locator(".arena-tile").nth(j).click();
      await page.getByRole("button",{name:/Commit/}).click();
    }));
  }
  await Promise.all(pages.map(p=>p.getByText("CHAMPIONS",{exact:true}).waitFor()));
  assert.equal(new Set(await Promise.all(pages.map(p=>p.locator(".cup-reveal h2").innerText()))).size,1);
  assert(hints>=12,"missing realtime hints "+hints);
  console.log("PASS",hints,"empty realtime hints");
  console.log("PASS ranked four independent browser owners and spectator agree on champion");
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message,e.stack?.slice(0,450));process.exitCode=1}).finally(()=>db.close());

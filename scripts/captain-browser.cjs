const assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const root="http://127.0.0.1:3047";
require("node:fs").mkdirSync("build",{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [1366,390,320,768]){
   const page=await browser.newPage({viewport:{width,height:850},isMobile:width<=768,hasTouch:width<=768});
   const errors=[];
   page.setDefaultTimeout(15000);
   page.on("pageerror",e=>errors.push(e.message.slice(0,160)));
   await page.route("**/*",r=>r.request().url().startsWith(root+"/")?r.continue():r.abort());
   await page.routeWebSocket("**/*",ws=>ws.close());
   const button=name=>page.getByRole("button",{name,exact:typeof name==="string"}).first();
   const verify=async tag=>{
     const dims=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
     await page.screenshot({path:"build/captain-"+width+"-"+tag+".png"});
     assert(dims[1]<=dims[0]+1,tag+" overflow "+dims);
     assert.deepEqual(errors,[]);
   };
   try{
    await page.goto(root+"/");
    await button("Choose a mode").waitFor();
    await verify("landing");
    if(width===1366){
      const link=page.getByRole("link",{name:/Continue playing/});
      assert.equal(await link.count(),0);
      await page.evaluate(()=>sessionStorage.setItem("hd.last.competition",JSON.stringify({id:"qa-preview",type:"Tournament",at:Date.now()})));
      await page.reload();
      await link.waitFor();
      assert.equal(await link.getAttribute("href"),"/auction?auction=qa-preview#tournament");
      await page.evaluate(()=>sessionStorage.removeItem("hd.last.competition"));
    }
    await button("Choose a mode").click();
    await page.locator("#play:focus").waitFor();
    await page.goto(root+"/practice#tournament");
    await button(/Start tournament/).waitFor();
    await verify("setup");
    await button(/Start tournament/).click();
    const xi=page.locator(".playing-selector").first();
    await xi.locator("summary").click();
    const slots=xi.locator(".xi-select-list select");
    assert.equal(await slots.count(),11);
    const first=await slots.first().inputValue();
    await slots.first().selectOption(await slots.nth(1).inputValue());
    assert.equal(await slots.nth(1).inputValue(),first);
    await verify("xi");
    await button("Confirm XI").click();
    await xi.locator("summary").filter({hasText:/Confirmed/}).waitFor();
    await button("Flip coin").click();
    await button("Start live match").click();
    const stop=page.locator(".match-stop");
    await stop.scrollIntoViewIfNeeded();
    await verify("decide");
    assert.equal(await stop.locator("select").count(),3);
    await stop.locator("select").first().selectOption({index:2});
    await button("Attack").click();
    await stop.locator(".mc-strategy summary").click();
    const marker=stop.getByRole("button",{name:"Move fielder 1",exact:true});
    const old=await marker.getAttribute("transform");
    const editor=stop.locator(".mc-editor");
    await editor.scrollIntoViewIfNeeded();
    await verify("editor");
    assert((await editor.boundingBox()).height>100);
    await marker.press("ArrowRight");
    const moved=await marker.getAttribute("transform");
    assert.notEqual(moved,old);
    if(width===1366){
      const rect=await marker.boundingBox();
      const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+6,y+9,{steps:4});
      await page.mouse.up();
      assert.notEqual(await marker.getAttribute("transform"),moved);
    }
    await stop.locator(".mc-strategy summary").click();
    await button("Continue play").click();
    await button("5×").click();
    await stop.waitFor();
    if(await button("Accept wicket").count()){
      await button("Accept wicket").click();
      await stop.getByText("PLAY PAUSED").waitFor();
    }
    assert.match(await stop.innerText(),/Bowler for over 2|Next batter/i);
    await button("Auto-play rest").click();
    await button("Instant result").click();
    await page.getByText(/player of the match/i).first().waitFor();
    await page.locator(".mc-report").waitFor();
    await verify("result");
    await page.locator(".reward-banner").waitFor();
    assert.equal(await page.locator(".reward-banner").getAttribute("target"),"_blank");
    await button("Cinema").click();
    await page.locator(".mc[data-cinema=true]").waitFor();
    await verify("cinema");
    const stage=await page.locator(".mc[data-cinema=true] .mc-stage").boundingBox();
    const field=await page.locator(".mc[data-cinema=true] .mc-ground").boundingBox();
    assert(stage.height>250&&field.y+field.height<=stage.y+stage.height+1);
    await button("Overhead").click();
    await button("Stadium").click();
    await button("Exit cinema").click();
    await page.locator(".mc[data-cinema=false]").waitFor();
    if(width===390||width===1366){
      await page.goto(root+"/");
      await page.getByRole("link",{name:"Quick play",exact:true}).click();
      await page.getByText("QUICK PLAY · T20",{exact:true}).waitFor();
      await button("Start live match").waitFor();
      await button("Display").click();
      await button(/Performance mode/).click();
      assert.equal(await page.locator(".hd.ad").first().getAttribute("data-motion"),"off");
      await button("Done").click();
      await verify("quick");
      assert.equal(await page.locator(".playing-selector").count(),1);
      await button("Flip coin").click();
      await button("Start live match").click();
      await stop.waitFor();
      assert.equal(await stop.getByText(/AI captain · Ready/).count(),1);
      await button("Auto-play rest").click();
      await button("Instant result").click();
      await button("Play again").waitFor();
      assert.equal(await button("Start live match").count(),0);
      await verify("quick-result");
      await page.locator(".reward-banner").waitFor();
      const record=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("hd.rewards.v1")));
      const earned=await record();
      assert.equal(earned.played,2);
      assert.equal(earned.cabinet.length,0);
      assert.equal(earned.xp,50+10*earned.wins+(earned.daily.wickets>=5?15:0)+(earned.wins>=2?25:0));
      const [card]=await Promise.all([page.waitForEvent("download"),button("Match card").click()]);
      assert.equal(card.suggestedFilename(),"Hammerdown-Match result.png");
      assert.equal(require("node:fs").readFileSync(await card.path()).subarray(1,4).toString(),"PNG");
      await page.locator(".reward-banner").click();
      await page.locator(".reward-missions").waitFor();
      assert.equal(await page.locator(".rank-options button:disabled").count(),earned.xp>=100?4:5);
      assert.deepEqual(await record(),earned);
      await verify("rewards");
    }else{
      await button("Finish all matches").click();
      await button("Champion card").waitFor();
      await page.locator(".reward-banner").waitFor();
      const [poster]=await Promise.all([page.waitForEvent("download"),button("Champion card").click()]);
      assert.equal(poster.suggestedFilename(),"Hammerdown-Champions.png");
      await page.locator(".reward-banner").click();
      await page.locator(".rank-options button").first().click();
      await page.reload();
      await page.locator(".rank-options button").first().waitFor();
      await page.waitForFunction(()=>document.querySelector(".rank-options button")?.getAttribute("aria-pressed")==="true");
      assert.equal(await page.locator(".rank-options button:enabled").count()>=2,true);
      await page.locator(".reward-missions").waitFor();
      await verify("rewards");
    }
    if(width<=600){
      const menu=page.getByRole("combobox",{name:"Career menu"});
      await menu.selectOption("practice");
      await page.getByRole("heading",{name:"Practice history"}).waitFor();
      await menu.selectOption("progress");
      await page.locator(".reward-missions").waitFor();
      await page.locator(".reward-missions").scrollIntoViewIfNeeded();
      assert(await page.locator(".reward-heading h2").evaluate(el=>el.offsetHeight<=parseFloat(getComputedStyle(el).lineHeight)+1));
      await verify("missions");
    }
    console.log("PASS",width,"landing, XI, toss, captain choices, result");
   }catch(e){
    await page.screenshot({path:"build/captain-failed.png"});
    console.error(width,errors,(await page.locator("body").innerText()).slice(0,340));
    throw e;
   }finally{await page.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

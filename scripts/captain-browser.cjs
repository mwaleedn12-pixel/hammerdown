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
    await button("Continue play").click();
    await button("5×").click();
    await stop.waitFor();
    assert.match(await stop.innerText(),/Bowler for over 2|Next batter/i);
    await button("Auto-play rest").click();
    await button("Instant result").click();
    await page.getByText(/player of the match/i).first().waitFor();
    await verify("result");
    console.log("PASS",width,"landing, XI, toss, captain choices, result");
   }catch(e){
    await page.screenshot({path:"build/captain-failed.png"});
    console.error(width,errors,(await page.locator("body").innerText()).slice(0,340));
    throw e;
   }finally{await page.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

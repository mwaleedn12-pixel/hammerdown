const assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const root="http://127.0.0.1:3047";
const fs=require("node:fs");
fs.mkdirSync("build",{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    for(const width of [990,320,390,768,1366]){
      const page=await browser.newPage({viewport:{width,height:900},isMobile:width<=768,hasTouch:width<=768,reducedMotion:width===320?"reduce":"no-preference"});
      const errors=[],documents=[],roomReads=[];
      page.on("request",r=>{
        const path=new URL(r.url()).pathname;
        if(r.isNavigationRequest())documents.push(path);
        if(/\/(psl_auction_rooms|hd_rooms|hd_seats|psl_user_roles)$/.test(path))roomReads.push(path);
      });
      page.on("pageerror",e=>errors.push(e.message));
      await page.route("**/*",r=>r.request().url().startsWith(root+"/")?r.continue():r.abort());
      await page.routeWebSocket("**/*",ws=>ws.close());
      page.setDefaultTimeout(12000);
      const click=name=>page.getByRole("button",{name,exact:true}).first().click();
      const back=()=>page.locator(".game-bar .step-back").click();
      const verify=async name=>{
        await page.waitForTimeout(350);
        await page.screenshot({path:"build/navigation-"+width+"-"+name+".png"});
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert(overflow<=1,name+" overflow "+overflow);
        assert.deepEqual(errors,[]);
      };
      try{
        await page.goto(root+"/practice");
        await click("Karachi Kings");
        await page.evaluate(()=>window.scrollTo(0,0));
        assert(await page.locator(".training-row label").evaluate(el=>el.clientHeight<=el.querySelector("select").offsetHeight+1));
        assert.equal(await page.locator(".training-team[aria-pressed=true]").count(),1);
        await verify("training");
        const heroTop=()=>page.locator(".training-hero").evaluate(node=>node.getBoundingClientRect().top);
        const before=await heroTop();
        await click("Display");
        await verify("display");
        assert(Math.abs(await heroTop()-before)<2,"Display shifted the play area");
        await page.keyboard.press("Escape");
        assert.equal(await page.locator(".game-display").count(),0);
        assert(await page.locator(".game-nav button").evaluate(b=>document.activeElement===b));
        await click("Display");
        await click("Light");
        await back();
        await page.locator(".game-display").waitFor({state:"hidden"});
        await verify("light");
        await click("Display");
        await click("Dark");
        await click("Done");
        if(width===320)assert.equal(await page.locator(".training-team").first().evaluate(el=>getComputedStyle(el).animationName),"none");
        if(width===1366||width===390){
          for(const mode of ["draft","auction"]){
            await click("Start "+mode);
            await page.getByText("Leave practice").first().waitFor();
            if(mode==="draft"){
              const field=page.getByRole("searchbox",{name:"Find draft players"});
              await field.fill("ZZZ no match");
              await page.getByText("No matching players.").waitFor();
              await click("Clear draft search");
              assert.equal(await field.inputValue(),"");
              await page.locator(".draft-option").first().waitFor();
            }
            if(mode==="draft")await page.goBack();
            else await back();
            await page.locator(".training-resume").click();
            assert.equal(new URL(page.url()).pathname,"/practice");
            await page.getByText("Leave practice").first().waitFor();
            await back();
            await page.locator(".training").waitFor();
          }
          await click("Quick match");
          await click("Fixtures & points");
          await click("Awards");
          await back();
          await page.getByRole("heading",{name:"Points table"}).waitFor();
          await back();
          await page.getByRole("button",{name:"Flip coin"}).waitFor();
          await back();
          await page.locator(".training-resume").waitFor();
          await page.locator(".game-nav a[href='/arena']").click();
          await page.locator(".arena-cards button").first().click();
          await page.locator("select").first().selectOption({index:1});
          await click("Start new game");
          await page.locator(".arena-tile").first().waitFor();
          await page.goBack();
          await page.getByRole("button",{name:/Resume /}).first().waitFor();
          await back();
          await page.locator(".arena-cards").waitFor();
          await back();
          await page.locator(".training").waitFor();
          assert.deepEqual(documents,["/practice"],"Game modes should not reload or bounce through home");
        }
        assert.deepEqual(roomReads,[],"Standalone games must not load the user's last auction");
        await page.getByRole("link",{name:"Practice history"}).click();
        await page.getByRole("heading",{name:"Practice history"}).waitFor();
        if(width<=600)await page.getByRole("combobox",{name:"Career menu"}).selectOption("progress");
        else await page.getByRole("link",{name:"Solo rewards"}).click();
        await page.locator(".reward-missions").waitFor();
        await back();
        await page.getByRole("heading",{name:"Practice history"}).waitFor();
        await back();
        await page.locator(".training").waitFor();
        assert.deepEqual(errors,[]);
        if(width===990){
          await page.goto(root+"/");
          await page.locator(".hd-hero").waitFor();
          await page.getByRole("button",{name:"Sign up free"}).first().click();
          await page.locator(".hp-access-back").click();
          await page.locator(".hd-hero").waitFor();
          await verify("landing");
        }
        console.log("PASS",width,"theme, navigation and history");
      }catch(e){
        console.error(width,page.url(),errors);
        await page.screenshot({path:"build/navigation-fail.png"});
        throw e;
      }finally{await page.close()}
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

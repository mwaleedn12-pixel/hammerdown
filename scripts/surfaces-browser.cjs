// Run against the local build. No production sign-in or room changes.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const root = "http://127.0.0.1:3047";
const fs = require("node:fs");
fs.mkdirSync("build",{recursive:true});

async function inspect(page,selector,animated) {
  const card=page.locator(selector).first();
  await card.scrollIntoViewIfNeeded();
  await page.mouse.move(1,1);
  await page.waitForTimeout(520);
  const sample=()=>card.evaluate(el=>{
    const style=getComputedStyle(el),band=getComputedStyle(el,"::after");
    return {
      stripes:style.backgroundImage.includes("repeating-linear-gradient"),
      bands:band.backgroundImage.includes("linear-gradient"),
      duration:band.transitionDuration,opacity:band.opacity,translate:band.transform,
      photo:getComputedStyle(el.querySelector(".ad-face,.ad-crest")||el).transform,
      size:[el.offsetWidth,el.offsetHeight]
    };
  });
  const initial=await sample();
  await card.hover();
  if(animated){
    await page.waitForFunction(selector=>{
      const card=document.querySelector(selector);
      return card?.matches(":hover")&&getComputedStyle(card,"::after").opacity==="1";
    },selector,{timeout:3000});
  }
  const hover=await sample();
  assert(initial.stripes && hover.stripes,selector+" is missing the striped container");
  assert(hover.bands,selector+" is missing the angled highlight");
  assert.deepEqual(hover.size,initial.size);
  if(animated){
    assert(hover.duration.includes("0.42s"),selector+" has incorrect timing "+hover.duration);
    assert.notEqual(hover.translate,initial.translate,selector+" sweep did not move");
    assert.equal(hover.opacity,"1");
    if(selector===".draft-option")assert.notEqual(hover.photo,initial.photo,"draft portrait did not lift");
  }else{
    assert.equal(hover.translate,initial.translate);
    assert.equal(hover.duration,"0s");
  }
}

(async()=>{
  const browser=await chromium.launch({headless:true});
  const errors=[];
  try{
    for(const width of [1366,390]){
      const page=await browser.newPage({viewport:{width,height:900},isMobile:width<700,hasTouch:width<700});
      page.on("pageerror",e=>errors.push(e.message));
      await page.route("**/*",r=>r.request().url().startsWith(root+"/")?r.continue():r.abort());
      await page.routeWebSocket("**/*",ws=>ws.close());
      const click=name=>page.getByRole("button",{name,exact:true}).first().click();
      const check=async name=>{
        await page.waitForTimeout(440);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow");
        await page.screenshot({path:"build/surfaces-"+width+"-"+name+".png"});
      };
      await page.goto(root+"/practice",{timeout:90000});
      await click("Karachi Kings");
      await page.mouse.move(1,1);
      await check("practice");
      const selected=page.locator(".training-team[aria-pressed=true]");
      assert(await selected.evaluate(el=>getComputedStyle(el).backgroundImage.includes("repeating-linear-gradient")));
      assert.equal(await selected.count(),1);
      if(width>700){
        await inspect(page,".training-team",true);
        await check("hover");
        await inspect(page,".training-format",true);
        await page.emulateMedia({reducedMotion:"reduce"});
        await inspect(page,".training-format",false);
        await page.emulateMedia({reducedMotion:"no-preference"});
        await click("Display");
        await page.getByRole("button",{name:/Performance mode/}).click();
        await click("Done");
        await inspect(page,".training-team",false);
        await click("Display");
        await page.getByRole("button",{name:/Performance mode/}).click();
        await click("Done");
      }
      await click("Display");
      await click("Light");
      await click("Done");
      await check("light");
      await click("Start draft");
      await page.locator(".draft-option").first().waitFor();
      await page.locator(".future-turn").filter({hasText:"YOUR PICK"}).waitFor();
      await click("View board");
      const current=page.locator(".future-slot[aria-current=step]");
      await current.waitFor();
      assert.equal(await page.locator(".future-slot.draft-card").count(),144);
      await page.waitForFunction(()=>{
        const cell=document.querySelector(".future-slot[aria-current=step]");
        const rect=cell.getBoundingClientRect(),area=cell.closest(".future-table").getBoundingClientRect();
        return rect.right<=area.right+1&&rect.left>=area.left&&rect.top>=area.top&&rect.bottom<=area.bottom+1;
      });
      await click("Back to players");
      const search=page.getByRole("searchbox",{name:"Find draft players"});
      assert(await search.evaluate(el=>document.activeElement===el));
      const roles=page.getByLabel("Filter draft by role");
      const role=await roles.locator("option:enabled").nth(1).getAttribute("value");
      await roles.selectOption(role);
      assert(await page.locator(".draft-option").first().innerText().then(text=>text.includes(role)));
      await roles.selectOption("");
      if(width>700){
        await inspect(page,".draft-option",true);
        await check("draft-hover");
        await inspect(page,'.future-slot[aria-current="step"]:disabled',true);
        await inspect(page,".future-line.draft-card",true);
        await page.emulateMedia({reducedMotion:"reduce"});
        await inspect(page,".draft-option",false);
      }
      const option=page.locator(".draft-option").first();
      const player=await option.locator(".ad-grow b").first().innerText();
      await option.getByRole("button",{name:/Shortlist/}).click();
      await page.getByText(/Private shortlist · 1/).click();
      await page.locator(".future-feed .draft-card").first().waitFor();
      await option.scrollIntoViewIfNeeded();
      await check("draft-pool");
      if(width<700){
        const confirm=page.locator(".draft-confirm");
        const submit=confirm.getByRole("button",{name:"Pick now"});
        assert(await submit.isDisabled());
        await option.getByText("Select",{exact:true}).click();
        assert(await submit.isEnabled());
        await search.fill("unmatched999");
        assert(await submit.isDisabled());
        await click("Clear draft search");
        assert(await submit.isDisabled());
        await option.getByText("Select",{exact:true}).click();
        assert(await confirm.evaluate(el=>getComputedStyle(el).backgroundImage.includes("repeating-linear-gradient")));
        assert.equal(await confirm.locator("b").innerText(),player);
        await click("Pick now");
      }else await option.getByText("Pick",{exact:true}).click();
      await page.locator(".pick-reveal.draft-card").filter({hasText:player}).waitFor();
      await check("draft-pick");
      await page.emulateMedia({reducedMotion:"no-preference"});
      await page.goto(root+"/arena");
      await page.locator(".arena-tile").first().waitFor();
      await check("solo");
      if(width>700)await inspect(page,".arena-tile",true);
      await page.goto(root+"/");
      await page.locator(".hc-modes").scrollIntoViewIfNeeded();
      if(width>700)await inspect(page,".hc-modes>div>a",true);
      await check("home");
      await page.close();
      console.log("PASS",width,"surfaces, motion and theme");
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

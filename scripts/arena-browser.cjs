const assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
require("node:fs").mkdirSync("build",{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true});try{
const root="http://127.0.0.1:3047";
for(const [i,mode] of ["mini","world","blind","career","legends","knockout","mega","challenge"].entries()){
 const width=[320,390,768,1366][i%4];
 const page=await browser.newPage({viewport:{width,height:870},isMobile:width<=768});
 const errors=[];page.on("pageerror",e=>errors.push(e.message.slice(0,140)));
 page.setDefaultTimeout(10000);
 const card={name:"Falcon",wins:4,seasons:1,titles:1,verified:true};
 await page.route("**/*",r=>{
   const url=r.request().url();if(url.startsWith(root+"/"))return r.continue();
   const respond=json=>r.fulfill({json,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*","Access-Control-Allow-Methods":"POST,OPTIONS"}});
   if(r.request().method()==="OPTIONS")return respond({});
   if(url.endsWith("/hd_career"))return respond({signed:true,nickname:"Me",leaders:[],history:[3,2,1].map(n=>({
     id:String(n),date:"2027-01-0"+n,team:n===2?null:"iu",title:n!==2,best:false,master:false,
     report:{number:n,name:"Test league",league:"PSL",champion:"iu",awards:[],
       table:[{team:"iu",name:"Islamabad United",won:1,score:84},{team:"kk",name:"Karachi Kings",won:0,score:80}]}
   }))});
   if(url.endsWith("/hd_social"))return respond(r.request().postDataJSON().op==="profile"?card:{self:{name:"Me"},links:[{...card,state:"Friend"}],leagues:[{name:"Friends cup",code:"xxxx",people:[card]}]});
   return r.abort();
 });
 const verify=async(tag,shot=false)=>{
   const size=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
   if(shot||size[0]<size[1])await page.screenshot({path:"build/arc-"+mode+"-"+tag+".png"});
   assert(!errors.length,errors.join());assert(size[1]<=size[0]+1,[mode,tag,...size].join(" "));
 };
 const click=name=>page.getByRole("button",{name}).first().click();
 await page.goto(root+"/arena#"+mode);
 await page.locator("select").first().selectOption({index:1});
 await click("Start new game");
 if(mode!=="knockout"){
   await page.locator(".arena-tile").first().waitFor();
   assert(!await page.getByText(/Back to viewer access/).count());
   await verify("start",true);
   if(mode==="mini"||mode==="blind"){
     const slider=page.getByRole("slider",{name:"Offer in credits"});
     const start=Number(await slider.inputValue());
     await click("Increase offer");
     assert.equal(Number(await slider.inputValue()),start+1);
     await click("Reduce offer");
     assert.equal(Number(await slider.inputValue()),start);
     await slider.press("End");
     assert(await page.getByRole("button",{name:"Increase offer"}).isDisabled());
     await slider.press("Home");
     assert(await page.getByRole("button",{name:"Reduce offer"}).isDisabled());
     await slider.fill(String(start));
   }
   await page.locator(".arena-tile").first().click();
   await page.reload();
   await click(/Resume/);
   await page.locator(".arena-tile").first().waitFor();
   for(let n=0;n<48 && await page.locator(".arena-tile").count();n++){
     if(n<1)await page.locator(".arena-tile").first().click();
     else await page.locator(".arena-tile").first().evaluate(el=>el.click());
   }
 }
 if(mode==="career")await click("Play league");
 await click("Play cup");
 await page.locator(".reward-banner").waitFor();
 const progress=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("hd.rewards.v1")));
 const points=await progress();
 assert(points.played>0&&points.xp>=30);
 await page.reload();
 await click(/Resume/);
 await page.locator(".reward-banner").waitFor();
 assert.deepEqual(await progress(),points);
 await page.locator(".arena-score").first().waitFor();
 await verify("results",true);
 const download=page.waitForEvent("download");await click("Download winners poster");assert((await download).suggestedFilename().endsWith(".png"));
 await page.locator(".arena-score").first().click();
 await page.locator(".mc-stage").first().waitFor();
 // Stadium is the default camera. Verify both directions on every replay.
 await click("Overhead");
 await click("Stadium");
 await page.locator(".mc details").filter({hasText:/\d+\/\d+ \(/}).first().locator("summary").click();
 await page.getByText("BATTING · RUNS (BALLS)").first().waitFor();
 await verify("replay");
 await click("Display");await click("AMOLED");await click("Orchid");await click("Done");
 await verify("overlay");
 await click("Display");await click(/^Light$/);await click("Done");
 if(mode==="career"){
    await click("Play international invitational");await page.getByText("International invitational",{exact:true}).waitFor();
    await click(/Review contracts/);await page.getByRole('checkbox').first().check();await click("Confirm contracts");
    await page.locator(".arena-tile").first().waitFor();await verify("renewed");
 }
 if(i===0||i===3){
   await page.goto(root+"/career#profile");
   await page.locator(".profile-card .rank-head").waitFor();
   await verify("owner-rank");
   assert.match(await page.locator(".profile-card .rank-head").innerText(),/260 XP/);
   assert.match(await page.locator(".club-trophies").innerText(),/Islamabad United/);
   assert.equal(await page.locator(".club-trophies b").textContent(),"× 2");
   await page.getByText(/Consecutive titles · 2 current · 2 best/).waitFor();
   await page.goto(root+"/career#history");
   await page.getByRole("button",{name:"Champion card",exact:true}).first().waitFor();
   await verify("history");
   await page.goto(root+"/career?owner=Falcon#social");
   await page.getByText("Friends cup").waitFor();
   await verify("club",true);
 }
 console.log("PASS",mode,width,"save, cup, poster, replay",errors);
 await page.close();
}
}finally{await browser.close()}})()

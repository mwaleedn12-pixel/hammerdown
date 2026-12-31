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
   if(url.endsWith("/hd_career"))return respond({signed:true,nickname:"Me",history:[],leaders:[]});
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
   await page.goto(root+"/career?owner=Falcon#social");
   await page.getByText("Friends cup").waitFor();
   await verify("club",true);
 }
 console.log("PASS",mode,width,"save, cup, poster, replay",errors);
 await page.close();
}
}finally{await browser.close()}})()

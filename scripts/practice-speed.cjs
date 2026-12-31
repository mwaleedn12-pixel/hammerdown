// Compare production builds on the same machine. Only the local server is used.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const root = "http://127.0.0.1:3047";
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: {width:1366,height:860} });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", r => r.request().url().startsWith(root + "/") ? r.continue() : r.abort());
    await page.routeWebSocket("**/*", ws => ws.close());
    await page.goto(root + "/practice");
    await page.getByRole("button",{name:"Karachi Kings",exact:true}).click();
    await page.locator(".training-team[aria-pressed=true]").filter({hasText:"Karachi Kings"}).waitFor();
    const samples = [];
    for(let i=0; i<10; i++){
      const ms = await page.getByRole("button",{name:"Quick match",exact:true}).evaluate(btn => new Promise((resolve,reject) => {
        const timeout = setTimeout(() => reject(Error("Match failed to load")),10000);
        const observer = new MutationObserver(() => {
          if (!document.querySelector(".playing-selector")) return;
          observer.disconnect();
          clearTimeout(timeout);
          requestAnimationFrame(() => resolve(Math.round(performance.now() - start)));
        });
        observer.observe(document.body,{subtree:true,childList:true});
        const start = performance.now();
        btn.click();
      }));
      samples.push(ms);
      await page.locator(".game-bar .step-back").click();
      await page.locator(".training-team").first().waitFor();
    }
    assert.deepEqual(errors,[]);
    console.log({firstMs:samples[0],warmMedianMs:samples.slice(1).sort((a,b)=>a-b)[4],samples});
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });

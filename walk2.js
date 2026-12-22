const {chromium}=require('@playwright/test');
(async()=>{
  const b=await chromium.launch();
  const ctx=await b.newContext({viewport:{width:1440,height:900}});
  const pg=await ctx.newPage();
  const errs=[]; pg.on('pageerror',e=>errs.push(e.message.split('\n')[0]));
  await pg.goto('http://127.0.0.1:8099/pages/jobs.html',{waitUntil:'load',timeout:30000});
  await pg.waitForTimeout(3000);
  const cards=await pg.locator('[class*="job-card"], [class*="hyt-card"]').count();
  const imgs=await pg.locator('[class*="card"] img').count();
  await pg.screenshot({path:'/downloads/walk-jobs-after.png'});
  console.log('jobs cards',cards,'images',imgs,'errors',errs.length);
  await b.close();
})();

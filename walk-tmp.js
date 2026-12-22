const {chromium}=require('@playwright/test');
(async()=>{
  const b=await chromium.launch();
  const pages=[['/index.html','walk-home'],['/pages/courses.html','walk-courses'],['/pages/jobs.html','walk-jobs'],['/pages/internships.html','walk-internships']];
  for(const [p,name] of pages){
    const ctx=await b.newContext({viewport:{width:1440,height:900}});
    const pg=await ctx.newPage();
    const errs=[];
    pg.on('pageerror',e=>errs.push(e.message.split('\n')[0]));
    pg.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text().slice(0,100));});
    let status=0;
    try{ const r=await pg.goto('http://127.0.0.1:8099'+p,{waitUntil:'load',timeout:30000}); status=r?r.status():0; }catch(e){ errs.push('goto: '+e.message.split('\n')[0]); }
    await pg.waitForTimeout(3000);
    const anyCard=await pg.locator('[class*="card"]').count();
    const visible=await pg.locator('[class*="card"]:visible').count();
    const h1=await pg.locator('h1').first().innerText().catch(()=>'');
    await pg.screenshot({path:'/downloads/'+name+'.png'});
    console.log(`${p} status=${status} cards=${anyCard} visible=${visible} h1="${h1.replace(/\n/g,' ').slice(0,50)}" errors=${errs.length}`);
    errs.slice(0,3).forEach(e=>console.log('   ERR',e));
    await ctx.close();
  }
  await b.close();
})();

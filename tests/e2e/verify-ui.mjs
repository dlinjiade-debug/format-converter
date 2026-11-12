import assert from 'node:assert/strict';
import {launchBrowser,repoFileUrl} from './helpers.mjs';
const browser=await launchBrowser();let failed=0;
const check=async(name,run)=>{try{await run();console.log('PASS',name)}catch(error){failed++;console.error('FAIL',name,error.message)}};
try{
 await check('named navigation switches actual tool panels using keyboard',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));
   const tabs=page.getByRole('tablist',{name:'转换工具'});assert.equal(await tabs.count(),1,'tools must have accessible navigation');
   const conversion=page.getByRole('tab',{name:'格式转换',exact:true});await conversion.focus();await page.keyboard.press('ArrowRight');
   assert.equal(await page.getByRole('tab',{name:'PDF 合并',exact:true}).getAttribute('aria-selected'),'true');
   assert.equal(await page.locator('#p-mg').isVisible(),true);assert.equal(await page.locator('#p-cv').isVisible(),false);
   await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#p-im').isVisible(),true);
   await page.getByRole('tab',{name:'格式转换',exact:true}).click();assert.equal(await page.locator('#p-cv').isVisible(),true);
  }finally{await page.close()}
 });
 await check('desktop tools show a usable conversion action next to the preview',async()=>{
  for(const [width,height] of [[1487,1058],[1366,768]]){
   const page=await browser.newPage({viewport:{width,height}});try{
    await page.goto(repoFileUrl('index.html'));const controls=await page.locator('#conversionControls').boundingBox(),preview=await page.locator('#previewPane').boundingBox();
    assert.ok(controls&&preview,'configuration and preview must both exist');assert.ok(controls.x+controls.width<=preview.x+1,'panes must sit next to each other');
    const action=await page.locator('#go').boundingBox();assert.ok(action&&action.y>=0&&action.y+action.height<=height,'conversion action must remain visible');assert.equal(await page.locator('#go').isDisabled(),true);
    const graphics=await page.evaluate(()=>[...document.querySelectorAll('canvas')].some(c=>getComputedStyle(c).position==='fixed'||c.closest('#us-bg')));assert.equal(graphics,false,'idle tool should not render decorative WebGL');
   }finally{await page.close()}
  }
 });
 await check('navigation is restored after a real conversion completes',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'navigation.txt',mimeType:'text/plain',buffer:Buffer.from('Navigation after conversion')});
   await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#go').click();
   await page.waitForFunction(()=>document.querySelector('#previewPage')?.textContent.includes('1 / 1'));
   assert.equal(await page.getByRole('tab',{name:'PDF 合并',exact:true}).isDisabled(),false,'completed jobs must release navigation');
   await page.getByRole('tab',{name:'PDF 合并',exact:true}).click();assert.equal(await page.locator('#p-mg').isVisible(),true);
  }finally{await page.close()}
 });
}finally{await browser.close()}
if(failed)process.exitCode=1;

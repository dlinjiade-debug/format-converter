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
 await check('common output settings remain outside the advanced disclosure',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));
   assert.equal(await page.locator('#qualitySettingsSlot #captureQuality').count(),1,'quality is a common setting, not buried in a long form');
   assert.equal(await page.locator('#outputDirectorySlot #choose-output').isVisible(),true,'output folder must be directly accessible');
   assert.equal(await page.locator('#workbenchSettings').getAttribute('open'),null);
   await page.getByRole('button',{name:'设置',exact:true}).click();assert.equal(await page.getByRole('dialog',{name:'设置',exact:true}).isVisible(),true);
   await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog',{name:'设置',exact:true}).isVisible(),false);
   assert.equal(await page.locator('#openSettings').evaluate(el=>el===document.activeElement),true);
   await page.locator('#workbenchSettings summary').click();assert.equal(await page.locator('#localFontFile').isVisible(),true);assert.equal(await page.locator('#referencePdf').isVisible(),true);
  }finally{await page.close()}
 });
 await check('unsupported folder authorization gives a visible inline explanation',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.evaluate(()=>{window.showDirectoryPicker=undefined});
   const button=page.locator('#outputDirectorySlot #choose-output');assert.equal(await button.count(),1,'output directory action must exist in the primary flow');
   await button.click();assert.match(await page.locator('#outputPathStatus').innerText(),/不支持目录授权/);assert.equal(await page.locator('#outputPathStatus').isVisible(),true);
  }finally{await page.close()}
 });
 await check('returning to an exported PDF restores a real nonblank preview',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'return.txt',mimeType:'text/plain',buffer:Buffer.from('Keep my preview after switching tools')});
   await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#go').click();await page.locator('#res .wb-page canvas').waitFor();
   const bytes=await page.evaluate(async()=>{await ensure('jspdf');const pdf=new jspdf.jsPDF();pdf.text('Merged page',20,30);return Array.from(new Uint8Array(pdf.output('arraybuffer')))});
   await page.getByRole('tab',{name:'PDF 合并',exact:true}).click();await page.locator('#fiM').setInputFiles(['first.pdf','second.pdf'].map(name=>({name,mimeType:'application/pdf',buffer:Buffer.from(bytes)})));
   await page.locator('#goM').click();await page.waitForFunction(()=>document.querySelector('#resM .wb-preview-controls')?.textContent.includes('1 / 2'));
   await page.getByRole('tab',{name:'格式转换',exact:true}).click();
   await page.waitForFunction(()=>{const c=document.querySelector('#res .wb-page canvas');return c?.width>0&&c?.height>0},{},{timeout:5000});
   assert.equal(await page.locator('#res .wb-preview-controls').count(),1,'returning must not duplicate the toolbar');
   const ink=await page.locator('#res .wb-page canvas').evaluate(c=>{const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<a.length;i+=4)if(a[i]<220||a[i+1]<220||a[i+2]<220)n++;return n});assert.ok(ink>20,'restored preview must contain the actual page');
  }finally{await page.close()}
 });
 await check('inactive preview resources are released and rebuilt on return',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'inactive.txt',mimeType:'text/plain',buffer:Buffer.from('Release inactive preview resources')});
   await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#go').click();await page.locator('#res .wb-page canvas').waitFor();
   await page.getByRole('tab',{name:'PDF 合并',exact:true}).click();assert.equal(await page.locator('#res canvas').count(),0,'hidden tools should not retain decoded page canvases');
   await page.getByRole('tab',{name:'格式转换',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#res canvas')?.width>0);
  }finally{await page.close()}
 });
 await check('image results show the actual image rather than a PDF canvas',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'image.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#e11d48"/></svg>')});
   await page.locator('#fg .fb').filter({hasText:'.png'}).click();await page.locator('#go').click();await page.waitForFunction(()=>document.querySelector('#res .wb-image')?.naturalWidth>0);
   assert.equal(await page.locator('#res .wb-page').count(),0);assert.equal(await page.locator('#previewPane [data-preview-empty]').isVisible(),false);
  }finally{await page.close()}
 });
}finally{await browser.close()}
if(failed)process.exitCode=1;

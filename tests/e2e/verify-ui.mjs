import assert from 'node:assert/strict';
import {launchBrowser,repoFileUrl} from './helpers.mjs';
import {buildFixture} from './fixture-factory.mjs';
const filter=process.argv[2]?new RegExp(process.argv[2],'i'):null;
const browser=await launchBrowser();let failed=0,executed=0;
const check=async(name,run)=>{
 if(filter&&!filter.test(name))return;executed++;let timer;console.log('CHECK',name);
 const guard=new Promise((_,reject)=>{timer=setTimeout(()=>{const error=new Error('UI check exceeded 20 seconds: '+name);error.name='UITestTimeout';void browser.close().catch(()=>{});reject(error)},20000)});
 try{await Promise.race([run(),guard]);console.log('PASS',name)}catch(error){failed++;console.error('FAIL',name,error.message);if(error.name==='UITestTimeout')throw error}finally{clearTimeout(timer)}
};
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
   await page.evaluate(()=>document.querySelector('#goM').addEventListener('click',()=>{window.mergeControlsLocked=document.querySelector('#tab-cv').disabled&&document.querySelector('#fiM').disabled}));
   await page.locator('#goM').click();await page.waitForFunction(()=>document.querySelector('#resM .wb-preview-controls')?.textContent.includes('1 / 2'));
   assert.equal(await page.evaluate(()=>window.mergeControlsLocked),true,'merging must lock conflicting navigation and inputs');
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
 await check('formats are keyboard-operable and completion advances the workflow',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'键盘转换示例.txt',mimeType:'text/plain',buffer:Buffer.from('Keyboard format and workflow')});
   const target=page.getByRole('button',{name:'PDF',exact:true});assert.equal(await target.count(),1,'format choices must be actual accessible controls');await target.focus();await page.keyboard.press('Enter');assert.equal(await target.getAttribute('aria-pressed'),'true');
   await page.locator('#go').click();await page.locator('#res .wb-page canvas').waitFor();assert.equal(await page.locator('[data-stepper=cv] [aria-current=step]').getAttribute('data-step'),'3');
  }finally{await page.close()}
 });
 await check('running jobs lock conflicting controls and replacement input stays fresh',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'pending.txt',mimeType:'text/plain',buffer:Buffer.from('A pending conversion line\n'.repeat(6000))});
   await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#go').click();await page.waitForFunction(()=>isConversionRunning());
   assert.equal(await page.locator('#fg .fb').first().isDisabled(),true,'format cannot change mid-job');assert.equal(await page.locator('#captureQuality').isDisabled(),true);
   await page.locator('#fi').setInputFiles({name:'replacement.txt',mimeType:'text/plain',buffer:Buffer.from('Fresh input')});await page.waitForFunction(()=>!isConversionRunning());
   assert.equal(await page.locator('#fiName').textContent(),'replacement.txt');assert.equal(await page.locator('#prog').isVisible(),false,'an old cancel status must not cover fresh input');assert.equal(await page.locator('#res').isVisible(),false);
  }finally{await page.close()}
 });
 await check('PPT compatibility actions stay accessible inside advanced settings',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'minimal.pptx',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',buffer:await buildFixture({pages:12})});await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();
   assert.equal(await page.locator('#workbenchSettings #pptOptions').count(),1,'rare compatibility controls must not clutter the main flow');
   await page.locator('#workbenchSettings summary').click();assert.equal(await page.locator('#printPpt').isVisible(),true);
  }finally{await page.close()}
 });
 await check('image merge advances its own workflow without clearing another result',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'retained.txt',mimeType:'text/plain',buffer:Buffer.from('Retain this independent result')});await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#go').click();await page.locator('#res .wb-page canvas').waitFor();
   await page.getByRole('tab',{name:'图片合并 PDF',exact:true}).click();const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=60;c.getContext('2d').fillRect(0,0,80,60);return Array.from(Uint8Array.from(atob(c.toDataURL().split(',')[1]),x=>x.charCodeAt(0)))});
   await page.locator('#fiI').setInputFiles([{name:'one.png',mimeType:'image/png',buffer:Buffer.from(png)},{name:'two.png',mimeType:'image/png',buffer:Buffer.from(png)}]);await page.locator('#goI').click();await page.waitForFunction(()=>document.querySelector('#resI .wb-preview-controls')?.textContent.includes('1 / 2'));
   assert.equal(await page.locator('[data-stepper=im] [aria-current=step]').getAttribute('data-step'),'3');
   await page.locator('#resI > .rst').click();assert.equal(await page.locator('#il .it').count(),0,'reset must clear image inputs, not the format conversion tool');
   await page.getByRole('tab',{name:'格式转换',exact:true}).click();assert.equal(await page.locator('#res .dl').isVisible(),true);
  }finally{await page.close()}
 });
 await check('selected-file metadata uses actual preflight page count',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'真实预检示例.pptx',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',buffer:await buildFixture({pages:12})});
   await page.waitForFunction(()=>document.querySelector('#fiMeta')?.textContent.includes('12 页'),{},{timeout:5000});assert.match(await page.locator('#fiMeta').textContent(),/PPTX/);
  }finally{await page.close()}
 });
 await check('long names stay contained and failed conversion never claims completion',async()=>{
  const page=await browser.newPage({viewport:{width:390,height:844}});try{
   await page.goto(repoFileUrl('index.html'));const name='非常长的中文文件名_'.repeat(6)+'.docx';await page.locator('#fi').setInputFiles({name,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:Buffer.from('not a valid document')});await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();
   assert.equal(await page.locator('#fiName').textContent(),name);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.locator('#wordMode').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('#go'))&Node.DOCUMENT_POSITION_FOLLOWING)),true);
   await page.locator('#go').click();await page.locator('#res .res-err').waitFor();assert.notEqual(await page.locator('[data-stepper=cv] [aria-current=step]').getAttribute('data-step'),'3');assert.equal(await page.locator('#res .dl').count(),0);
  }finally{await page.close()}
 });
 await check('small layouts keep advanced controls and long output paths contained',async()=>{
  for(const [width,height] of [[1366,768],[390,844]]){
   const page=await browser.newPage({viewport:{width,height}});try{
    await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'small.txt',mimeType:'text/plain',buffer:Buffer.from('Responsive layout')});await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#workbenchSettings summary').click();
    await page.locator('#path-output').evaluate(el=>el.textContent='D:\\很长的输出目录\\'.repeat(35));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'advanced settings and paths must not overflow horizontally');
    const button=await page.locator('#go').boundingBox();assert.ok(button.y>=0&&button.y+button.height<=height,'primary action must stay reachable without closing advanced settings');
   }finally{await page.close()}
  }
 });
 await check('selecting a replacement file returns the control pane to its file context',async()=>{
  const page=await browser.newPage({viewport:{width:1366,height:768}});try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'previous.txt',mimeType:'text/plain',buffer:Buffer.from('Previous file')});await page.locator('#workbenchSettings summary').click();
   await page.locator('#conversionControls .control-scroll').evaluate(el=>el.scrollTop=el.scrollHeight);assert.ok(await page.locator('#conversionControls .control-scroll').evaluate(el=>el.scrollTop)>0);
   await page.locator('#fi').setInputFiles({name:'new-context.txt',mimeType:'text/plain',buffer:Buffer.from('New file context')});
   assert.equal(await page.locator('#conversionControls .control-scroll').evaluate(el=>el.scrollTop),0,'new input must not remain scrolled to old advanced settings');
  }finally{await page.close()}
 });
 for(const valid of [true,false])await check('PPT printing replacement restores controls for '+(valid?'valid':'corrupt')+' input',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'printing.pptx',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',buffer:valid?await buildFixture({pages:1,kind:'visual'}):Buffer.from('corrupt PPTX')});await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#workbenchSettings summary').click();
   // Delay only the library-loading boundary; parsing, cancellation and UI stay real.
   await page.evaluate(()=>{const original=ensure,gate=new Promise(resolve=>window.releasePrintLoad=resolve);window.ensure=async name=>{if(name==='PptxRenderer'){window.printLoadWaiting=true;await gate}return original(name)}});
   await page.locator('#printPpt').click();await page.waitForFunction(()=>window.printLoadWaiting);
   await page.locator('#fi').setInputFiles({name:'after-print.txt',mimeType:'text/plain',buffer:Buffer.from('Fresh input after printing')});await page.evaluate(()=>window.releasePrintLoad());await page.waitForFunction(()=>!isConversionRunning());
   assert.equal(await page.locator('#tab-mg').isDisabled(),false,'printing must release tool navigation');assert.equal(await page.locator('#fg .fb').first().isDisabled(),false,'replacement formats must unlock');assert.equal(await page.locator('#go').isDisabled(),true,'no format was selected for the replacement');assert.equal(await page.locator('#res').isVisible(),false,'stale print errors must not replace new input');
   await page.getByRole('button',{name:'PDF',exact:true}).click();await page.locator('#go').click();await page.waitForFunction(()=>document.querySelector('#previewPage')?.textContent.includes('1 / 1'));
  }finally{await page.close()}
 });
 await check('editing PDF merge inputs invalidates the previous downloadable result',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));const bytes=await page.evaluate(async()=>{await ensure('jspdf');const pdf=new jspdf.jsPDF();pdf.text('Merge selection',20,30);return Array.from(new Uint8Array(pdf.output('arraybuffer')))}),input=name=>({name,mimeType:'application/pdf',buffer:Buffer.from(bytes)});
   await page.locator('#tab-mg').click();await page.locator('#fiM').setInputFiles([input('one.pdf'),input('two.pdf')]);await page.locator('#goM').click();await page.waitForFunction(()=>document.querySelector('#resM .wb-preview-controls')?.textContent.includes('1 / 2'));
   await page.locator('#fiM').setInputFiles(input('three.pdf'));assert.equal(await page.locator('#ml .mi').count(),3);assert.equal(await page.locator('#resM').isVisible(),false,'two-page result is not current for three files');assert.equal(await page.locator('#resM .dl').count(),0);assert.equal(await page.locator('#resM canvas').count(),0);
   await page.locator('#goM').click();await page.waitForFunction(()=>document.querySelector('#resM .wb-preview-controls')?.textContent.includes('1 / 3'));
  }finally{await page.close()}
 });
 await check('removing image merge inputs invalidates the previous downloadable result',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#tab-im').click();const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=16;c.getContext('2d').fillRect(0,0,16,16);return Array.from(Uint8Array.from(atob(c.toDataURL().split(',')[1]),x=>x.charCodeAt(0)))});
   await page.locator('#fiI').setInputFiles({name:'merge.png',mimeType:'image/png',buffer:Buffer.from(png)});await page.locator('#goI').click();await page.waitForFunction(()=>document.querySelector('#resI .wb-preview-controls')?.textContent.includes('1 / 1'));
   await page.locator('#il .it button').click();assert.equal(await page.locator('#il .it').count(),0);assert.equal(await page.locator('#resI').isVisible(),false,'empty selection cannot keep a completed result');assert.equal(await page.locator('#resI .dl').count(),0);assert.equal(await page.locator('#resI canvas').count(),0);
  }finally{await page.close()}
 });
 await check('cancelling replacement selection preserves the unsaved result',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'keep-unsaved.txt',mimeType:'text/plain',buffer:Buffer.from('Keep this unsaved result')});await page.getByRole('button',{name:'PDF',exact:true}).click();await page.locator('#go').click();await page.locator('#res .wb-page canvas').waitFor();
   const url=await page.locator('#res .dl').getAttribute('href'),choosing=page.waitForEvent('filechooser');await page.locator('#fiX').click();await(await choosing).setFiles([]);
   assert.equal(await page.locator('#res .dl').isVisible(),true,'cancelled chooser must preserve the download');assert.equal(await page.locator('#res .dl').getAttribute('href'),url);assert.equal(await page.locator('#fi2').isVisible(),true);assert.equal(await page.getByRole('button',{name:'PDF',exact:true}).getAttribute('aria-pressed'),'true');assert.ok(await page.evaluate(async u=>(await(await fetch(u)).blob()).size,url)>1000,'preserved Blob must remain usable');
  }finally{await page.close()}
 });
 await check('PDF preview pagination responds to keyboard controls',async()=>{
  const page=await browser.newPage();try{
   await page.goto(repoFileUrl('index.html'));await page.locator('#fi').setInputFiles({name:'keyboard-pages.pptx',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',buffer:await buildFixture({pages:2,kind:'visual'})});await page.locator('#fg .fb').filter({hasText:'.pdf'}).click();await page.locator('#go').click();await page.waitForFunction(()=>document.querySelector('#previewPage')?.textContent.includes('1 / 2'));
   await page.locator('#previewNext').focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('#previewPage')?.textContent.includes('2 / 2'));await page.getByRole('spinbutton',{name:'预览页码'}).fill('1');await page.keyboard.press('Tab');await page.waitForFunction(()=>document.querySelector('#previewPage')?.textContent.includes('1 / 2'));
  }finally{await page.close()}
 });
}finally{await browser.close()}
if(!executed){console.error('No UI tests matched the supplied filter');failed++}
if(failed)process.exitCode=1;

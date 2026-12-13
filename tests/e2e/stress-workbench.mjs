import assert from 'node:assert/strict';
import { cpus, platform, totalmem } from 'node:os';
import { launchBrowser, repoFileUrl } from './helpers.mjs';
import { buildFixture } from './fixture-factory.mjs';

const mib = n => Math.round(n / 104857.6) / 10;
const ppt = (name, buffer) => ({name, buffer, mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
const started = performance.now();
const browser = await launchBrowser();
// Playwright's locator timeouts don't cover long page.evaluate calls.
const watchdog = setTimeout(() => {
  console.error('Workbench stress run exceeded 8 minutes');
  process.exitCode = 1;
  void browser.close().catch(() => {});
}, 480000);
const errors = [], external = [];
try {
  const page = await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^https?:/i.test(request.url()))external.push(request.url())});
  let downloads=0;
  page.on('download',()=>downloads++);
  await page.goto(repoFileUrl('index.html'));
  const cdp = await page.context().newCDPSession(page);
  async function heap() {
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
    return { jsMiB:mib(usedSize), backingStorageMiB:backingStorageSize===undefined?null:mib(backingStorageSize) };
  }
  async function settledHeap() {
    await cdp.send('HeapProfiler.collectGarbage');
    return heap();
  }
  async function convert(input, target) {
    await page.locator('#fi').setInputFiles(input);
    await page.getByRole('button',{name:target,exact:true}).click({timeout:10000});
    const start=performance.now();
    await page.locator('#go').click();
    const result=page.locator('#res .dl, #res .res-err');
    await result.waitFor({timeout:150000});
    if(await result.evaluate(el=>el.classList.contains('res-err')))throw new Error(await result.innerText());
    return Math.round(performance.now()-start);
  }
  async function checkPptPdf(expectedPages,{full,gradientShape}) {
    return page.evaluate(async ({expectedPages,full,gradientShape})=>{
      const blob=await (await fetch(document.querySelector('#res .dl').href)).blob();
      const pdf=await openPdf(blob), ratioFailures=[], white=[], missingGreen=[], wrongText=[];
      try {
        const indices=full?Array.from({length:pdf.numPages},(_,i)=>i+1):[1,pdf.numPages];
        for(const n of new Set(indices)){
          const p=await pdf.getPage(n), vp=p.getViewport({scale:1});
          if(Math.abs(vp.width/vp.height-16/9)>.01)ratioFailures.push(n);
          const c=await renderPage(pdf,n,.25);
          try {
            const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
            let ink=0,green=0;
            for(let i=0;i<pixels.length;i+=4){const [r,g,b]=[pixels[i],pixels[i+1],pixels[i+2]];if(Math.min(r,g,b)<248)ink++;if(g>125&&g>1.5*r&&g>1.25*b)green++}
            if(ink<50)white.push(n);
            if(gradientShape&&green<100)missingGreen.push(n);
            const text=(await p.getTextContent()).items.map(item=>item.str||'').join(' ').replace(/\s+/g,' ');
            if(!new RegExp('\\bLine '+n+' 2019\\b').test(text))wrongText.push(n);
          }finally{c.width=c.height=0}
        }
        return {expectedPages,pages:pdf.numPages,pagesChecked:new Set(indices).size,bytes:blob.size,ratioFailures,white,missingGreen,wrongText};
      }finally{await pdf.destroy()}
    },{expectedPages,full,gradientShape});
  }
  function assertPpt(result) {
    assert.equal(result.pages,result.expectedPages);
    for(const key of ['ratioFailures','white','missingGreen','wrongText'])assert.deepEqual(result[key],[],key);
  }

  console.log(JSON.stringify({environment:{os:platform(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramMiB:mib(totalmem()),browser:browser.version()},memoryMeasurement:'Chromium renderer JS heap and backing storage sampled, not total RAM/RSS or a peak-memory bound'}));
  const deck=await buildFixture({pages:120,kind:'visual'});
  console.log('CHECK 120-page PPT via the complete workbench flow');
  const pptMs=await convert(ppt('pressure-120.pptx',deck),'PDF');
  const largePpt=await checkPptPdf(120,{full:true,gradientShape:true});
  assertPpt(largePpt);
  await page.waitForFunction(()=>document.querySelector('#previewPage')?.textContent==='1 / 120');
  await page.getByRole('spinbutton',{name:'预览页码'}).fill('120');
  await page.keyboard.press('Tab');
  await page.waitForFunction(()=>document.querySelector('#previewPage')?.textContent==='120 / 120');
  console.log(JSON.stringify({case:'PPT 120',ms:pptMs,sourceBytes:deck.length,...largePpt}));

  console.log('CHECK 60-page scanned PDF to Word');
  const scanned=await page.evaluate(async()=>{
    await ensure('jspdf');
    const c=document.createElement('canvas');c.width=600;c.height=840;
    const ctx=c.getContext('2d'),pdf=new jspdf.jsPDF({unit:'pt',format:[600,840]});
    for(let n=1;n<=60;n++){
      if(n>1)pdf.addPage([600,840]);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,600,840);
      ctx.fillStyle='#17335c';ctx.fillRect(8,8,584,18);ctx.fillRect(8,814,584,18);
      ctx.font='bold 64px sans-serif';ctx.fillText('SCAN '+n,36,130);
      for(let row=0;row<36;row++)ctx.fillRect(40,180+row*16,500-((n+row)*19)%140,4);
      pdf.addImage(c.toDataURL('image/jpeg',.8),'JPEG',0,0,600,840);
    }
    c.width=c.height=0;
    const bytes=new Uint8Array(pdf.output('arraybuffer'));
    let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);
  });
  const scanBytes=Buffer.from(scanned,'base64');
  const scanMs=await convert({name:'pressure-scanned.pdf',mimeType:'application/pdf',buffer:scanBytes},'Word 文档');
  const word=await page.evaluate(async()=>{
    const blob=await(await fetch(document.querySelector('#res .dl').href)).blob();
    const zip=await JSZip.loadAsync(await blob.arrayBuffer()),xml=await zip.file('word/document.xml').async('string');
    const sizes=[...xml.matchAll(/<w:pgSz\b[^>]*\bw:w="(\d+)"[^>]*\bw:h="(\d+)"/g)];
    const images=Object.keys(zip.files).filter(n=>/^word\/media\/[^/]+$/.test(n)),borderFailures=[];
    const c=document.createElement('canvas');c.width=60;c.height=84;const ctx=c.getContext('2d');
    for(const name of images){
      const bitmap=await createImageBitmap(new Blob([await zip.file(name).async('uint8array')],{type:'image/jpeg'}));
      try{
        ctx.drawImage(bitmap,0,0,60,84);
        if(![1,82].every(y=>{const [r,g,b]=ctx.getImageData(30,y,1,1).data;return r<100&&g<120&&b<160}))borderFailures.push(name);
      }finally{bitmap.close()}
    }
    c.width=c.height=0;
    return {bytes:blob.size,sections:(xml.match(/<w:sectPr\b/g)||[]).length,drawings:(xml.match(/<w:drawing\b/g)||[]).length,
      imageParts:images.length,borderFailures,
      correctSizes:sizes.filter(([,w,h])=>Number(w)===12000&&Number(h)===16800).length,
      scannedWarning:/图片型 PDF/.test(document.querySelector('#res .conversion-warning')?.textContent||'')};
  });
  assert.equal(word.sections,60);assert.equal(word.drawings,60);assert.equal(word.imageParts,60);assert.equal(word.correctSizes,60);assert.equal(word.scannedWarning,true);assert.deepEqual(word.borderFailures,[],'embedded page images must retain both edge marks');
  console.log(JSON.stringify({case:'scanned PDF 60',ms:scanMs,sourceBytes:scanBytes.length,...word}));

  console.log('CHECK 20 sequential 8-page conversions, real preview and tab switching without reload');
  const repeat=await buildFixture({pages:8,kind:'mixed'});
  const times=[],heapAfterGc=[];
  for(let n=1;n<=20;n++){
    times.push(await convert(ppt(`cycle-${n}.pptx`,repeat),'PDF'));
    await page.waitForFunction(()=>document.querySelector('#previewStatus')?.textContent.includes('可搜索文字已检测到'));
    await page.locator('#tab-mg').click();
    assert.equal(await page.locator('#res canvas').count(),0);
    await page.locator('#tab-cv').click();
    await page.waitForFunction(()=>document.querySelector('#previewStatus')?.textContent.includes('可搜索文字已检测到'));
    assert.equal(await page.locator('#res .wb-preview-controls').count(),1);
    if(n===1||n%5===0){
      assertPpt(await checkPptPdf(8,{full:n===20,gradientShape:false}));
      heapAfterGc.push({cycle:n,...await settledHeap()});
      console.log(JSON.stringify({cycle:n,ms:times.at(-1),memory:heapAfterGc.at(-1)}));
    }
  }
  assert.equal(downloads,0,'nothing is downloaded automatically');
  const event=page.waitForEvent('download');await page.locator('#res .dl').click();
  assert.equal((await event).suggestedFilename(),'cycle-20.pdf');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const sorted=times.slice().sort((a,b)=>a-b);
  console.log(JSON.stringify({case:'20 x 8 PPT',minMs:sorted[0],p50Ms:(sorted[9]+sorted[10])/2,p95Ms:sorted[18],maxMs:sorted.at(-1),heapAfterGc,elapsedMs:Math.round(performance.now()-started),externalRequests:external.length,pageErrors:errors.length}));
}finally{
  clearTimeout(watchdog);
  await browser.close();
}

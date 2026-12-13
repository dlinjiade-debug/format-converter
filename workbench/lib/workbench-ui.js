/* Presentation only. File bytes and native permissions belong to the engines/workbench. */
(function(root){
 'use strict';
 const $=id=>document.getElementById(id),stages={cv:'empty',mg:'empty',im:'empty'};let screen='cv',lastFocus=null;
 const ids={cv:'res',mg:'resM',im:'resI'};
 function setStage(stage,id='cv'){
  if(!(id in stages))return;stages[id]=stage;
  const current=stage==='completed'?3:stage==='empty'?1:2;
  for(const node of document.querySelectorAll(`[data-stepper="${id}"] li`)){
   const n=Number(node.dataset.step);node.toggleAttribute('data-current',n===current);node.toggleAttribute('data-complete',n<current);
   if(n===current)node.setAttribute('aria-current','step');else node.removeAttribute('aria-current');
  }
  sync();
 }
 function sync(){
  for(const [id,resultId] of Object.entries(ids)){
   const pane=$('p-'+id),result=$(resultId);if(!pane||!result)continue;
   const blank=pane.querySelector('[data-preview-empty]'),hasResult=result.classList.contains('show');
   if(blank)blank.hidden=hasResult;
  }
  const valid=!!document.querySelector('#fg .fb.on'),busy=!!root.isConversionRunning?.();
  if($('go')&&$('go').disabled!==(!valid||busy))$('go').disabled=!valid||busy;
  for(const tab of document.querySelectorAll('#tabs .tab'))if(tab.disabled!==busy)tab.disabled=busy;
  const picked=$('fi2')?.classList.contains('show');if($('fileSelection'))$('fileSelection').classList.toggle('file-picked',!!picked);
  const title=document.querySelector('#fileSelection .section-title');if(title&&title.textContent!==(picked?'已选文件':'选择文件'))title.textContent=picked?'已选文件':'选择文件';
  for(const b of document.querySelectorAll('#fg .fb')){b.setAttribute('aria-pressed',String(b.classList.contains('on')));b.disabled=busy}
  for(const input of document.querySelectorAll('#fiM,#fiI,.mi-x,.it button'))input.disabled=busy;
 }
 function selectScreen(id){
  if(!(id in ids)||root.isConversionRunning?.())return;screen=id;
  for(const tab of document.querySelectorAll('#tabs .tab')){const active=tab.dataset.t===id;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1}
  for(const key of Object.keys(ids))$('p-'+key).hidden=key!==id;
  sync();const host=$(ids[id])?.querySelector('.res-ok');
  if(host)root.ConversionWorkbench?.refreshPreview?.(host).catch(()=>{});
  else root.ConversionWorkbench?.disposePreview();
 }
 function openSettings(){const dialog=$('appSettings');if(!dialog||dialog.open)return;lastFocus=document.activeElement;dialog.showModal()}
 function closeSettings(){const dialog=$('appSettings');if(!dialog?.open)return;dialog.close()}
 function init(){
  for(const tab of document.querySelectorAll('#tabs .tab')){
   tab.addEventListener('click',()=>selectScreen(tab.dataset.t));
   tab.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const tabs=[...document.querySelectorAll('#tabs .tab')],index=tabs.indexOf(tab),next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;selectScreen(tabs[next].dataset.t);tabs[next].focus();
   });
  }
  $('openSettings')?.addEventListener('click',openSettings);$('closeSettings')?.addEventListener('click',closeSettings);
  $('appSettings')?.addEventListener('close',()=>{if(lastFocus?.isConnected)lastFocus.focus()});
  document.addEventListener('click',event=>{if(event.target.closest('#fg .fb')){setStage('ready');sync()}});
  $('fi')?.addEventListener('change',sync);
  const watched=[$('fi2'),$('fg'),...Object.values(ids).map($)].filter(Boolean),observer=new MutationObserver(sync);
  for(const node of watched)observer.observe(node,{attributes:true,attributeFilter:['class'],childList:true});
  selectScreen(screen);for(const key of Object.keys(stages))setStage(stages[key],key);
 }
 root.WorkbenchUI={selectScreen,setStage,openSettings,closeSettings,sync};document.addEventListener('DOMContentLoaded',init,{once:true});
})(window);

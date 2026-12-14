/** Executed after document.fonts.ready in the existing Chromium renderer.
 * Browser line boxes use real glyph metrics, kerning and wrapping. Each element
 * gets at most 65 size probes, never below its declared readability floor.
 * Legacy HTML without data-fit-* is untouched. Text remains text, never HTML.
 */
export const FONT_FIT_PROBE = `(() => {
 const results=[];
 for(const node of document.querySelectorAll('[data-fit-max]')){
  const max=Number(node.dataset.fitMax), min=Number(node.dataset.fitMin);
  if(!Number.isFinite(max)||!Number.isFinite(min)||min<24||max<min||max>152)throw Error('Invalid fitting bounds');
  const source=node.textContent;
  const sourceWithBreaks=node.innerText || source;
  const variants=[sourceWithBreaks];
  // Preserve inner markup (strikethrough spans etc.) across size probes —
  // textContent assignment would flatten decorated headlines.
  const fitHtml=node.innerHTML;
  if(node.dataset.fitVariant)variants.push(node.dataset.fitVariant);
  let fitted=false, attempts=0;
  for(const value of variants.slice(0,2)){
   node.innerHTML=fitHtml;
   for(let size=max;size>=min;size=Math.max(min,size-2)){
    attempts++;node.style.fontSize=size+'px';
    const range=document.createRange();range.selectNodeContents(node);
    const rects=Array.from(range.getClientRects());const box=node.getBoundingClientRect();
    const fits=rects.length>0&&rects.every(r=>r.left>=box.left-1&&r.right<=box.right+1&&r.bottom<=box.bottom+1)&&node.scrollHeight<=node.clientHeight+1&&node.scrollWidth<=node.clientWidth+1;
    if(fits){fitted=true;break;}if(size===min)break;
   }
   if(fitted)break;
  }
  node.dataset.fitResult=fitted?'PASS':'FAIL';
  const finalRange=document.createRange();finalRange.selectNodeContents(node);
  const tops=[];
  for(const r of finalRange.getClientRects())if(r.width>0&&r.height>0&&!tops.some(y=>Math.abs(y-r.top)<2))tops.push(r.top);
  results.push({region:node.closest('[data-region]')?.dataset.region??'unknown',text:source.length,fontPx:parseFloat(node.style.fontSize),attempts,passed:fitted,width:node.clientWidth,height:node.clientHeight,lines:tops.length});
 }
 return results;
})()`;
export interface FontFitResult {
  region: string;
  text: number;
  fontPx: number;
  attempts: number;
  passed: boolean;
  width: number;
  height: number;
  /** Actual wrapped line count after fitting, absent on historical reports. */
  lines?: number;
}

/** Actual rendered ink boxes, not declared container area. Advisory only. */
export const REGIONAL_PROBE = `(() => {
 if(!document.body.dataset.composition)return null;
 const regions=Array.from(document.querySelectorAll('section[data-region]'));
 const rects=[];const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  const n=walker.currentNode;if(!n.textContent.trim()||n.parentElement.closest('svg,script,style'))continue;
  const range=document.createRange();range.selectNodeContents(n);
  for(const r of range.getClientRects())rects.push({x:r.x,y:r.y,width:r.width,height:r.height});
 }
 for(const svg of document.querySelectorAll('section svg')){const r=svg.getBoundingClientRect();rects.push({x:r.x,y:r.y,width:r.width,height:r.height});}
 const diagnostics=[];const metrics=regions.map(el=>{
  const b=el.getBoundingClientRect();const inside=rects.filter(r=>r.x>=b.x-1&&r.y>=b.y-1&&r.x+r.width<=b.right+1&&r.y+r.height<=b.bottom+1);
  const inkArea=inside.reduce((n,r)=>n+r.width*r.height,0);const ratio=inkArea/(b.width*b.height);
  if(ratio<0.12&&el.dataset.qa!=='cta')diagnostics.push({code:'REGION_TOO_EMPTY',region:el.dataset.region,severity:'REVIEW',detail:'Actual text/image box area below 12% of region'});
  return {region:el.dataset.region,inkRatio:ratio};
 });
 let largestEmptyBand=0,run=0;
 for(let y=160;y<1360;y+=40){
  const occupied=rects.some(r=>r.y<y+40&&r.y+r.height>y&&r.x<920&&r.x+r.width>80);
  run=occupied?0:run+40;largestEmptyBand=Math.max(largestEmptyBand,run);
 }
 if(largestEmptyBand>200)diagnostics.push({code:'EXCESSIVE_UNUSED_SPACE',region:'canvas',severity:'REVIEW',detail:'Unoccupied horizontal band exceeds 200px'});
 return {regions:metrics,largestEmptyBand,diagnostics};
})()`;
export interface RegionalRenderReport {
  regions: { region: string; inkRatio: number }[];
  largestEmptyBand: number;
  diagnostics: { code: string; region: string; severity: 'REVIEW'; detail: string }[];
}

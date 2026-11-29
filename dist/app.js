'use strict';
const $ = id => document.getElementById(id);
const groups = {
  glabella: {name:'印堂', title:'印堂與命宮', desc:'先找到左右眉頭，再看兩眉之間的區域。教材稱此處為「印堂」，在十二宮的說法裡也叫「命宮」。', source:'《面相（一）》第 22、27 頁・《形質相學》第一冊第 24 張', pts:[['center','印堂中心',308,158]],label:[110,109]},
  brow: {name:'眉眼', title:'眉長與眼長', desc:'在畫面左側選同一組眉眼，依序標記眉頭、眉尾、內眼角與外眼角，再比較兩者的水平跨度。照片若已鏡像，仍以畫面左側為準。', source:'《面相（一）》第 5 頁・《形質相學》第二冊第 70 張',pts:[['browIn','眉頭',292,160],['browOut','眉尾',230,161],['eyeIn','內眼角',286,187],['eyeOut','外眼角',244,182]],label:[72,210]},
  nose: {name:'鼻部', title:'鼻準與鼻翼',desc:'先指認鼻尖的「鼻準」，再找兩側鼻翼。教材將鼻準與兩側鼻翼合稱的區域放在「財帛宮」條目中。',source:'《面相（一）》第 34 頁・《形質相學》第二冊第 73 張',pts:[['tip','鼻準',310,230],['wingL','畫面左鼻翼',284,241],['wingR','畫面右鼻翼',335,240]],label:[467,272]}
};
const keys = Object.keys(groups);
const defaults = Object.fromEntries(Object.values(groups).flatMap(g=>g.pts.map(([id,,x,y])=>[id,[x/600,y/450]])));
const storageKey = 'mianxiang-atlas.teacher.portrait-v2';
let calibration = {points:structuredClone(defaults), reviews:{}, notes:{}};
function validPoint(p){return Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)}
try {
  const saved = JSON.parse(localStorage.getItem(storageKey)||'null');
  if(saved) {
    for(const id of Object.keys(defaults)) if(validPoint(saved.points?.[id]))calibration.points[id]=saved.points[id];
    for(const k of keys){calibration.notes[k]=typeof saved.notes?.[k]==='string'?saved.notes[k]:'';calibration.reviews[k]=saved.reviews?.[k]===true}
  }
} catch {}
const session={photo:null,points:{},skips:new Set(),group:'glabella',view:'studio',chosen:null,markers:true};
let photoEpoch=0, cameraEpoch=0, stream=null, shot=null;
const messages={studio:['面相教材實作','部位觀察工作台','從一張正面圖開始，對照印堂、眉眼與鼻部的教材位置。'],teacher:['教學備課','教師核對工作台','逐一核對示範人像上的點位與出處，將修正與核對結果保存在這台裝置。'],report:['本次練習','觀察報告','依照本次標記整理可觀察的部位與教材出處。']};
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined) el.textContent=text;if(cls)el.className=cls;return el}
function action(label,fn,cls){const btn=node('button',label,cls);btn.type='button';btn.onclick=fn;return btn}
function status(t=''){$('notice').textContent=t}
function isTeacher(){return session.view==='teacher'}
function showPhoto(){return !!session.photo&&!isTeacher()}
function points(){return showPhoto()?session.points:calibration.points}
function dims(){return showPhoto()?[session.photo.w,session.photo.h]:[600,450]}
function setView(view){
  if(!messages[view])return;
  session.view=view;session.chosen=null;status();
  if(location.hash.slice(1)!==view) history.replaceState(null,'','#'+view);
  render();
}
function chooseGroup(key){
  session.group=key;session.chosen=null;status();render();
}
function persist(){
  try{localStorage.setItem(storageKey,JSON.stringify(calibration));return true}catch{status('此瀏覽器無法保存核對記錄。可以下載備份。');return false}
}
function groupState(key,source=points(),skip=showPhoto()&&session.skips.has(key)){
  if(skip)return {kind:'skip',message:'此區看不清楚，已略過。'};
  const defs=groups[key].pts, count=defs.filter(([id])=>validPoint(source[id])).length;
  if(count!==defs.length) return {kind:'pending',message:count?'已標 '+count+'／'+defs.length+' 個點位，請補完後再比較。':'尚未標記。'};
  if(key==='brow'){
    const [b1,b2,e1,e2]=defs.map(([id])=>source[id]);const bw=b1[0]-b2[0],ew=e1[0]-e2[0];
    if (bw<=0||ew<=0||Math.abs(b1[0]-e1[0])>Math.max(bw,ew)*1.5||Math.abs(b2[0]-e2[0])>Math.max(bw,ew)*1.5||(b1[1]+b2[1])>=(e1[1]+e2[1]))return {kind:'check',message:'請核對點位順序，並確認眉毛與眼睛在畫面左側、屬於同一組。'};
    const diff=(bw-ew)/ew;
    const meaning=Math.abs(diff)<=.05?'眉、眼的水平跨度接近。':diff>0?'眉的水平跨度較長，可對照教材的「長眉」。':'眉的水平跨度較短，可對照教材的「短眉」。';
    return {kind:'ready',message:meaning+' 按這組點位，眉長約為眼長的 '+(bw/ew).toFixed(2)+' 倍。'};
  }
  if(key==='nose'){
    if(!(source.wingL[0]<source.tip[0]&&source.tip[0]<source.wingR[0]))return {kind:'check',message:'鼻準應位於畫面左、右鼻翼之間，請再確認三個點位。'};
    return {kind:'ready',message:'已標出鼻準與兩側鼻翼，可對照教材「財帛宮」的位置。'};
  }
  return {kind:'ready',message:'已標出兩眉之間的印堂，可對照十二宮術語「命宮」。'};
}
function render(){
  const [over,title,sub]=messages[session.view]; $('overline').textContent=over;$('title').textContent=title;$('subtitle').textContent=sub;
  document.querySelectorAll('nav [data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===session.view);if(b.dataset.view===session.view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  $('studioArea').hidden=session.view==='report';$('reportArea').hidden=session.view!=='report';
  if(session.view==='report'){renderReport();return}
  const teacher=isTeacher(), photo=showPhoto(), group=groups[session.group];
  $('plateTitle').textContent=photo?'我的照片':(keys.every(k=>calibration.reviews[k])?'已核對的正面圖':'標準人像・待核對');
  $('plateCaption').textContent=photo?'本次照片・手動定位':'AI 生成示範人像';
  $('lessonHeader').textContent=teacher?'點位核對':'教材對照';
  $('lessonStatus').textContent=teacher?(keys.filter(k=>calibration.reviews[k]).length+'／3 組已核對'):'部位圖解';
  $('photoControls').hidden=teacher;$('teacherPlate').hidden=!teacher;$('demoBtn').hidden=!photo;
  document.querySelectorAll('[data-group]').forEach(b=>{const sel=b.dataset.group===session.group;b.classList.toggle('selected',sel);b.setAttribute('aria-pressed',String(sel))});
  const body=$('lessonBody');body.replaceChildren(node('h3',group.title),node('p',group.desc));
  const src=node('div',undefined,'source');src.append(node('b','教材出處'),document.createTextNode(group.source));body.append(src);
  $('toReport').parentElement.hidden=teacher;
  draw();renderControls();
}
const svgNS='http://www.w3.org/2000/svg';
function shape(tag,attrs){const n=document.createElementNS(svgNS,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));return n}
function draw(){
  const photo=showPhoto(), [w,h]=dims(),surface=$('surface'),img=$('portrait'),g=$('marks');
  surface.setAttribute('viewBox','0 0 '+w+' '+h);img.setAttribute('width',w);img.setAttribute('height',h);img.setAttribute('href',photo?session.photo.url:'portrait.webp');
  $('surfaceLabel').textContent=photo?'本次照片，使用部位點位按鈕後在圖上定位。':'標示印堂、眉眼與鼻部的正面教學示範人像。';
  surface.parentElement.classList.toggle('photo',photo);surface.classList.toggle('locating',!!session.chosen);g.replaceChildren();
  $('toggle').textContent=session.markers?'隱藏標記':'顯示標記';$('toggle').setAttribute('aria-pressed',String(session.markers));if(!session.markers)return;
  const ps=points(), scale=photo?Math.max(w/600,h/450):1;
  for(const key of keys){
    if(photo&&(key!==session.group||session.skips.has(key)))continue;
    const group=groups[key], active=key===session.group;const color=active?'#9b3b2a':'#446b57';
    const defs=(active?group.pts:group.pts.slice(0,1)).filter(([id])=>validPoint(ps[id]));
    if(!defs.length)continue;
    if(!photo){
      const label=group.label, id=defs[0][0], x=ps[id][0]*w,y=ps[id][1]*h;
      const left=label[0]<300, end=left?label[0]+49:label[0]-6;
      g.append(shape('path',{d:'M'+x+' '+y+' L'+(end+(left?21:-21))+' '+label[1]+' L'+end+' '+label[1],stroke:color,'stroke-width':active?1.6:1,'stroke-dasharray':active?'none':'3 3',fill:'none'}));
      const box=shape('g',{'aria-hidden':'true',style:'cursor:pointer;pointer-events:auto'});
      box.append(shape('rect',{x:label[0]-4,y:label[1]-13,width:52,height:26,rx:4,fill:active?'#874331':'#f5f3e6',stroke:active?'#874331':'#a5b09b'}));
      const t=shape('text',{x:label[0]+22,y:label[1]+5,'text-anchor':'middle',fill:active?'white':'#375746','font-size':14,'font-family':'sans-serif'});t.textContent=group.name;box.append(t);box.addEventListener('click',e=>{if(session.chosen)return;e.stopPropagation();chooseGroup(key)});g.append(box);
    }
    for(const [id,label] of defs){
      const x=ps[id][0]*w,y=ps[id][1]*h, focused=session.chosen===id;
      if(active)g.append(shape('circle',{cx:x,cy:y,r:(focused?11:7)*scale,fill:'none',stroke:color,'stroke-width':1.3*scale}));
      g.append(shape('circle',{cx:x,cy:y,r:(active?3.5:2.6)*scale,fill:color,stroke:'#fff9ed','stroke-width':1*scale}));
    }
  }
}
function renderControls(){
  const panel=$('workControls');panel.replaceChildren();const group=groups[session.group], key=session.group, teacher=isTeacher();
  if(!teacher&&!showPhoto()){panel.append(node('h4','觀察提示'),node('p',{'glabella':'可點圖上的部位名稱，看看同一張圖如何對應不同教材條目。','brow':'先比較同一側眉眼。眉尾被瀏海遮住時，這項比較應略過。','nose':'先找正中的鼻尖，再沿著它向左右指認鼻翼。'}[key]));return}
  const state=groupState(key);panel.append(node('h4',teacher?'校正示範人像上的點位':'標記照片上的位置'));
  panel.append(node('p',session.chosen?'請在圖上點選「'+group.pts.find(([id])=>id===session.chosen)[1]+'」的位置。':teacher?'選取要調整的點位，再點一下圖。':'選一個點位再點照片。可見部位由你確認。'));
  const pts=node('div',undefined,'points');
  for(const [id,label] of group.pts){const b=action((!teacher&&session.points[id]?'✓ ':'')+label,()=>{session.chosen=session.chosen===id?null:id;session.markers=true;render();if(session.chosen){$('surface').focus({preventScroll:true});if(innerWidth<=650)$('surface').scrollIntoView({block:'center',behavior:'smooth'})}});b.classList.toggle('chosen',session.chosen===id);b.setAttribute('aria-pressed',String(session.chosen===id));pts.append(b)}
  panel.append(pts);
  if(teacher){
    panel.append(node('span',calibration.reviews[key]?'這一組已核對':'這一組待核對','teacherstate'));
    const label=node('label','核對備註','checklab');label.htmlFor='teacherNote';
    const notes=node('textarea');notes.id='teacherNote';notes.maxLength=1200;notes.placeholder='例如需修正的用字或點位';notes.value=calibration.notes[key]||'';
    notes.oninput=()=>{calibration.notes[key]=notes.value;calibration.reviews[key]=false;persist();panel.querySelector('.teacherstate').textContent='這一組待核對';$('lessonStatus').textContent=keys.filter(k=>calibration.reviews[k]).length+'／3 組已核對';$('plateTitle').textContent='標準人像・待核對'};
    panel.append(label,notes);
    const ctrl=node('div',undefined,'points');
    ctrl.append(action('確認這一組',()=>{if(groupState(key).kind!=='ready'){status(groupState(key).message);return}calibration.reviews[key]=true;session.chosen=null;const ok=persist();render();if(ok)status('已在這台裝置保存「'+group.name+'」核對結果。')},'primary'),action('下載核對記錄',downloadReview));
    panel.append(ctrl);
  } else {
    const b=action(session.skips.has(key)?'重新標記這一區':'此區看不清楚',()=>{session.chosen=null;if(session.skips.has(key))session.skips.delete(key);else{session.skips.add(key);for(const [id] of group.pts)delete session.points[id]}render()},'smallbtn');
    panel.append(b,node('p',state.message));
  }
}
function place(x,y){
  const id=session.chosen;if(!id||x<0||x>1||y<0||y>1)return;
  if(isTeacher()){calibration.points[id]=[x,y];calibration.reviews[session.group]=false;persist()}
  else if(showPhoto()){session.points[id]=[x,y];session.skips.delete(session.group)}else return;
  const missing=groups[session.group].pts.find(([key])=>!points()[key]);session.chosen=missing?missing[0]:null;
  render();
  const next=session.chosen;status(next?'已標記。下一點是「'+groups[session.group].pts.find(([key])=>key===next)[1]+'」。':'本組點位已更新。');
}
$('surface').addEventListener('click',e=>{
  if(!session.chosen)return;
  const svg=$('surface'),pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const ctm=svg.getScreenCTM();if(!ctm)return;const hit=pt.matrixTransform(ctm.inverse()),[w,h]=dims();place(hit.x/w,hit.y/h);
});
let cursor=null;
$('surface').addEventListener('keydown',e=>{
  if(!session.chosen)return;
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Escape'].includes(e.key))return;e.preventDefault();
  if(e.key==='Escape'){session.chosen=null;cursor=null;render();return}
  const id=session.chosen, [w,h]=dims();
  if(!cursor||cursor.id!==id)cursor={id,pos:[...(points()[id]||[.5,.5])]};
  if(e.key==='Enter'){place(...cursor.pos);cursor=null;return}
  const d=e.shiftKey?.02:.003;
  const v=cursor.pos;const change={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]}[e.key];v[0]=Math.min(1,Math.max(0,v[0]+change[0]));v[1]=Math.min(1,Math.max(0,v[1]+change[1]));draw();$('marks').append(shape('circle',{cx:v[0]*w,cy:v[1]*h,r:Math.max(w/600,h/450)*9,fill:'none',stroke:'#125382','stroke-width':Math.max(w/600,h/450)*2}));
});
function renderReport(){
  const demo=!session.photo,source=demo?calibration.points:session.points,states=Object.fromEntries(keys.map(k=>[k,groupState(k,source,!demo&&session.skips.has(k))]));
  const ready=keys.filter(k=>states[k].kind==='ready'),pending=keys.filter(k=>states[k].kind!=='ready');
  $('reportOrigin').textContent=demo?'教學示範人像・示範報告':'我的照片・本次手動標記';
  let summary=ready.length?'本次已完成'+ready.map(k=>groups[k].name).join('、')+'的定位。':'本次尚無可判讀的完整部位。';
  if(ready.includes('brow'))summary+=states.brow.message.split(' 按這組')[0];
  if(pending.length)summary+=' '+pending.map(k=>groups[k].name).join('、')+'尚無完整且可用的點位。';
  if(demo)summary+=' 此處示範如何閱讀部位，選取自己的照片後即可建立本次紀錄。';
  $('reportSummary').textContent=summary;
  const rows=$('reportRows');rows.replaceChildren();
  for(const k of keys){const row=node('div',undefined,'reportrow');row.append(node('h3',groups[k].title),node('p',states[k].message),node('small',groups[k].source));rows.append(row)}
  rows.append(node('p','眉眼比較採照片上的水平跨度。相差 5% 以內顯示「接近」，這是練習用的顯示設定。此紀錄討論可見部位與傳統術語。','tip'));
}
function clearPhoto(){
  photoEpoch++;if(session.photo)URL.revokeObjectURL(session.photo.url);session.photo=null;session.points={};session.skips.clear();session.chosen=null;
}
async function usePhoto(blob){
  if(!blob)return false;
  const epoch=++photoEpoch;
  const url=URL.createObjectURL(blob);
  try{
    const img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight)throw Error();
    if(epoch!==photoEpoch){URL.revokeObjectURL(url);return false}
    clearPhoto(); session.photo={url,w:img.naturalWidth,h:img.naturalHeight};session.view='studio';session.group='glabella';session.chosen='center';session.markers=true;render();status('照片已載入。請先點選照片中兩眉之間的印堂。');return true;
  }catch{URL.revokeObjectURL(url);if(epoch===photoEpoch)status('無法讀取這張照片。請改用可預覽的 JPG、PNG 或 WebP 圖片。');return false}
}
function downloadReview(){
  const snapshot={標準圖:'面相觀察室正面人像 v2',日期:new Date().toISOString(),座標:'自圖片左上角起算的相對位置，範圍 0 至 1',部位:keys.map(k=>({名稱:groups[k].name,教材:groups[k].source,已核對:!!calibration.reviews[k],備註:calibration.notes[k]||'',點位:groups[k].pts.map(([id,label])=>({名稱:label,位置:calibration.points[id]}))}))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download='面相部位教師核對記錄.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);status('已產生三組部位的核對記錄。');
}
function stopStream(){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null}
function clearShot(){if(shot)URL.revokeObjectURL(shot.url);shot=null;$('snap').removeAttribute('src')}
function closeCamera(){cameraEpoch++;stopStream();clearShot();if($('cameraDialog').open)$('cameraDialog').close()}
async function startCamera(){
  const epoch=++cameraEpoch; stopStream();clearShot();
  const dlg=$('cameraDialog');if(!dlg.open)dlg.showModal();$('video').hidden=false;$('snap').hidden=true;$('shutter').hidden=false;$('shutter').disabled=true;$('retake').hidden=true;$('useShot').hidden=true;$('cameraText').textContent='平視鏡頭，讓兩眉與鼻翼清楚入鏡。';
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error();
    const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
    if(epoch!==cameraEpoch||!dlg.open){s.getTracks().forEach(t=>t.stop());return}
    stream=s;$('video').srcObject=s;await $('video').play();if(epoch===cameraEpoch)$('shutter').disabled=false;
  }catch{if(epoch!==cameraEpoch)return;stopStream();$('cameraText').textContent='目前無法使用鏡頭。請確認相機權限，或關閉視窗後從相簿選取照片。'}
}
$('shutter').onclick=()=>{
  const v=$('video'), epoch=cameraEpoch;if(!v.videoWidth||!v.videoHeight)return;const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);$('shutter').disabled=true;
  c.toBlob(b=>{if(!b||epoch!==cameraEpoch){if(epoch===cameraEpoch)$('shutter').disabled=false;return}shot={blob:b,url:URL.createObjectURL(b)};$('snap').src=shot.url;$('snap').hidden=false;v.hidden=true;$('shutter').hidden=true;$('retake').hidden=false;$('useShot').hidden=false;$('cameraText').textContent='確認這張照片，或重新拍攝。';stopStream()},'image/jpeg',.94);
};
$('useShot').onclick=async()=>{if(!shot)return;const b=shot.blob;closeCamera();await usePhoto(b)};
$('cancelCamera').onclick=closeCamera;$('cameraDialog').addEventListener('cancel',e=>{e.preventDefault();closeCamera()});$('retake').onclick=startCamera;$('cameraBtn').onclick=startCamera;
$('pick').onclick=()=>$('file').click();$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)usePhoto(f)};
$('demoBtn').onclick=()=>{clearPhoto();setView('studio')};
$('toggle').onclick=()=>{session.markers=!session.markers;if(!session.markers)session.chosen=null;render()};
$('print').onclick=()=>window.print();$('toReport').onclick=()=>setView('report');
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));document.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>chooseGroup(b.dataset.group));
document.querySelector('.brand').onclick=e=>{e.preventDefault();setView('studio')};window.addEventListener('hashchange',()=>setView(location.hash.slice(1)||'studio'));
window.addEventListener('pagehide',()=>{closeCamera();clearPhoto();render()});document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)closeCamera()});
setView(messages[location.hash.slice(1)]?location.hash.slice(1):'studio');

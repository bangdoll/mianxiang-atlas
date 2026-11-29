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
const stages = {
  reading:['讀取照片','正在解碼影像。'],
  loading:['載入臉部定位模型','第一次使用需下載模型。照片會留在這台裝置。'],
  locating:['辨識照片中的臉與部位','正在找出眉頭、眉尾、眼角、鼻準與鼻翼。'],
  matching:['比對三組教材條目','正在計算照片比例，整理觀察結果與對應頁碼。']
};
let analysis = {phase:'idle'};
function inProgress(){return Object.hasOwn(stages,analysis.phase)}
function paintAnalysis(){
  const phase=analysis.phase, failed=phase==='failed';
  const show=session.view!=='teacher' && (inProgress()||failed);
  $('analysisBox').hidden=!show;
  $('analysisBox').classList.toggle('failed',failed);
  $('activityIcon').classList.toggle('spin',inProgress());
  $('analysisTitle').textContent=failed?'這次未能產生自動報告':stages[phase]?.[0]||'';
  $('analysisDetail').textContent=failed?analysis.issue:stages[phase]?.[1]||'';
  $('retryAnalysis').hidden=!failed||!session.photo||!analysis.retry;
  $('studioArea').setAttribute('aria-busy',String(inProgress()));
}
function changePhase(phase,details={}){Object.assign(analysis,details,{phase});paintAnalysis()}
let editingReport=false;
let photoEpoch=0, cameraEpoch=0, stream=null, shot=null;
const messages={studio:['面相教材實作','部位觀察工作台','帶著一個生活問題，選張正面照或直接拍照，看看教材怎麼說、這週可以做什麼。'],teacher:['教學備課','教師核對工作台','逐一核對示範人像上的點位與出處，將修正與核對結果保存在這台裝置。'],report:['面相觀察室','照片觀察報告','先看這週的行動，再對照照片與教材。']};
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined) el.textContent=text;if(cls)el.className=cls;return el}
function action(label,fn,cls){const btn=node('button',label,cls);btn.type='button';btn.onclick=fn;return btn}
function status(t=''){$('notice').textContent=t}
function isTeacher(){return session.view==='teacher'}
function showPhoto(){return !!session.photo&&!isTeacher()}
function points(){return showPhoto()?session.points:calibration.points}
function dims(){return showPhoto()?[session.photo.w,session.photo.h]:[600,450]}
function setView(view){
  if(!messages[view])return;
  if(view==='report' && (inProgress()||analysis.phase==='failed'&&!Object.keys(session.points).length)){
    session.view='studio';render();$('analysisBox').scrollIntoView({block:'center'});return;
  }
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
    const meaning=Math.abs(diff)<=.050000001?'眉、眼的水平跨度接近。':diff>0?'眉的水平跨度較長，可對照教材的「長眉」。':'眉的水平跨度較短，可對照教材的「短眉」。';
    return {kind:'ready',ratio:bw/ew,message:meaning+' 按這組點位，眉長約為眼長的 '+(bw/ew).toFixed(2)+' 倍。'};
  }
  if(key==='nose'){
    if(!(source.wingL[0]<source.tip[0]&&source.tip[0]<source.wingR[0]))return {kind:'check',message:'鼻準應位於畫面左、右鼻翼之間，請再確認三個點位。'};
    return {kind:'ready',message:'已標出鼻準與兩側鼻翼，可對照教材「財帛宮」的位置。'};
  }
  return {kind:'ready',message:'已標出兩眉之間的印堂，可對照十二宮術語「命宮」。'};
}
function render(){
  document.body.dataset.view=session.view;paintAnalysis();
  const [over,title,sub]=messages[session.view]; $('overline').textContent=over;$('title').textContent=title;$('subtitle').textContent=sub;
  document.querySelectorAll('nav [data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===session.view);if(b.dataset.view===session.view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  $('studioArea').hidden=session.view==='report';$('reportArea').hidden=session.view!=='report';
  if(session.view==='report'){renderReport();return}
  const teacher=isTeacher(), photo=showPhoto(), group=groups[session.group];
  $('plateTitle').textContent=photo?'我的照片':(keys.every(k=>calibration.reviews[k])?'已核對的正面圖':'標準人像・待核對');
  $('plateCaption').textContent=photo?(analysis.automatic?(analysis.changed?'自動定位・已校正':'本次照片・自動定位'):'本次照片'):'AI 生成示範人像';
  $('lessonHeader').textContent=teacher?'點位核對':'教材對照';
  $('lessonStatus').textContent=teacher?(keys.filter(k=>calibration.reviews[k]).length+'／3 組已核對'):'部位圖解';
  $('questionPanel').hidden=teacher;
  $('updateQuestion').hidden=teacher||inProgress()||(!photo&&!editingReport)||analysis.phase==='failed';
  $('photoControls').hidden=teacher;$('teacherPlate').hidden=!teacher;$('demoBtn').hidden=!photo;
  document.querySelectorAll('[data-group]').forEach(b=>{const sel=b.dataset.group===session.group;b.classList.toggle('selected',sel);b.setAttribute('aria-pressed',String(sel))});
  const body=$('lessonBody');body.replaceChildren(node('h3',group.title),node('p',group.desc));
  const src=node('div',undefined,'source');src.append(node('b','教材出處'),document.createTextNode(group.source));body.append(src);
  $('toReport').parentElement.hidden=teacher;
  $('toReport').disabled=inProgress() || (analysis.phase==='failed'&&!Object.keys(session.points).length);
  $('tryDemo').hidden=teacher || photo || inProgress();
  $('toReport').lastChild.textContent=photo?'查看本次觀察報告':'查看示範報告';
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
  if(!teacher&&inProgress()){panel.append(node('p','分析完成後會自動開啟本次照片的報告。'));return}
  if(!teacher&&!showPhoto()){panel.append(node('h4','觀察提示'),node('p',{'glabella':'可點圖上的部位名稱，看看同一張圖如何對應不同教材條目。','brow':'先比較同一側眉眼。眉尾被瀏海遮住時，這項比較應略過。','nose':'先找正中的鼻尖，再沿著它向左右指認鼻翼。'}[key]));return}
  const state=groupState(key);panel.append(node('h4',teacher?'校正示範人像上的點位':analysis.automatic?'校正自動定位':'手動標記照片上的位置'));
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
    const b=action(session.skips.has(key)?'重新標記這一區':'此區看不清楚',()=>{session.chosen=null;if(session.skips.has(key))session.skips.delete(key);else{analysis.changed=true;session.skips.add(key);for(const [id] of group.pts)delete session.points[id]}render()},'smallbtn');
    panel.append(b,node('p',state.message));
  }
}
function place(x,y){
  const id=session.chosen;if(!id||x<0||x>1||y<0||y>1)return;
  if(isTeacher()){calibration.points[id]=[x,y];calibration.reviews[session.group]=false;persist()}
  else if(showPhoto()){analysis.changed=true;if(analysis.phase==='failed')changePhase('manual');session.points[id]=[x,y];session.skips.delete(session.group)}else return;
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
const reportGuide = {
  glabella: {
    label:'眉間', title:'兩個眉頭隔多遠？', anchor:'center',
    look:'找到兩條眉毛靠近鼻子的那一端。把中間的空隙和照片左邊那隻眼睛的寬度比一比。',
    book:'兩眉之間叫「印堂」。傳統相書也叫它「命宮」，借這個位置談一個人生活中的順逆。'
  },
  brow: {
    label:'眉眼', title:'眉毛和眼睛，哪一個比較長？', anchor:'browOut',
    look:'看照片左邊。先從眉頭看到眉尾，再從內眼角看到外眼角，比較這兩段距離。',
    book:'傳統相書把眉毛所在的位置叫「兄弟宮」，借它談手足與朋友的關係。'
  },
  nose: {
    label:'鼻翼', title:'鼻子兩側有多寬？', anchor:'wingR',
    look:'鼻孔外側鼓起的地方就是鼻翼。比較左右鼻翼之間的寬度，和兩個靠近鼻梁的眼角之間的距離。',
    book:'教材把鼻尖叫「鼻準」，把鼻尖和兩側鼻翼合稱「財帛宮」。古人把鼻翼比作存錢的倉庫，所以相書會在這裡談錢財。'
  }
};

function compareWidth(ratio, subject, reference) {
  const difference = ratio - 1;
  if (Math.abs(difference) <= .100000001) return subject+'和'+reference+'差不多寬。';
  const degree = Math.abs(difference) <= .250000001 ? '稍' : '';
  return subject+'比'+reference+degree+(difference > 0 ? '寬' : '窄')+'。';
}

function describePhoto(source, states, measurements) {
  const result = {};
  for (const key of keys) {
    const state = states[key];
    if (state.kind !== 'ready') {
      const reason = {skip:'這一區看不清楚，這次先略過。',pending:'這一區還沒標完整，暫時無法比較。',check:'照片上的記號可能放錯了位置，暫時無法比較。'};
      result[key] = {issue:reason[state.kind]};
    } else {
      result[key] = {};
    }
  }
  if (states.brow.kind !== 'ready') return result;

  const ratio = states.brow.ratio;
  const close = Math.abs(ratio - 1) <= .050000001;
  const brow = result.brow;
  brow.verdict = close ? '照片左邊的眉毛和下面那隻眼睛差不多長。' :
    '照片左邊的眉毛比下面那隻眼睛'+(ratio > 1 ? '長。' : '短。');
  brow.term = close ? '這張照片的兩段長度很接近。教材把比眼睛長的眉毛叫「長眉」，比眼睛短的叫「短眉」。' :
    '教材把這種眉毛比同側眼睛'+(ratio > 1 ? '長的情況叫「長眉」。' : '短的情況叫「短眉」。');
  brow.number = '照片左側的眉長約為同側眼睛寬度的 '+ratio.toFixed(2)+' 倍。';
  if (!measurements) return result;

  const eyeWidth = source.eyeIn[0] - source.eyeOut[0];
  const browGap = measurements.oppositeBrow[0] - source.browIn[0];
  if (states.glabella.kind === 'ready' && browGap > 0) {
    const width = browGap / eyeWidth;
    result.glabella.verdict = compareWidth(width,'兩眉之間的空隙','一隻眼睛');
    result.glabella.number = '兩眉頭之間的距離約為照片左側眼睛寬度的 '+width.toFixed(2)+' 倍。';
  }
  const eyeGap = measurements.oppositeEye[0] - source.eyeIn[0];
  if (states.nose.kind === 'ready' && eyeGap > 0) {
    const width = (source.wingR[0] - source.wingL[0]) / eyeGap;
    result.nose.verdict = compareWidth(width,'鼻子兩側最寬的地方','兩眼之間的空隙');
    result.nose.number = '兩側鼻翼之間的寬度約為兩眼內眼角間距的 '+width.toFixed(2)+' 倍。';
  }
  return result;
}

function reportPicture(source, states) {
  const figure = $('reportFigure');
  figure.replaceChildren();
  const photo = session.photo || {w:600,h:450,url:'portrait.webp'};
  const {w,h,url} = photo;
  const drawing = shape('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':'照片上可確認的部位，包括眉間、眉眼和鼻翼。'});
  drawing.append(shape('image',{href:url,width:w,height:h}));
  const unit = Math.min(w/350,h/270);
  const labels = {glabella:[.72,.22],brow:[.24,.33],nose:[.77,.63]};
  for (const key of keys) {
    if (states[key].kind !== 'ready') continue;
    const guide = reportGuide[key];
    const [px,py] = source[guide.anchor];
    const x = labels[key][0]*w, y = labels[key][1]*h;
    drawing.append(shape('line',{x1:px*w,y1:py*h,x2:x,y2:y,stroke:'#743c2d','stroke-width':1.4*unit}));
    for (const [id] of groups[key].pts) {
      drawing.append(shape('circle',{cx:source[id][0]*w,cy:source[id][1]*h,r:2.8*unit,fill:'#843f2e',stroke:'white','stroke-width':unit}));
    }
    drawing.append(shape('rect',{x:x-21*unit,y:y-10*unit,width:42*unit,height:20*unit,rx:4*unit,fill:'#fffaf0',stroke:'#875440','stroke-width':unit}));
    const text = shape('text',{x,y:y+4.5*unit,'text-anchor':'middle','font-size':13*unit,fill:'#613426','font-family':'sans-serif'});
    text.textContent = guide.label;
    drawing.append(text);
  }
  figure.append(drawing);
}

// Weekly exercises are selected from the visitor's words, independently of facial measurements.
const weeklyExercises = [
  {
    match:/面試|應徵|求職|找工作/,
    group:'glabella', title:'替下一次面試準備一個說得清楚的例子',
    step:'從職缺說明選一項工作，找出自己做過的相似經驗。用一分鐘說完「當時遇到什麼、我做了什麼、結果如何」，錄一遍給自己聽。',
    follow:'回頭聽錄音時，能不能聽出哪一件事是你親手完成的？'
  },
  {
    match:/加薪|調薪|升遷|升職/,
    group:'glabella', title:'把想爭取的事，整理成一次具體的對話',
    step:'寫下一項你最近承擔的責任，附上一個看得見的成果。約主管談十分鐘，問：「如果要走到下一步，你還希望看到我做到什麼？」',
    follow:'談完後，你能不能說出對方看重的一項條件，以及下次確認的時間？'
  },
  {
    match:/轉職|換工作|換跑道|職涯|職業方向|離職/,
    group:'glabella', title:'先問一位正在做那份工作的人',
    step:'找一位在你感興趣的領域工作的人，約十五分鐘。問他：「你上週花最多時間做的是什麼？進來前，有哪件事是你沒想到的？」',
    follow:'對照你原本的想像，寫下一項更吸引你的地方，和一項還想確認的代價。'
  },
  {
    match:/冷戰|誤會|吵架|爭執|衝突|講開|和好|道歉/,
    group:'brow', title:'先確認兩個人記得的是不是同一件事',
    step:'挑最近一次讓你介意的對話，找一個方便的時間問：「那天我把你的意思聽成……，你當時想表達的是什麼？」先聽完，再說自己的想法。',
    follow:'談完後，記下一件你原先猜錯的事，或一件你們都同意的事。'
  },
  {
    match:/預算|花錢|花費|支出|消費|購物|存錢|儲蓄|月光|收支|理財|錢|財運|財務/,
    group:'nose', title:'找出一筆你下週想留、想減或想停的花費',
    step:'打開最近七天的付款紀錄，挑一筆付得值得的，再挑一筆現在會猶豫的。只替第二筆決定一個下次會用的小規則，例如結帳前先等一天。',
    follow:'下次遇到類似花費時，你有沒有用上這條規則？它有幫你把錢留給更在意的事嗎？'
  },
  {
    match:/界線|拒絕|不好意思|不敢說不|怕得罪/,
    group:'brow', title:'替下一次請託準備一句說得出口的回覆',
    step:'想一件最近答應得太快的事，寫下你能做到的範圍。下次接到類似請託，可試說：「這一段我可以幫忙，另一段需要你另外安排。」',
    follow:'對方是否知道你答應了哪一段？你能不能在說好的時間內做到？'
  },
  {
    match:/拖延|習慣|堅持|運動|讀書|早起|動力/,
    group:'glabella', title:'把想養成的習慣縮成明天做得了的第一步',
    step:'選一件每天本來就會做的事當提醒，在它後面接一個兩分鐘就能開始的動作。例如早餐後把書打開，先讀一段。',
    follow:'這週記下哪一天最容易開始。那一天的時間、地點或提醒，有什麼值得沿用？'
  },
  {
    match:/伴侶|夫妻|家人|爸媽|父母|親子|家裡|孩子|朋友|友情|感情|關係|另一半|人際|相處|聯絡/,
    group:'brow', title:'給一段你在意的關係，留十分鐘好好聽',
    step:'找那位你想到的人，挑雙方方便的時間，問：「最近有哪件事，你希望我多了解一點？」聽完先用自己的話確認一次，再問對方想不想聽建議。',
    follow:'過幾天再關心一次。你記住了哪個原先不知道、對方卻很在意的細節？'
  },
  {
    match:/期限|交期|延誤|延期|進度|趕工|來不及/,
    group:'brow', title:'把最容易延誤的交接提早確認',
    step:'挑一件等別人回覆才能往下做的工作，發一則簡短訊息，寫清楚需要哪個資料、希望哪一天拿到，並請對方回覆可行的時間。',
    follow:'到了約定那天，你拿到的是可以直接使用的資料嗎？下次要提早說明哪個細節？'
  },
  {
    match:/合作|分工|工作|同事|客戶|夥伴|主管|開會|團隊|專案|溝通|事業/,
    group:'brow', title:'用一次對話，把彼此的分工講清楚',
    step:'下次討論工作時，問對方：「哪一段你想負責？哪一段需要我提早配合？」會後用三行確認你負責什麼、對方負責什麼、哪天再對一次進度。',
    follow:'下次碰面時，有哪件事因為先講清楚，少了一次來回確認？'
  },
  {
    match:/方向|選擇|決定|優先|目標|計畫|時間|忙不過來|迷惘|迷茫|取捨/,
    group:'glabella', title:'替最拿不定主意的選項做一次小測試',
    step:'寫下目前考慮的兩個選項，圈出最會影響決定、但你還不知道的一件事。這週找一個可以問的人，或做一次半小時內能完成的小測試。',
    follow:'測完以後，哪一個原本只是猜測的地方有了答案？這會改變你的選擇嗎？'
  }
];
const openExercise = {
  title:'替你寫下的問題找一個可以確認的線索',
  step:'挑出這件事裡你最想知道的一點，把它寫成一句具體的問句。這週找一位了解情況的人問一次，或記下一次實際發生的情形。',
  follow:'回來看看，你現在知道了哪一件原本只能猜的事？'
};
const photoExercise = {
  title:'對著照片，認出一個以後看得懂的面相詞',
  step:'從下方挑一個看得清楚的部位，用手指出它的位置，再用自己的話解釋它在相書裡叫什麼。',
  follow:'下次看到「印堂」或「鼻翼」時，你能直接在照片上指出來嗎？'
};

function renderWeeklyAction(findings) {
  const question = $('lifeQuestion').value.trim();
  const exercise = question ? weeklyExercises.find(item=>item.match.test(question)) || openExercise : photoExercise;
  $('askedQuestion').hidden = !question;
  $('askedQuestion').textContent = question ? '你想弄清楚的事　'+question : '';
  $('weekTitle').textContent = exercise.title;
  $('weekStep').textContent = exercise.step;
  $('weekReview').textContent = exercise.follow;
  const finding = findings[exercise.group];
  const bridges = {
    brow:'教材用眉毛所在的「兄弟宮」談人與人之間的往來。',
    nose:'教材把鼻尖和鼻翼稱為「財帛宮」，用這個部位談錢財。',
    glabella:'教材把兩眉之間的印堂稱為「命宮」，借它談生活中的順逆。'
  };
  const bridge = finding && !finding.issue ? (finding.verdict || '')+bridges[exercise.group] : '';
  $('weekBridge').textContent = question ? (bridge ? bridge+' ' : '') + (exercise===openExercise?'這個問題可從下列通用練習開始。':'下面的練習是依你寫的問題挑選的。') : '這次先練習看照片。你也可以補一個生活問題，換成本週的行動建議。';
  if (!question && keys.every(key=>findings[key].issue)) {
    $('weekTitle').textContent='先拍到能看清楚眉眼和鼻翼的照片';
    $('weekStep').textContent='找有柔和正面光的位置，讓雙眼平視鏡頭，把眉毛和鼻子完整拍進去，再選一次照片。';
    $('weekReview').textContent='打開新報告，看看哪些部位已經能和照片對照。';
  }
  $('editQuestion').textContent = question ? '換個問題' : '加入我的問題';
}

function renderReport(){
  const demo = !session.photo, source = demo ? calibration.points : session.points;
  const states = Object.fromEntries(keys.map(k=>[k,groupState(k,source,!demo&&session.skips.has(k))]));
  const findings = describePhoto(source,states,demo ? null : analysis.measurements);
  renderWeeklyAction(findings);
  const photoLabel = analysis.example ? '示範照片' : '我的照片';
  $('reportOrigin').textContent = demo ? '教學範例・示範人像' : photoLabel+'・'+(analysis.automatic ? (analysis.changed?'已手動校正':'自動分析') : '手動標記');
  const summaries = ['brow','glabella','nose'].map(k=>findings[k].verdict).filter(Boolean);
  const locations = keys.filter(k=>!findings[k].verdict&&!findings[k].issue).map(k=>reportGuide[k].label);
  if (locations.length) summaries.push('圖中標出了'+locations.join('和')+'的位置，這次只看位置。');
  const unclear = keys.filter(k=>findings[k].issue).map(k=>reportGuide[k].label);
  if (unclear.length && summaries.length) summaries.push(unclear.join('、')+'這次無法比較。');
  $('reportSummary').textContent = summaries.join('') || '這張照片還看不清楚眉間、眉眼和鼻翼。請換一張五官清楚、正對鏡頭的照片，或回到工作台補上記號。';
  reportPicture(source,states);

  const rows = $('reportRows');
  const notes = $('measurementNotes');
  rows.replaceChildren();
  notes.replaceChildren();
  for (const key of keys) {
    const guide = reportGuide[key], finding = findings[key];
    const row = node('section',undefined,'reportrow');
    row.append(node('h3',guide.title),node('p',finding.issue||guide.look));
    if (!finding.issue) {
      const book = node('p',undefined,'bookreading');
      book.append(node('strong','書裡怎麼說'),document.createTextNode((finding.term||'')+guide.book));
      row.append(book);
    }
    rows.append(row);
    const sourceText = groups[key].source+(key==='brow'?'・《面相（一）》第 29 頁':'');
    const item = node('li');
    item.append(node('strong',guide.label+'　'),document.createTextNode(finding.number||finding.issue||'本次僅標示位置。'), node('small',sourceText));
    notes.append(item);
  }
  $('detailToggle').setAttribute('aria-expanded','false');
  $('reportNotes').classList.remove('expanded');
}
$('detailToggle').onclick = () => {
  const expanded = $('reportNotes').classList.toggle('expanded');
  $('detailToggle').setAttribute('aria-expanded',String(expanded));
};
function clearPhoto(){
  editingReport=false;photoEpoch++;if(session.photo)URL.revokeObjectURL(session.photo.url);
  session.photo=null;session.points={};session.skips.clear();session.chosen=null;analysis={phase:'idle'};
  $('reportFigure').replaceChildren();$('reportRows').replaceChildren();$('measurementNotes').replaceChildren();$('reportSummary').textContent='';
}
async function usePhoto(blob,example=false){
  if(!blob)return false;
  clearPhoto();
  const epoch=photoEpoch, url=URL.createObjectURL(blob);
  let active=true,owned=false,timer;
  const current=()=>active&&photoEpoch===epoch;
  session.view='studio';session.group='glabella';session.markers=true;analysis.example=example;
  history.replaceState(null,'','#studio');
  changePhase('reading');render();$('analysisBox').scrollIntoView({block:'nearest'});
  try {
    const img=new Image();img.src=url;await img.decode();
    if(!current())return false;
    if(!img.naturalWidth||!img.naturalHeight)throw new Error('decode');
    session.photo={url,w:img.naturalWidth,h:img.naturalHeight,blob};owned=true;render();
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),90000)});
    const result=await Promise.race([window.faceAnalysis.analyze(img,p=>{if(current())changePhase(p)},current),timeout]);
    if(!current()||!result)return false;
    if(result.issue){changePhase('failed',{issue:result.issue,retry:false});render();return false}
    changePhase('matching');
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
    if(!current())return false;
    session.points=result.points;analysis.measurements={oppositeEye:result.oppositeEye,oppositeBrow:result.oppositeBrow};
    changePhase('done',{automatic:true});
    if(session.view==='studio'){setView('report');$('title').scrollIntoView({block:'start'})}else render();
    return true;
  }catch(err){
    if(current()){
      const issue=!owned?'無法讀取圖片。請改選 JPG、PNG 或 WebP 照片。':err.message==='timeout'?'模型載入逾時。請確認網路後重試，或在工作台手動標記。':'裝置未能載入或執行臉部模型。請重新分析，或在工作台手動標記。';
      changePhase('failed',{issue,retry:owned});render();
    }
    return false;
  }finally{
    active=false;clearTimeout(timer);if(!owned)URL.revokeObjectURL(url);
  }
}
document.querySelectorAll('[data-question]').forEach(button=>{
  button.onclick=()=>{
    $('lifeQuestion').value=button.dataset.question;
    $('lifeQuestion').focus({preventScroll:true});
  };
});
$('editQuestion').onclick=()=>{
  editingReport=true;
  setView('studio');
  $('lifeQuestion').focus();
  $('questionPanel').scrollIntoView({block:'center'});
};
$('updateQuestion').onclick=()=>{
  setView('report');
  $('title').scrollIntoView({block:'start'});
};
$('retryAnalysis').onclick=()=>{if(session.photo)usePhoto(session.photo.blob,analysis.example)};
$('tryDemo').onclick=async()=>{
  const epoch=photoEpoch;
  $('tryDemo').disabled=true;
  try{
    const res=await fetch('portrait.webp');if(!res.ok)throw Error();
    const blob=await res.blob();if(epoch===photoEpoch)await usePhoto(blob,true);
  }catch{if(epoch===photoEpoch)status('無法讀取示範照片。請改選自己的照片。')}
  finally{$('tryDemo').disabled=false}
};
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
$('demoBtn').onclick=()=>{$('lifeQuestion').value='';clearPhoto();setView('studio')};
$('toggle').onclick=()=>{session.markers=!session.markers;if(!session.markers)session.chosen=null;render()};
$('print').onclick=()=>window.print();$('toReport').onclick=()=>setView('report');
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));document.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>chooseGroup(b.dataset.group));
document.querySelector('.brand').onclick=e=>{e.preventDefault();setView('studio')};window.addEventListener('hashchange',()=>setView(location.hash.slice(1)||'studio'));
window.addEventListener('pagehide',()=>{$('lifeQuestion').value='';closeCamera();clearPhoto();render()});document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)closeCamera()});
setView(messages[location.hash.slice(1)]?location.hash.slice(1):'studio');

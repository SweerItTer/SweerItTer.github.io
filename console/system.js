'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const pad=$('pad'), text=$('text'), guide=$('guide');
  const standalone=!!window.localArt;
  const web=!standalone && ['http:','https:'].includes(location.protocol);
  const template=standalone?document.documentElement.cloneNode(true):null;
  const builtin=$('initial-menu').textContent;
  // The blog serves the player. The profile repository owns the editable menu.
  const onPages=location.hostname==='sweeritter.github.io';
  const menuPath=onPages
    ? 'https://raw.githubusercontent.com/SweerItTer/SweerItTer/refs/heads/profile/lcd-menu/docs/menu.json?v=6'
    : 'menu.json';
  const key='sweeritter.lcd.1';
  const languageKey='sweeritter.lcd.language';
  function initialLanguage(){
    const explicit=new URLSearchParams(location.search).get('lang');
    if(explicit==='zh'||explicit==='en')return explicit;
    try {
      const stored=localStorage.getItem(languageKey);
      if(stored==='zh'||stored==='en')return stored;
    }catch{}
    return /^zh(?:-|$)/i.test(navigator.language||'zh')?'zh':'en';
  }
  let language=initialLanguage();
  const t=(zh,en)=>language==='zh'?zh:en;
  function labels(){
    document.documentElement.lang=t('zh-CN','en');
    document.querySelector('main').setAttribute('aria-label',t('点阵掌机','LCD console'));
    pad.setAttribute('aria-label',t('圆盘，四向移动，中心确认。长按打开设置。也可用方向键、回车和 Esc。','Use the dial or arrow keys to move. Press the center or Enter to select. Hold for settings. Esc goes back.'));
  }
  let saved={favs:[],endings:[]}, persistent=true;
  try {
    const data=JSON.parse(localStorage.getItem(key)||'{}');
    for(const k in saved) if(Array.isArray(data[k])) saved[k]=data[k].filter(v=>typeof v==='string');
    saved.favs=saved.favs.map(id=>id.startsWith('/')?id:'/'+id);
    saved.endings=saved.endings.map(id=>id.startsWith('/')?id:'/lamp/'+id);
  }catch{persistent=false}
  function persist(){
    try {localStorage.setItem(key,JSON.stringify(saved))} catch{persistent=false}
  }
  let model,current,offset=0,overlay=null,options=[],shown=null,links=[],timer,loading=0;
  let reading=false,page=0,started=false;
  const notice=$('notice'), reader=$('reader');
  const homePage=()=>current===model.root;
  const isGrid=()=>homePage() && options.some(o=>o.nav==='language');
  const leaf=()=>current.parent && current.md && !current.items.length;
  function message(str,bad=false) {
    clearTimeout(timer);
    guide.textContent=str;
    notice.hidden=false;
    notice.textContent=str;
    timer=setTimeout(instructions,bad?6000:2100);
  }
  function instructions(){
    clearTimeout(timer);
    notice.hidden=true;
    const target=options[offset]?.target;
    let hint=t('上下选择，中心确认，左侧返回。','Up and down to move. Center to select. Left to go back.');
    if(!overlay){
      if(reading)hint=t('上下翻页，左侧或中心返回。','Up and down to turn pages. Left or center to go back.');
      else if(target?.url)hint=t('中心打开 ','Press center to open ')+new URL(target.url).host;
      else if(isGrid())hint=t('四向移动，中心确认。长按中心打开设置。','Move in four directions. Center to select. Hold for settings.');
      if(!reading&&!isGrid()&&shown?.md)hint+=t(' 右侧阅读。',' Right to read.');
    }
    guide.textContent=hint;
  }
  function show(node,selected=0) {
    overlay=null;current=node;offset=selected;
    reading=Boolean(leaf());
    page=0;
    options=Pocket.choices(node);
    if(node.track&&!saved.endings.includes(node.id)) {saved.endings.push(node.id);persist()}
    draw();
  }
  function home(){show(model.root)}
  function back() {
    if (overlay) {overlay=overlay.previous;draw();return}
    if (reading && !leaf()) {reading=false;draw();return}
    if (current.parent) show(current.parent,current.position);
    else home();
  }
  function openURL(url) {
    const target=Pocket.remote(url);
    if(target) window.open(target,'_blank','noopener,noreferrer');
  }
  function follow(node) {if (node.url) openURL(node.url);else show(node)}
  function active() {
    return (overlay?overlay.choices:options)[overlay?overlay.cursor:offset];
  }
  function activate() {
    const o=active();
    if(o.run)o.run();
    else if(o.target)follow(o.target);
    else if(o.nav==='language')switchLanguage();
    else if(o.nav==='read')showText();
    else if(o.nav==='home')home();
    else back();
  }
  function switchLanguage(){
    const next=t('en','zh'),nextModel=Pocket.parse(JSON.stringify(model.data),next);
    const nextNode=nextModel.index.get(current.id)||nextModel.root;
    const before=options[offset];
    language=next;
    model=nextModel;current=nextNode;overlay=null;shown=null;
    options=Pocket.choices(current);
    const match=options.findIndex(o=>before.target?o.target?.id===before.target.id:o.nav===before.nav);
    offset=Math.max(0,match);
    if(reading&&!(current.md||options[offset].target?.md))reading=false;
    try{localStorage.setItem(languageKey,language)}catch{}
    if(new URLSearchParams(location.search).has('lang')){
      const url=new URL(location.href);
      url.searchParams.delete('lang');
      try{history.replaceState(null,'',url)}catch{}
    }
    labels();draw();
  }
  // UI glyphs use the cached bitmaps. Custom menu text uses the same local pixel font.
  function paint(id,rows){
    const path=$(id),group=$(id+'Extra');
    group.replaceChildren();
    path.setAttribute('d',Pocket.path(rows,asciiFont,(ch,x,y)=>{
      const glyph=document.createElementNS('http://www.w3.org/2000/svg','text');
      glyph.setAttribute('x',x);glyph.setAttribute('y',y);
      glyph.textContent=ch;
      group.append(glyph);
    }));
  }
  function showText(){
    overlay=null;reading=true;page=0;draw();
  }
  function paginate(){
    if(!reading || overlay || !text.clientWidth)return;
    // Keep neighboring columns outside the display, even at fractional zoom.
    const gap=parseFloat(getComputedStyle(text).columnGap)||0;
    const stride=text.getBoundingClientRect().width+gap;
    const count=Math.max(1,Math.round((text.scrollWidth+gap)/stride));
    page=Math.min(Math.max(0,page),count-1);
    text.scrollLeft=page*stride;
    const info=count>1?'^ v  '+(page+1)+'/'+count:'';
    paint('pager',[Pocket.heading(t('< 返回','< back'),info)]);
    const label=options[offset]?.nav==='read'?current.readLabel:shown.label;
    $('announce').textContent=label+t('，第 '+(page+1)+' 页，共 '+count+' 页',', page '+(page+1)+' of '+count);
  }
  window.addEventListener('resize',paginate);
  text.addEventListener('load',paginate,true);
  document.fonts?.ready.then(paginate);
  document.fonts?.addEventListener('loadingdone',paginate);
  function draw() {
    const selected=options[offset]?.target;
    const content=selected?.url && selected.md ? selected : current;
    if(content!==shown) {
      links=showMarkdown(text,content.md);
      shown=content;
      page=0;
    }
    reader.hidden=!reading||!!overlay;
    $('menu').toggleAttribute('hidden',!reader.hidden);
    if(!reader.hidden){paginate();instructions();return}
    let rows;
    if(overlay)rows=Pocket.list(overlay.title,overlay.choices.map(c=>c.label),overlay.cursor);
    else if(isGrid())rows=Pocket.deck(current,offset,options);
    else {
      const tracked=current.items.filter(n=>n.track);
      const progress=tracked.length ? tracked.filter(n=>saved.endings.includes(n.id)).length+'/'+tracked.length : '';
      const title=current.label+(selected?.url && selected.md?t(' 笔记 >',' Notes >'):'');
      rows=Pocket.list(title,options.map(o=>o.label),offset,current.lcd,progress);
    }
    paint('pixels',rows);
    const selection=active();
    $('announce').textContent=[overlay?.title||current.label,selection.label,selection.target?.caption].filter(Boolean).join(t('，',', '));
    instructions();
  }
  function popup(title,choices) {
    overlay={title,choices,cursor:0,previous:overlay};draw();
  }
  const action=(label,run)=>({label,run});
  function themeMenu(){
    const root=document.documentElement;
    const mode=root.getAttribute('data-theme')||'auto';
    const choices=['Auto','Light','Dark'].map(label=>{
      const value=label.toLowerCase();
      return action(t({auto:'跟随系统',light:'亮色',dark:'暗色'}[value],label)+(mode===value?' *':''),()=>{
        root.setAttribute('data-theme',value);
        try {localStorage.setItem('sweeritter.lcd.theme',value)} catch {}
        overlay=null;draw();
      });
    });
    popup(t('主题','Theme'),[...choices,action(t('返回','back'),back)]);
  }
  function favorite(target) {
    const id=target.id, added=!saved.favs.includes(id);
    if(added)saved.favs.push(id);else saved.favs=saved.favs.filter(k=>k!==id);
    persist();overlay=null;draw();
    message((added?t('已收藏','Saved'):t('已取消收藏','Removed'))+(persistent?t('。','.') : t('，仅本次有效。',' for this session.')));
  }
  function favorites() {
    const items=saved.favs.map(id=>model.index.get(id)).filter(Boolean);
    popup(items.length?t('收藏夹','Saved'):t('暂无收藏','No saved items'),[...items.map(n=>action(n.label,()=>{overlay=null;draw();follow(n)})),action(t('返回','back'),back),action(t('首页','home'),home)]);
  }
  async function copyLink(url) {
    overlay=null;draw();
    try {await navigator.clipboard.writeText(url);message(t('链接已复制。','Link copied.'))}
    catch{const p=document.createElement('p');p.className='source';p.textContent=url;
      text.querySelector('.source')?.remove();text.prepend(p);showText()}
  }
  function context() {
    if (overlay){back();return}
    const selected=options[offset].target;
    const target=(isGrid()?selected:current)||current;
    const choices=[action(t('主题','Theme'),themeMenu),action(t('English','中文'),switchLanguage)];
    const link=selected?.url||target.url||target.items.find(n=>n.url)?.url;
    if(!web)choices.push(action(t('导入 JSON','load JSON'),chooseFile));
    if(!homePage()||reading)choices.push(action(t('首页','home'),home));
    if(links.length)choices.push(action(t('文中链接','Links'),()=>popup(t('链接','Links'),[
      ...links.map(l=>action(l.label,()=>openURL(l.url))),action(t('返回','back'),back)])));
    if(link)choices.push(action(t('复制链接','copy link'),()=>copyLink(link)));
    if(target!==model.root)choices.push(action(saved.favs.includes(target.id)?t('取消收藏','unsave'):t('收藏','save'),()=>favorite(target)));
    choices.push(action(t('收藏夹','saved'),favorites));
    if(web)choices.push(action(t('刷新菜单','reload JSON'),refresh),action(t('导入 JSON','load JSON'),chooseFile));
    choices.push(action(t('导出 JSON','export JSON'),exportJSON));
    if(standalone)choices.push(action(t('保存 HTML','save HTML'),exportHTML));
    if(!web)choices.push(action(t('恢复默认','reset'),()=>install(builtin,t('已还原内置菜单。','Built-in menu restored.'))));
    choices.push(action(t('关闭','close'),back));
    popup(t('设置','Settings'),choices);
  }
  function act(direction) {
    started=true;
    if(direction==='menu'){context();return}
    if(!overlay && reading){
      if(['left','center','right'].includes(direction)){back();return}
      page+=direction==='up'?-1:1;paginate();return;
    }
    if(!overlay && !isGrid() && direction==='right' && shown.md){showText();return}
    if(direction==='center'){activate();return}
    if(direction==='left' && (overlay || !isGrid())) {back();return}
    if(overlay)overlay.cursor=Pocket.step(overlay.cursor,overlay.choices.length,direction);
    else offset=Pocket.step(offset,options.length,direction,isGrid()?Pocket.cols(options):1);
    draw();
  }

  // HTTP reads the external JSON. Local files use a bundled snapshot plus a file picker.
  function install(raw,notice='') {
    const next=Pocket.parse(raw,language);
    model=next;
    shown=null;
    document.title=model.name;labels();
    home();
    if(notice)message(notice);
  }
  function fail(e) {
    overlay=null;draw();message(t('菜单未替换。','Menu unchanged. ')+e.message,true);
  }
  async function refresh(manual=true) {
    const ticket=++loading;
    try {
      const opts={cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'};
      let reply=await fetch(menuPath,opts);
      if(onPages && reply.status===404){
        // A merged preview branch may be deleted. The default branch then holds the menu.
        reply=await fetch('https://raw.githubusercontent.com/SweerItTer/SweerItTer/HEAD/docs/menu.json',opts);
      }
      if(!reply.ok)throw Error(t('读取失败，HTTP ','Load failed. HTTP ')+reply.status);
      const raw=await reply.text();
      // Never reset an active game when the initial request arrives late.
      if(ticket===loading && (manual||!started))install(raw,manual?t('已重新读取 menu.json。','Menu reloaded.'):'');
    } catch(e) {
      if(ticket===loading && manual)fail(e);
      else if(ticket===loading)console.warn(t('使用内置菜单。','Using the built-in menu.'),e.message);
    }
  }
  async function loadFile(file) {
    if(!file)return;
    const ticket=++loading;
    try {const raw=await file.text();if(ticket===loading)install(raw,t('已加载 ','Loaded ')+file.name+t('。','.'))}
    catch(e){if(ticket===loading)fail(e)}
  }
  const configFile=$('configFile');
  configFile.addEventListener('change',()=>loadFile(configFile.files[0]));
  function chooseFile() {
    overlay=null;draw();
    configFile.value='';
    configFile.click();
  }
  function download(name,type,body) {
    const url=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}));
    const a=document.createElement('a');
    a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    overlay=null;draw();
  }
  function exportJSON(){download('menu.json','application/json',JSON.stringify(model.data,null,2)+'\n')}
  function exportHTML() {
    const html=template.cloneNode(true);
    html.querySelector('#initial-menu').textContent=JSON.stringify(model.data).replaceAll('<','\\u003c');
    html.querySelector('title').textContent=model.name;
    html.removeAttribute('data-theme');
    download('SweerItTer.html','text/html','<!doctype html>\n'+html.outerHTML);
  }
  pad.addEventListener('dragover',e=>{e.preventDefault();pad.classList.add('drag')});
  pad.addEventListener('dragleave',()=>pad.classList.remove('drag'));
  pad.addEventListener('drop',e=>{
    e.preventDefault();pad.classList.remove('drag');
    end(held?.id,true);loadFile(e.dataTransfer.files[0]);
  });

  // One hit surface. No invisible overlaid buttons or clickable screen regions.
  function zone(e) {
    const b=pad.getBoundingClientRect();
    const x=(e.clientX-b.left)/b.width*2-1, y=(e.clientY-b.top)/b.height*2-1;
    const d=Math.hypot(x,y);
    if (d>1.02) return null;
    if (d<.46) return 'center';
    return Math.abs(x)>Math.abs(y) ? (x<0?'left':'right') : (y<0?'up':'down');
  }
  let held = null;
  const position={up:[50,7],right:[93,50],down:[50,93],left:[7,50],center:[50,50]};
  function begin(id,area) {
    if (!area||held) return;
    started=true;
    const press=held={id,area,used:false};
    const [x,y]=position[area];
    pad.style.setProperty('--x',x+'%');pad.style.setProperty('--y',y+'%');
    pad.classList.add('pressed');
    if (area==='center') press.timer = setTimeout(()=>{
      if (held!==press) return;
      press.used=true;
      pad.classList.add('held');
      act('menu');
    },550);
  }
  function end(id,cancel=false) {
    if (!held || id!==held.id) return;
    const press=held;held=null;
    clearTimeout(press.timer);
    pad.classList.remove('pressed','held');
    if (!cancel && !press.used) act(press.area);
  }
  pad.addEventListener('pointerdown', e=>{
    if (!e.isPrimary || e.button!==0 || held) return;
    const area=zone(e);
    if (!area) return;
    pad.setPointerCapture(e.pointerId);
    begin(e.pointerId,area);
  });
  pad.addEventListener('pointermove', e=>{
    if (held?.id===e.pointerId && !held.used && zone(e)!==held.area) end(e.pointerId,true);
  });
  pad.addEventListener('pointerup', e=>end(e.pointerId,zone(e)!==held?.area));
  for (const name of ['pointercancel','lostpointercapture']) pad.addEventListener(name,e=>end(e.pointerId,true));
  window.addEventListener('blur',()=>end(held?.id,true));
  pad.addEventListener('contextmenu',e=>{
    e.preventDefault();
    if (!held && e.button===2 && zone(e)==='center') act('menu');
  });
  // Keyboard access belongs to the same focusable disc.
  const keys={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'center',' ':'center'};
  pad.addEventListener('keydown',e=>{
    if (e.altKey||e.ctrlKey||e.metaKey) return;
    if (e.key==='Escape') {e.preventDefault();end(held?.id,true);back();return}
    if (keys[e.key]) {e.preventDefault();if(!e.repeat)begin(e.key,keys[e.key])}
  });
  pad.addEventListener('keyup',e=>{if(keys[e.key]){e.preventDefault();end(e.key)}});
  pad.addEventListener('blur',()=>end(held?.id,true));
  pad.addEventListener('click',e=>{if(e.detail===0 && !e.pointerType && !held)act('center')});
  install(builtin);
  if(web)refresh(false);
})();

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
    ? 'https://raw.githubusercontent.com/SweerItTer/SweerItTer/refs/heads/profile/lcd-menu/docs/menu.json'
    : 'menu.json';
  const key='sweeritter.lcd.1';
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
  const isGrid=()=>homePage()&&current.items.length>0;
  function message(str,bad=false) {
    clearTimeout(timer);
    guide.textContent=str;
    notice.hidden=false;
    notice.textContent=str;
    timer=setTimeout(instructions,bad?6000:2100);
  }
  function instructions() {
    clearTimeout(timer);
    notice.hidden=true;
    if(reading&&!overlay){guide.textContent='上下翻页，中心关闭，左侧返回。';return}
    const target=options[offset]?.target;
    const host=target?.url?'将打开 '+new URL(target.url).host+'。':'';
    let msg=overlay?'上下选择，中心确认，左侧返回。':isGrid()?'圆盘边缘移动，中心确认，长按中心打开菜单。':'上下选择，左侧返回，中心确认，长按菜单。';
    if(!overlay&&!isGrid()&&shown?.md)msg+='右侧阅读说明。';
    guide.textContent=(!overlay&&host)?host+'中心确认，左侧返回。':msg;
  }
  function show(node,selected=0) {
    overlay=null;current=node;offset=selected;
    reading=Boolean(node.track && node.md && !node.items.length);
    page=0;
    options=Pocket.choices(node);
    if(node.track&&!saved.endings.includes(node.id)) {saved.endings.push(node.id);persist()}
    draw();
  }
  function home(){show(model.root)}
  function back() {
    if (overlay) {overlay=overlay.previous;draw();return}
    if (reading && !current.track) {reading=false;draw();return}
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
    else if(o.nav==='home')home();
    else back();
  }
  function showText(){
    overlay=null;reading=true;page=0;draw();
  }
  function paginate(){
    if(!reading || overlay || !text.clientWidth)return;
    const count=Math.max(1,Math.round(text.scrollWidth/text.clientWidth));
    page=Math.min(Math.max(0,page),count-1);
    text.scrollLeft=page*text.clientWidth;
    const info=count>1?'^ v  '+(page+1)+'/'+count:'';
    $('pager').setAttribute('d',Pocket.path(['< back'+info.padStart(17)],asciiFont));
    $('announce').textContent=shown.label+'，第 '+(page+1)+' 页，共 '+count+' 页';
  }
  window.addEventListener('resize',paginate);
  text.addEventListener('load',paginate,true);
  document.fonts?.ready.then(paginate);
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
    else if(isGrid())rows=Pocket.deck(current,offset);
    else {
      const tracked=current.items.filter(n=>n.track);
      const progress=tracked.length ? tracked.filter(n=>saved.endings.includes(n.id)).length+'/'+tracked.length : '';
      const title=current.label+(shown.md?' Read >':'');
      rows=Pocket.list(title,options.map(o=>o.label),offset,current.lcd,progress);
    }
    $('pixels').setAttribute('d',Pocket.path(rows,asciiFont));
    const selection=active();
    $('announce').textContent=[overlay?.title||current.label,selection.label,selection.target?.caption].filter(Boolean).join('，');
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
      return action(label+(mode===value?' *':''),()=>{
        root.setAttribute('data-theme',value);
        try {localStorage.setItem('sweeritter.lcd.theme',value)} catch {}
        overlay=null;draw();
      });
    });
    popup('Theme',[...choices,action('back',back)]);
  }
  function favorite(target) {
    const id=target.id, added=!saved.favs.includes(id);
    if(added)saved.favs.push(id);else saved.favs=saved.favs.filter(k=>k!==id);
    persist();overlay=null;draw();
    message((added?'已收藏':'已取消收藏')+(persistent?'。':'，仅本次有效。'));
  }
  function favorites() {
    const items=saved.favs.map(id=>model.index.get(id)).filter(Boolean);
    popup(items.length?'Saved':'No saved items',[...items.map(n=>action(n.label,()=>{overlay=null;draw();follow(n)})),action('back',back),action('home',home)]);
  }
  async function copyLink(url) {
    overlay=null;draw();
    try {await navigator.clipboard.writeText(url);message('链接已复制。')}
    catch{const p=document.createElement('p');p.className='source';p.textContent=url;
      text.querySelector('.source')?.remove();text.prepend(p);showText()}
  }
  function context() {
    if (overlay){back();return}
    const selected=options[offset].target;
    const target=isGrid()?selected:current;
    const choices=[action('Theme',themeMenu)];
    if(shown.md)choices.push(action(reading?'close text':'Read',()=>{
      if(reading){overlay=null;reading=false;draw()}else showText();
    }));
    const link=selected?.url||target?.url||target?.items.find(n=>n.url)?.url;
    if(!web) choices.push(action('load JSON',chooseFile));
    if(target!==model.root)choices.push(action(homePage()?'open':'home',homePage()?()=>{overlay=null;draw();follow(target)}:home));
    if(links.length)choices.push(action('Links',()=>popup('Links',[...links.map(l=>action(l.label,()=>openURL(l.url))),action('back',back)])));
    if(link)choices.push(action('copy link',()=>copyLink(link)));
    if(target!==model.root)choices.push(action(saved.favs.includes(target.id)?'unsave':'save',()=>favorite(target)));
    choices.push(action('saved',favorites));
    if(web) choices.push(action('reload JSON',refresh),action('load JSON',chooseFile));
    choices.push(action('export JSON',exportJSON));
    if(standalone)choices.push(action('save HTML',exportHTML));
    if(!web)choices.push(action('reset',()=>install(builtin,'已还原内置菜单。')));
    choices.push(action('close',back));
    popup('Menu',choices);
  }
  function act(direction) {
    started=true;
    if(direction==='menu'){context();return}
    if(!overlay && reading){
      if(direction==='left'){back();return}
      if(direction==='center'||direction==='right'){reading=false;draw();return}
      page+=direction==='up'?-1:1;paginate();return;
    }
    if(!overlay && !isGrid() && direction==='right' && shown.md){showText();return}
    if(direction==='center'){activate();return}
    if(direction==='left' && (overlay || !isGrid())) {back();return}
    if(overlay)overlay.cursor=Pocket.step(overlay.cursor,overlay.choices.length,direction);
    else offset=Pocket.step(offset,options.length,direction,isGrid()?Pocket.cols(current):1);
    draw();
  }

  // HTTP reads the external JSON. Local files use a bundled snapshot plus a file picker.
  function install(raw,notice='') {
    const next=Pocket.parse(raw);
    model=next;
    shown=null;
    document.title=model.name;
    home();
    if(notice)message(notice);
  }
  function fail(e) {
    overlay=null;draw();message('菜单未替换。'+e.message,true);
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
      if(!reply.ok)throw Error('menu.json 读取失败，HTTP '+reply.status);
      const raw=await reply.text();
      // Never reset an active game when the initial request arrives late.
      if(ticket===loading && (manual||!started))install(raw,manual?'已重新读取 menu.json。':'');
    } catch(e) {
      if(ticket===loading && manual)fail(e);
      else if(ticket===loading)console.warn('使用内置菜单。',e.message);
    }
  }
  async function loadFile(file) {
    if(!file)return;
    const ticket=++loading;
    try {const raw=await file.text();if(ticket===loading)install(raw,'已加载 '+file.name+'。')}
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

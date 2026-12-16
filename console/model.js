'use strict';
// A narrow LCD cell holds an ASCII glyph. CJK glyphs occupy two cells.
const Pocket = (() => {
  function remote(input) {
    if (typeof input!=='string' || !/^https?:\/\//i.test(input.trim())) return '';
    try {
      const u=new URL(input.trim());
      return ['http:','https:'].includes(u.protocol) && u.hostname ? u.href : '';
    } catch {return ''}
  }
  function parse(source,lang='zh') {
    const zh=lang==='zh', t=(a,b)=>zh?a:b;
    let data;
    try {data=JSON.parse(source.trim()||'{}')}
    catch {throw Error(t('JSON 格式有误。','Invalid JSON.'))}
    if(Array.isArray(data))data={items:data};
    const index=new Map();
    function item(raw,at,parent,n) {
      if(typeof raw==='string'&&parent)raw={label:raw};
      const fail=(cn,en)=>{throw Error(at+' '+t(cn,en))};
      if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('需要对象。','must be an object.');
      const field=k=>raw[lang]?.[k]??raw[k]??raw[zh?'en':'zh']?.[k];
      function string(value,key,def='') {
        if(value!=null && typeof value!=='string')fail(key+' 需要字符串。',key+' must be a string.');
        return value?.trim()||def;
      }
      const label=string(field('label'),'label',parent?t('项目 ','Item ')+(n+1):t('项目','Projects'));
      const idLabel=raw.label||raw.en?.label||raw.zh?.label||'Item '+(n+1);
      const id=parent?parent.id+'/'+encodeURIComponent(string(raw.id,'id',idLabel)):'';
      if(index.has(id))fail('同级名称重复，请加不同的 id。','use unique ids for siblings.');
      let md=field('md')??'';
      if(Array.isArray(md)&&md.every(s=>typeof s==='string'))md=md.join('\n');
      if(typeof md!=='string')fail('md 需要文字或逐行数组。','md must be a string or lines.');
      let lcd=field('lcd')||[];
      if(typeof lcd==='string')lcd=lcd.split(/\r?\n/);
      if(!Array.isArray(lcd)||lcd.length>2||lcd.some(s=>typeof s!=='string'))fail('lcd 最多两行文字。','lcd takes up to two lines.');
      const caption=string(field('caption'),'caption');
      const readLabel=string(field('readLabel'),'readLabel',t('笔记','Notes'));
      if([label,readLabel,...lcd].some(s=>/[\x00-\x1f\x7f]/.test(s)))fail('请使用可见文字。','use printable labels.');
      const rawURL=string(raw.url,'url'),url=remote(rawURL);
      if(rawURL&&!url)fail('需要完整的 HTTP(S) 地址。','enter an HTTP(S) address.');
      const children=raw.items==null||raw.items===''?[]:raw.items;
      if(!Array.isArray(children))fail('items 需要数组。','items must be an array.');
      if(url&&(!parent||children.length))fail('链接和子菜单请分开。','use a separate link item.');
      const node={parent,position:n,id,label,caption,lcd,md,readLabel,url,track:raw.track===true,lang};
      index.set(id,node);
      node.items=children.map((child,i)=>item(child,at+'.items['+i+']',node,i));
      return node;
    }
    const root=item(data,'menu',null,0);
    return {root,index,data,name:typeof data.name==='string'?data.name:'SweerItTer'};
  }
  const cells=c=>c.codePointAt(0)<128?1:2;
  const width=s=>[...s].reduce((n,c)=>n+cells(c),0);
  function fit(s,size) {
    if(width(s)<=size)return s;
    let rest=size-1,out='';
    for(const c of s){rest-=cells(c);if(rest<0)break;out+=c}
    return out+'~';
  }
  const pad=(s,n)=>s+' '.repeat(Math.max(0,n-width(s)));
  const count=(i,n)=>[i+1,n].map(x=>String(x).padStart(2,'0')).join('/');
  function heading(title,end) {
    if(!end)return fit(title,23);
    return pad(fit(title,22-width(end)),23-width(end))+end;
  }
  function choices(node) {
    const zh=node.lang==='zh', rows=node.items.map(target=>({label:target.label,target}));
    if(node.md && (!node.parent || node.items.length))rows.push({label:node.readLabel,nav:'read'});
    if(!node.parent && rows.length)rows.push({label:zh?'English':'中文',nav:'language'});
    else rows.push({label:zh?'返回':'back',nav:'back'},{label:zh?'首页':'home',nav:'home'});
    return rows;
  }
  const cols=rows=>rows.length&&rows.every(item=>width(item.label)<=10)?2:1;
  function deck(root,index,entries=choices(root)) {
    const columns=cols(entries),len=entries.length;
    const size=columns*5,start=Math.floor(index/size)*size;
    const rows=[heading(root.label,count(index,len))];
    for(let i=start;i<Math.min(start+size,len);i+=columns) {
      const cell=j=>j>=len?'':(j===index?'>':' ')+fit(entries[j].label,columns===2?10:22);
      rows.push(columns===2 ? pad(cell(i),12)+cell(i+1) : cell(i));
    }
    return rows;
  }
  function list(title,labels,i,info=[],extra='') {
    const room=5-info.length;
    const start=Math.max(0,i-room+1);
    const tail=labels.length>room?count(i,labels.length):extra;
    return [heading(title,tail),...info.map(s=>fit(s,23)),
      ...labels.slice(start,start+room).map((s,j)=>(start+j===i?'> ':'  ')+fit(s,21))];
  }
  function step(i,n,direction,columns=1) {
    if(n<2)return 0;
    if(columns===2 && ['up','down'].includes(direction)) {
      const x=i%2,rows=Math.ceil((n-x)/2);
      return ((Math.floor(i/2)+(direction==='up'?-1:1)+rows)%rows)*2+x;
    }
    return (i+n+(['left','up'].includes(direction)?-1:1))%n;
  }
  function path(rows,letters,extra) {
    const result=[];
    rows.forEach((line,row)=>{
      let col=0;
      for(const ch of line){
        const wide=cells(ch)===2,glyph=letters[ch],unit=wide?3:4;
        const x=20+24*col+(wide?5:0),y=40*row+(wide?9:12);
        if(!glyph&&extra)extra(ch,x,y+30);
        else (glyph||letters['?']).forEach((bits,j)=>{
          const w=wide?12:5;
          for(let k=0;k<w;k++)if(bits&(1<<(w-1-k))){
            const size=unit-.25;
            result.push('M'+(x+k*unit)+' '+(y+j*unit)+'h'+size+'v'+size+'h-'+size+'z');
          }
        });
        col+=cells(ch);
      }
    });
    return result.join('');
  }
  return {parse,remote,deck,list,step,cols,choices,path,width,pad,heading};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Pocket;

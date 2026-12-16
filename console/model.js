'use strict';
// Menu model shared by every level. The LCD format is always 23 columns x 6 rows.
const Pocket = (() => {
  function remote(input) {
    if (typeof input!=='string' || !/^https?:\/\//i.test(input.trim())) return '';
    try {
      const u = new URL(input.trim());
      return ['http:','https:'].includes(u.protocol) && u.hostname ? u.href : '';
    } catch {return ''}
  }
  function parse(source) {
    let data;
    try {data=JSON.parse(source.trim() || '{}')}
    catch(e) {throw Error('JSON 格式有误。'+e.message)}
    if (Array.isArray(data)) data={items:data};
    const index=new Map();
    function item(raw,at,parent,n) {
      if (typeof raw==='string' && parent) raw={label:raw};
      if (!raw||typeof raw!=='object'||Array.isArray(raw)) throw Error(at+' 需要一个对象。');
      function str(field,d='') {
        const s=raw[field]??'';
        if (typeof s!=='string') throw Error(at+'.'+field+' 需要字符串。');
        return s.trim()||d;
      }
      function ascii(s,path) {
        if (!/^[ -~]*$/.test(s)) throw Error(at+'.'+path+' 请用可打印的 ASCII 字符。中文请写到 md 或 caption。');
        return s;
      }
      const label=ascii(str('label',parent?'Item '+(n+1):'Projects'),'label');
      const id=parent ? parent.id+'/'+encodeURIComponent(str('id',label)) : '';
      if (index.has(id)) throw Error(at+' 同级名称重复，请加不同的 id。');
      let md=raw.md??'';
      if (Array.isArray(md) && md.every(s=>typeof s==='string')) md=md.join('\n');
      if (typeof md!=='string') throw Error(at+'.md 需要 Markdown 字符串或逐行数组。');
      let lcd=raw.lcd||[];
      if (typeof lcd==='string') lcd=lcd.split(/\r?\n/);
      if (!Array.isArray(lcd)||lcd.length>2||lcd.some(s=>typeof s!=='string')) throw Error(at+'.lcd 最多两行文字。');
      lcd.forEach((s,i)=>ascii(s,'lcd['+i+']'));
      const rawUrl=str('url'),url=remote(rawUrl);
      if (rawUrl && !url) throw Error(at+'.url 请填写完整的 http:// 或 https:// 地址。');
      const children=raw.items==null || raw.items==='' ? [] : raw.items;
      if (!Array.isArray(children)) throw Error(at+'.items 需要数组。');
      if (url && (!parent||children.length)) throw Error(at+' 链接和子菜单请分成两个选项。');
      const node={parent,position:n,id,label,caption:str('caption'),lcd,md,url,track:raw.track===true};
      index.set(id,node);
      node.items=children.map((child,i)=>item(child,at+'.items['+i+']',node,i));
      return node;
    }
    const root=item(data,'menu',null,0);
    return {root,index,data,name:typeof data.name==='string'?data.name:'SweerItTer',
      intro:typeof data.intro==='string'?data.intro:''};
  }
  const fit=(s,size)=>s.length<=size?s:s.slice(0,size-1)+'~';
  const count=(i,n)=>[i+1,n].map(x=>String(x).padStart(2,'0')).join('/');
  function heading(title,end) {
    if(!end)return fit(title,23);
    return fit(title,22-end.length).padEnd(23-end.length)+end;
  }
  function cols(node) {
    return node.items.length && node.items.every(item=>item.label.length<=10) ? 2 : 1;
  }
  function deck(root,index) {
    const list=root.items,columns=cols(root),len=list.length;
    const size=columns*4,start=Math.floor(index/size)*size;
    const rows=[heading(root.label,count(index,len)),'-'.repeat(23)];
    for(let i=start;i<Math.min(start+size,len);i+=columns) {
      const cell=j=>j>=len?'':(j===index?'>':' ')+fit(list[j].label,columns===2?10:22);
      rows.push(columns===2 ? cell(i).padEnd(12)+cell(i+1) : cell(i));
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
    if (n<2) return 0;
    if (columns===2 && ['up','down'].includes(direction)) {
      const x=i%2,rows=Math.ceil((n-x)/2);
      return ((Math.floor(i/2)+(direction==='up'?-1:1)+rows)%rows)*2+x;
    }
    return (i+n+(['left','up'].includes(direction)?-1:1))%n;
  }
  function choices(node) {
    if (!node.parent && node.items.length) return node.items.map(target=>({label:target.label,target}));
    return [...node.items.map(target=>({label:target.label,target})),{label:'back',nav:'back'},{label:'home',nav:'home'}];
  }
  function path(rows,letters) {
    const path=[];
    rows.forEach((s,i)=>[...s].forEach((c,j)=>{
      (letters[c]||letters['?']).forEach((bits,y)=>{
        for(let x=0;x<5;x++) if(bits & (16>>x)) {
          path.push('M'+(4*(5+6*j+x))+' '+(4*(3+10*i+y))+'h3.75v3.75h-3.75z');
        }
      });
    }));
    return path.join('');
  }
  return {parse,remote,deck,list,step,cols,choices,path};
})();
if (typeof module!=='undefined' && module.exports) module.exports=Pocket;

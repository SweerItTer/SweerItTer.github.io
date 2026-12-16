'use strict';
// Keep the LCD as the only controller. Markdown links are available in the dial's Links menu.
function showMarkdown(container, source) {
  const links=[];
  container.replaceChildren();
  if (!source) return links;
  const cleanTags=new Set('h1 h2 h3 h4 h5 h6 p strong em b i del s code pre blockquote ul ol li hr br table thead tbody tr td th'.split(' '));
  const template=document.createElement('template');
  const md=new marked.Marked({gfm:true,renderer:{
    html({text}) {return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}
  }});
  template.innerHTML=md.parse(source);
  function copy(child, parent) {
    if (child.nodeType===Node.TEXT_NODE) {parent.append(child.data);return}
    if (child.nodeType!==Node.ELEMENT_NODE)return;
    let tag=child.localName, out;
    if(tag==='img'){
      const src=child.getAttribute('src')||'',alt=child.getAttribute('alt')||'';
      const file=src.replace(/^\.\//,'').replace(/^docs\//,'');
      if(!/^assets\/[A-Za-z0-9_-]+\.(?:svg|png|jpg|webp|gif)$/i.test(file)){
        parent.append(alt);return;
      }
      const data=window.localArt?.[file];
      if (window.localArt && !data) {parent.append(alt);return}
      out=document.createElement('img');out.alt=alt;out.src=data||file;
    }else if(tag==='a') {
      const url=Pocket.remote(child.getAttribute('href'));
      out=document.createElement('span');
      if(url) {
        const label=child.textContent.trim();
        links.push({label:/^[ -~]+$/.test(label)?label:new URL(url).hostname,caption:label,url});
        out.className='reference';out.title=url;
      }
    }else if(tag==='input' && child.type==='checkbox'){
      parent.append(child.checked?'[x] ':'[ ] ');return;
    }else if(cleanTags.has(tag)){
      out=document.createElement(tag);
      if (tag==='ol'&&child.hasAttribute('start'))out.start=child.start;
      if ((tag==='td'||tag==='th')&&['right','center'].includes(child.align))out.style.textAlign=child.align;
    }else{
      parent.append(child.textContent);return;
    }
    for(const item of child.childNodes)copy(item,out);
    parent.append(out);
  }
  for(const child of template.content.childNodes)copy(child,container);
  return links;
}

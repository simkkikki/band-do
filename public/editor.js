let database;
async function db(){
  if(!database) database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('banddo-scores',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('parts');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  return database;
}
export async function saved(key){
  const conn=await db();
  return new Promise((resolve,reject)=>{const req=conn.transaction('parts').objectStore('parts').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
async function save(key,value){
  const conn=await db();
  await new Promise((resolve,reject)=>{const tx=conn.transaction('parts','readwrite');tx.objectStore('parts').put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
}
export async function importBandFile(file, song){
  if (file.size > 50_000_000) throw Error('50MB 이하의 밴두 파일을 선택하세요.');
  const pack = JSON.parse(await file.text());
  const validInt = (n,min,max) => Number.isInteger(n) && n >= min && n <= max;
  if(pack.format !== 'banddo-1' || pack.song !== song || !validInt(pack.bpm,30,300) || !validInt(pack.bars,1,512) || !Array.isArray(pack.parts) || pack.parts.length !== 5)
    throw Error('이 곡의 다섯 파트가 담긴 밴두 파일을 선택하세요.');
  for(const score of pack.parts){
    if(!score || !Array.isArray(score.pages) || !validInt(score.pages.length,1,32) ||
       !score.pages.every(p => typeof p === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p)) ||
       !Array.isArray(score.boxes) || !validInt(score.boxes.length,1,512) || JSON.stringify(score).length > 9500000)
      throw Error('악보 페이지 또는 용량을 확인하세요.');
    const seen = new Set();
    for(const b of score.boxes){
      if(!b || !validInt(b.bar,1,pack.bars) || seen.has(b.bar) || !validInt(b.page,0,score.pages.length-1) ||
         ![b.x,b.y,b.w,b.h].every(n => Number.isFinite(n) && n >= 0 && n <= 1) || !b.w || !b.h || b.x+b.w>1.001 || b.y+b.h>1.001)
        throw Error('마디 위치가 올바르지 않아요.');
      seen.add(b.bar);
    }
    score.boxes.sort((a,b)=>a.bar-b.bar);
  }
  const conn=await db();
  await new Promise((resolve,reject)=>{
    const tx=conn.transaction('parts','readwrite');
    pack.parts.forEach((score,i)=>tx.objectStore('parts').put(score,song+i));
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error || Error('기기에 저장하지 못했어요.'));
  });
  return {bpm:pack.bpm,bars:pack.bars};
}
const paint=(node,b)=>{
  Object.assign(node.style,{left:b.x*100+'%',top:b.y*100+'%',width:b.w*100+'%',height:b.h*100+'%'});
};
export {paint};
async function rasterize(file){
  if(file.size>25e6) throw Error('25MB 이하 파일을 선택해 주세요.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(file.type==='application/pdf'||file.name.toLowerCase().endsWith('.pdf')){
    const base='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38';
    const pdf=await import(base+'/build/pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc=base+'/build/pdf.worker.min.mjs';
    const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,cMapUrl:base+'/cmaps/',cMapPacked:true,standardFontDataUrl:base+'/standard_fonts/'}).promise;
    try {
      if(doc.numPages>32) throw Error('한 파트에 최대 32쪽까지 등록할 수 있어요.');
      const pages=[];
      for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i),view=page.getViewport({scale:1});const viewport=page.getViewport({scale:Math.min(2,1600/Math.max(view.width,view.height))});
        canvas.width=viewport.width;canvas.height=viewport.height;await page.render({canvasContext:ctx,viewport}).promise;pages.push(canvas.toDataURL('image/jpeg',.82));page.cleanup();}
      return pages;
    } finally {await doc.destroy();}
  }
  const url=URL.createObjectURL(file);
  try {const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,1600/Math.max(img.width,img.height));canvas.width=img.width*scale;canvas.height=img.height*scale;ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);return [canvas.toDataURL('image/jpeg',.82)];}finally{URL.revokeObjectURL(url);}
}
// Detect staff systems from long horizontal lines, then barlines crossing each staff.
async function detect(src,page,first){
  const img=new Image();img.src=src;await img.decode();
  const c=document.createElement('canvas');c.width=800;c.height=Math.round(800*img.height/img.width);const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);
  const w=c.width,h=c.height,pixels=ctx.getImageData(0,0,w,h).data;
  const dark=(x,y)=>pixels[4*(y*w+x)]<125;
  const lines=[];
  for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++) if(dark(x,y)) n++;if(n>w*.48 && (!lines.length||y-lines.at(-1)>2))lines.push(y);}
  const boxes=[];
  for(let i=0;i+4<lines.length;){const staff=lines.slice(i,i+5),gap=(staff[4]-staff[0])/4;
    if(gap<3||gap>20||staff.slice(1).some((y,j)=>Math.abs(y-staff[j]-gap)>2)){i++;continue;}
    const edges=[];for(let x=0;x<w;x++){let n=0;for(let y=staff[0];y<=staff[4];y++)if(dark(x,y))n++;if(n>(4*gap+1)*.9&&(!edges.length||x-edges.at(-1)>8))edges.push(x);}
    for(let j=1;j<edges.length;j++){const width=edges[j]-edges[j-1];if(width<w*.045)continue;const y=Math.max(0,staff[0]-gap*2);boxes.push({bar:first+boxes.length,page,x:edges[j-1]/w,y:y/h,w:width/w,h:(Math.min(h,staff[4]+gap*2)-y)/h});}i+=5;
  }
  return boxes;
}
export async function editor(root,key,done,notify){
  let {pages,boxes}=await saved(key)||{pages:[],boxes:[]},page=0,corner=null;
  root.innerHTML='<h2>파트보 편집</h2><p>PDF 또는 사진을 순서대로 추가하세요. 악보에서 마디의 왼쪽 위와 오른쪽 아래를 차례로 탭하면 영역이 등록돼요.</p><input aria-label="파트보 파일" type="file" accept="image/jpeg,image/png,application/pdf" multiple><div class="row tools"><button data-prev>이전 쪽</button><span data-num></span><button data-next>다음 쪽</button><button data-drop>현재 쪽 삭제</button></div><div class="sheet"></div><div class="fields tools"><label>연주 순서의 마디 번호<input data-bar type="number" value="1" min="1" max="512"></label></div><div class="row tools"><button data-detect>이 쪽 마디선 추정</button><button data-delete>선택 번호 삭제</button><button data-save class="primary">파트보 저장</button><button data-back>닫기</button></div>';
  const el=q=>root.querySelector(q),sheet=el('.sheet'),bar=el('[data-bar]');
  function render(){corner=null;sheet.replaceChildren();el('[data-num]').textContent=pages.length?(page+1)+' / '+pages.length+'쪽':'파일을 추가하세요';
    if(!pages.length)return;const img=new Image();img.src=pages[page];img.alt='편집 중인 악보';sheet.append(img);
    for(const b of boxes.filter(b=>b.page===page)){const box=document.createElement('span');box.className='mark';box.style.lineHeight='1.2';box.textContent=b.bar;paint(box,b);sheet.append(box);}
  }
  sheet.onclick=e=>{if(!pages.length)return;const r=sheet.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    if(!corner){corner={x,y};notify('반대쪽 모서리를 탭하세요.');return;}
    const n=bar.valueAsNumber,w=Math.abs(x-corner.x),h=Math.abs(y-corner.y);
    if(!Number.isInteger(n)||n<1||n>512||w<.01||h<.01){corner=null;notify('마디 번호와 두 모서리를 확인해 주세요.');return;}
    boxes=boxes.filter(b=>b.bar!==n);boxes.push({bar:n,page,x:Math.min(x,corner.x),y:Math.min(y,corner.y),w,h});bar.value=Math.min(512,n+1);render();};
  el('[type=file]').onchange=async e=>{try{const next=[];for(const file of e.target.files)next.push(...await rasterize(file));if(pages.length+next.length>32)throw Error('최대 32쪽입니다.');page=pages.length;pages.push(...next);render();}catch(err){notify(err.message);}finally{e.target.value='';}};
  el('[data-prev]').onclick=()=>{page=Math.max(0,page-1);render();};el('[data-next]').onclick=()=>{page=Math.min(pages.length-1,page+1);render();};
  el('[data-drop]').onclick=()=>{if(!pages.length)return;pages.splice(page,1);boxes=boxes.filter(b=>b.page!==page).map(b=>({...b,page:b.page>page?b.page-1:b.page}));page=Math.max(0,Math.min(page,pages.length-1));render();};
  el('[data-detect]').onclick=async()=>{if(!pages.length)return;const found=await detect(pages[page],page,bar.valueAsNumber);
    if(!found.length){notify('찾은 마디선이 없어요. 두 모서리를 탭해 주세요.');return;}
    if(found.some(b=>b.bar>512||!Number.isInteger(b.bar)||b.bar<1)||boxes.some(b=>found.some(f=>f.bar===b.bar))){notify('빈 마디 번호부터 시작하세요.');return;}
    boxes.push(...found);bar.value=found.at(-1).bar+1;render();notify(found.length+'개 후보를 확인해 주세요.');};
  el('[data-delete]').onclick=()=>{boxes=boxes.filter(b=>b.bar!==bar.valueAsNumber);render();};
  el('[data-save]').onclick=async()=>{if(!boxes.length)return notify('마디 영역을 하나 이상 등록하세요.');const score={pages,boxes:boxes.sort((a,b)=>a.bar-b.bar)};if(JSON.stringify(score).length>9500000)return notify('파트보를 9MB 이내로 줄여 주세요.');try{await save(key,score);await done();}catch(e){notify(e.message);}};
  el('[data-back]').onclick=done;render();
}

import {songs} from './catalog.js';
import {drill} from './drill.js';
import {editor,saved,paint,importBandFile} from './editor.js';
const warmup={id:'warmup',title:'첫 합주',artist:'밴두 창작 연습곡'};
const parts=['보컬','드럼','기타 1','기타 2','베이스'];
const app=document.querySelector('#app');
let timer,room,offset=0,part=0,currentScore,frame,run=0,revisionSeen=-1;
const $=q=>app.querySelector(q);
function notify(msg){const n=document.querySelector('#notice');n.textContent=msg;clearTimeout(timer);timer=setTimeout(()=>n.textContent='',4500);}
async function api(path,method='GET',body,secret){
  const res=await fetch('./api/rooms'+path,{method,cache:'no-store',headers:{'Content-Type':'application/json',...(secret?{Authorization:'Bearer '+secret}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await res.json();if(!res.ok)throw Error(data.error||'요청을 다시 시도하세요.');return data;
}
function home(){
  app.innerHTML='<section class="hero"><div class="groove" aria-hidden="true"></div><p>밴두 창작 연습곡 · 12마디</p><h1>첫 합주</h1><p>다섯 파트로 마디 맞춰 보기</p><button class="primary">연습방 만들기</button></section><h2>합주할 곡</h2><div id="songs"></div>';
  $('.hero button').onclick=()=>setup(warmup);
  songs.forEach((s,i)=>{const row=document.createElement('article');row.className='song';row.innerHTML='<span class="record" aria-hidden="true"></span><div class="name"><strong>'+s.title+'</strong><small>'+s.artist+'</small></div><button>곡 준비</button>';row.style.setProperty('--label',['#ffaf9e','#c3e887','#b9acf7'][i]);row.querySelector('button').onclick=()=>setup(s);$('#songs').append(row);});
}
async function setup(song){
  const demo=song.id==='warmup', key='setup-'+song.id;
  const config=JSON.parse(localStorage.getItem(key)||'{}');
  app.innerHTML='<button id="back">곡 목록</button><h1>'+song.title+'</h1><p>'+song.artist+'</p><section class="panel"><h2>합주 설정</h2><div class="fields"><label>원곡 BPM<input id="bpm" value="120" type="number" min="30" max="300"></label><label>전체 마디<input id="bars" type="number" min="1" max="512" value="'+(demo?12:32)+'" '+(demo?'readonly':'')+'></label></div></section><section id="files"></section><button id="create" class="primary">합주방 열기</button>';
  $('#back').onclick=home;$('#bpm').value=config.bpm||120;$('#bars').value=demo?12:config.bars||32;
  const storeConfig=()=>localStorage.setItem(key,JSON.stringify({bpm:$('#bpm').valueAsNumber,bars:$('#bars').valueAsNumber}));
  if(!demo){
    $('#files').className='panel';$('#files').innerHTML='<h2>파트별 악보</h2><p>'+song.coverage+'</p><div class="row"><a target="_blank" rel="noreferrer" href="'+song.url+'">파트보 판매처</a><a target="_blank" rel="noreferrer" href="'+song.video+'">공식 영상</a></div><p class="hint">밴드와 공유할 수 있는 악보를 등록하세요. 총 마디와 BPM은 사용하는 편곡에 맞춰 입력하세요.</p><div class="parts"></div>';
    const picker=document.createElement('label');
    picker.className='field';
    picker.innerHTML='다섯 파트 한 번에 가져오기<input type="file" accept=".banddo" aria-label="밴두 연습 파일">';
    $('#files').prepend(picker);
    picker.querySelector('input').onchange=async e=>{
      const file=e.target.files[0];
      if(!file)return;
      try{
        if((await Promise.all(parts.map((_,i)=>saved(song.id+i)))).some(Boolean) &&
           !confirm('이 기기에 저장된 이 곡의 파트보를 교체할까요?'))return;
        const settings=await importBandFile(file,song.id);
        localStorage.setItem(key,JSON.stringify(settings));await setup(song);notify('다섯 파트와 마디 위치를 가져왔어요.');
      }catch(err){notify(err.message);}finally{e.target.value='';}
    };
    for(const [i,p] of parts.entries()){
      const has=await saved(song.id+i);const btn=document.createElement('button');btn.textContent=p+(has?' · 편집':' · 등록');btn.onclick=()=>{storeConfig();editor(app,song.id+i,()=>setup(song),notify).catch(e=>notify(e.message));};$('.parts').append(btn);
    }
  }
  $('#create').onclick=async e=>{
    const btn=e.currentTarget;btn.disabled=true;
    try{
      const bpm=$('#bpm').valueAsNumber,bars=$('#bars').valueAsNumber;
      if(!Number.isInteger(bpm)||bpm<30||bpm>300||!Number.isInteger(bars)||bars<1||bars>512)throw Error('BPM 30~300, 마디 1~512 사이로 입력하세요.');
      const scores=demo?[]:await Promise.all(parts.map((_,i)=>saved(song.id+i)));
      if(!demo&&!scores.some(Boolean))throw Error('사용할 파트보를 하나 이상 등록하세요.');
      if(scores.some(s=>s?.boxes.some(b=>b.bar>bars)))throw Error('전체 마디 수를 등록한 마지막 마디 이상으로 입력하세요.');
      storeConfig();btn.textContent='방 준비 중…';const created=await api('','POST',{song:song.id,bpm,bars});sessionStorage.setItem('host-'+created.id,created.secret);
      for(const [i,s] of scores.entries())if(s)await api('/'+created.id+'/scores/'+i,'PUT',s,created.secret);
      location.search='?room='+created.id;
    }catch(err){notify(err.message);btn.disabled=false;btn.textContent='합주방 열기';}
  };
}
const roomId=new URLSearchParams(location.search).get('room');
const host=roomId && sessionStorage.getItem('host-'+roomId);
let minRtt=Infinity,lastSync=0,lastBar='',scoreRequest=0,scoreKey='';
async function sync(){
  const start=performance.now(),data=await api('/'+roomId),rtt=performance.now()-start;
  if(data.revision<revisionSeen)return;
  if(rtt<=minRtt+20||Date.now()-lastSync>15000){offset=data.now+rtt/2-Date.now();minRtt=rtt;lastSync=Date.now();}
  const changed=revisionSeen!==data.revision;revisionSeen=data.revision;room=data;
  if(changed && $('#play')){controls();lastBar='';}
  if($('#score')&&room.song!=='warmup'&&(room.scores[part]||'')!==scoreKey)await loadPart();
}
async function loadPart(){
  const token=++scoreRequest;currentScore=null;lastBar='';scoreKey=room.scores[part]||'';
  if(scoreKey){try{const s=await api('/'+room.id+'/scores/'+part);if(token===scoreRequest){currentScore=s;lastBar='';}}catch(e){if(token===scoreRequest)scoreKey='';notify(e.message);}}
}
function beat(){return Math.max(0,room.beat+(room.playing?Math.max(0,Date.now()+offset-room.at)*room.bpm*room.speed/60000:0));}
function controls(){if(!host)return;$('#play').textContent=room.playing?'일시정지':'합주 시작';$('#speed').value=room.speed;$('#speed').disabled=room.playing;$('#seek').max=room.bars;}
async function change(playing,position,speed){
  try{const data=await api('/'+room.id,'PUT',{revision:room.revision,playing,beat:position,speed},host);if(data.revision>=revisionSeen){room=data;revisionSeen=data.revision;controls();lastBar='';}}catch(e){notify(e.message);await sync();}
}
function draw(){
  const position=beat(),bar=Math.min(room.bars,Math.floor(position/4)+1),ended=position>=room.bars*4;
  const state=ended?'연습 완료':room.playing?(Date.now()+offset<room.at?'시작 대기':'연주 중'):'대기';
  const marker=[part,bar,state,room.revision,Boolean(currentScore)].join('/');
  if(lastBar!==marker){lastBar=marker;$('#stat').textContent=state+' · '+bar+' / '+room.bars+'마디 · '+room.speed+'배속';
    if(host&&ended)$('#play').textContent='처음부터 시작';
    const target=$('#score');
    if(room.song==='warmup'){
      const entry=[3,1,1,9,1][part];
      const future=entry>bar?entry:bar;
      target.innerHTML='<p>'+parts[part]+' · '+(entry>bar?(entry-bar)+'마디 뒤 진입':bar+'마디')+'</p><div class="score">'+drill(parts[part],future)+'</div>'+(future<12?'<p class="hint">다음 마디 · '+drill(parts[part],future+1)+'</p>':'');
    }else if(currentScore){
      const here=currentScore.boxes.find(b=>b.bar===bar),box=here||currentScore.boxes.find(b=>b.bar>bar);
      if(!box)target.textContent='이 파트의 등록된 구간이 끝났어요.';
      else{
        let sheet=target.querySelector('.sheet');
        if(!sheet||sheet.dataset.page!==String(box.page)){target.replaceChildren();target.append(document.createElement('p'));sheet=document.createElement('div');sheet.className='sheet';sheet.dataset.page=box.page;const img=new Image();img.src=currentScore.pages[box.page];img.alt=parts[part]+' 악보 '+(box.page+1)+'쪽';const mark=document.createElement('span');mark.className='mark';sheet.append(img,mark);target.append(sheet);}
        target.firstChild.textContent=here?parts[part]+' · '+bar+'마디':(box.bar-bar)+'마디 뒤 진입';const mark=sheet.querySelector('.mark');paint(mark,box);mark.style.background=here?'':'transparent';
        if(here && room.playing && sheet.clientHeight>innerHeight*.7){const rect=mark.getBoundingClientRect();if(rect.bottom>innerHeight||rect.top<0)mark.scrollIntoView({block:'center'});}
      }
    }else target.textContent=scoreKey?'파트보를 불러오는 중…':'이 파트의 등록된 악보가 없어요.';
  }
  frame=requestAnimationFrame(draw);
}
async function enter(){
  await sync();const song=[...songs,warmup].find(s=>s.id===room.song);
  app.innerHTML='<h1>'+song.title+'</h1><p>'+song.artist+' · '+room.bpm+' BPM · 4/4</p><div class="row tools"><button id="invite">초대 링크 복사</button><span>'+(host?'방장':'멤버')+'</span></div><div class="parts"></div><div class="panel"><div id="stat" class="stat"></div><div id="score"></div></div><div id="desk"></div>';
  $('#invite').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);notify('초대 링크를 복사했어요.');}catch{prompt('합주방 링크',location.href);}};
  part=Number(sessionStorage.getItem('part-'+roomId)||0);
  parts.forEach((p,i)=>{const btn=document.createElement('button');btn.textContent=p;btn.setAttribute('aria-pressed',i===part);btn.onclick=async()=>{part=i;sessionStorage.setItem('part-'+roomId,i);for(const [j,b] of [...$('.parts').children].entries())b.setAttribute('aria-pressed',j===i);$('#score').replaceChildren();await loadPart();};$('.parts').append(btn);});
  if(host){
    $('#desk').innerHTML='<div class="panel"><h2>방장 컨트롤</h2><div class="row"><button class="primary" id="play"></button><label>배속 <select id="speed"><option value="1">1×</option><option value="0.8">0.8×</option><option value="0.6">0.6×</option></select></label></div><div class="fields tools"><label>시작할 마디<input id="seek" type="number" min="1" value="1"></label><button id="jump">이 마디에서 대기</button></div></div>';
    $('#play').onclick=()=>{const b=beat(),ended=b>=room.bars*4;change(ended||!room.playing,ended?0:b,room.speed);};$('#speed').onchange=e=>change(false,Math.min(beat(),room.bars*4-.001),Number(e.target.value));$('#jump').onclick=()=>{const n=$('#seek').valueAsNumber;if(!Number.isInteger(n)||n<1||n>room.bars)return notify('마디 번호를 확인해 주세요.');change(false,(n-1)*4,room.speed);};controls();
  }
  await loadPart();draw();let failed=false;
  async function poll(){try{await sync();if(failed)notify('다시 연결됐어요.');failed=false;}catch{if(!failed)notify('연결이 끊겼어요. 다시 연결하는 중입니다.');failed=true;}run=setTimeout(poll,document.hidden?2200:650);}
  poll();document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync().catch(()=>{});});
}
if(roomId)enter().catch(e=>{app.textContent=e.message;const b=document.createElement('button');b.textContent='다시 연결';b.onclick=()=>location.reload();app.append(b);});else home();

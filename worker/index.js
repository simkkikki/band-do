// Asset table is prepended by the build.
const songIds = ['christmas','hanataba','creep','warmup'];
const parts = ['보컬','드럼','기타 1','기타 2','베이스'];
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store'}});
const bad = (msg, code = 400) => json({error:msg},code);
const integer = (n,min,max) => Number.isInteger(n) && n >= min && n <= max;
function publicRoom(room) {
  const {secret, ...view} = room;
  return {...view, now:Date.now()};
}
async function requestHandler(request,env) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/api/')) {
    const file = assets[path === '/' ? '/index.html' : path];
    if (!file) return new Response('Not found',{status:404});
    return new Response(file,{headers:{'Content-Type':path.endsWith('.js')?'text/javascript; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
  }
  const store = env.BUCKET;
  if (request.method === 'POST' && path === '/api/rooms') {
    const {song,bpm,bars} = await request.json();
    if (!songIds.includes(song) || !integer(bpm,30,300) || !integer(bars,1,512)) return bad('곡 설정을 확인해 주세요.');
    const id = crypto.randomUUID(), secret = crypto.randomUUID();
    const room = {id,secret,song,bpm,bars,speed:1,playing:false,beat:0,at:0,revision:0,scores:{}};
    await store.put('rooms/'+id,JSON.stringify(room));
    return json({...publicRoom(room),secret},201);
  }
  const match = path.match(/^\/api\/rooms\/([\da-f-]{36})(?:\/scores\/([0-4]))?$/);
  if (!match) return bad('방을 찾을 수 없습니다.',404);
  const [,id,part] = match, key = 'rooms/'+id;
  const record = await store.get(key);
  if (!record) return bad('종료되었거나 존재하지 않는 방입니다.',404);
  const room = await record.json();
  if (request.method === 'GET') {
    if (part === undefined) return json(publicRoom(room));
    const obj = room.scores[part] && await store.get(room.scores[part]);
    if (!obj) return bad('등록된 파트보가 없습니다.',404);
    return new Response(obj.body,{headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
  }
  if (request.headers.get('Authorization') !== 'Bearer '+room.secret) return bad('방장만 조작할 수 있습니다.',403);
  if (request.method !== 'PUT') return bad('지원하지 않는 요청입니다.',405);
  let newAsset;
  if (part !== undefined) {
    if (Number(request.headers.get('Content-Length')||0)>9500000) return bad('파트별 최대 9MB입니다.',413);
    const payload = await request.text();
    if (payload.length > 9500000) return bad('파트별 최대 9MB입니다.',413);
    const data = JSON.parse(payload);
    if (!Array.isArray(data.pages)||data.pages.length<1||data.pages.length>32||!data.pages.every(p=>typeof p==='string' && /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(p))) return bad('페이지 형식을 확인해 주세요.');
    if (!Array.isArray(data.boxes)||!data.boxes.length||data.boxes.length>512||!data.boxes.every(b=>integer(b.bar,1,room.bars)&&integer(b.page,0,data.pages.length-1)&&[b.x,b.y,b.w,b.h].every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&b.w>0&&b.h>0&&b.x+b.w<=1.001&&b.y+b.h<=1.001)) return bad('마디 위치를 확인해 주세요.');
    newAsset = 'scores/'+id+'/'+part+'/'+crypto.randomUUID();
    await store.put(newAsset,payload);
    room.scores[part]=newAsset;
  } else {
    const change=await request.json();
    if(change.revision!==room.revision) return bad('상태가 변경됐어요. 다시 시도해 주세요.',409);
    if(![0.6,0.8,1].includes(change.speed)||typeof change.playing!=='boolean'||!Number.isFinite(change.beat)||change.beat<0||change.beat>=room.bars*4) return bad('재생 설정을 확인해 주세요.');
    Object.assign(room,{speed:change.speed, playing:change.playing, beat:change.beat, at:Date.now()+ (change.playing?1400:0)});
  }
  room.revision++;
  const saved=await store.put(key,JSON.stringify(room),{onlyIf:{etagMatches:record.etag}});
  if(!saved){if(newAsset) await store.delete(newAsset);return bad('동시에 변경됐어요. 다시 시도해 주세요.',409);}
  return json(publicRoom(room));
}
export default {async fetch(request,env) {
  try {return await requestHandler(request,env);} catch(e) {return bad(e instanceof SyntaxError?'입력 형식을 확인해 주세요.':'저장소 연결을 확인해 주세요.',e instanceof SyntaxError?400:503);}
}};

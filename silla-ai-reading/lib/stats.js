'use strict';
/* 접속 통계 — KV 리스트에 fire-and-forget 적재, 동기화 작업이 시트로 옮긴다.
   질문 내용은 절대 받지 않는다. 이름/뒤4자리/구분/카테고리만. */
const KEY = 'sri:stats:events';
function kvEnv(){return{url:process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL||'',token:process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN||''};}
function kstNow(){return new Date(Date.now()+9*3600*1000).toISOString().slice(0,19).replace('T',' ');}
async function logEvent(ev){
  try{
    const {url,token}=kvEnv(); if(!url||!token) return;
    const row=JSON.stringify({t:kstNow(),name:String(ev.name||'').slice(0,40),last4:/^\d{4}$/.test(ev.last4||'')?ev.last4:'',type:ev.type==='리딩'?'리딩':'입장',category:String(ev.category||'').slice(0,60)});
    const p=fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(['RPUSH',KEY,row])}).catch(()=>{});
    await Promise.race([p,new Promise(r=>setTimeout(r,700))]);
  }catch(e){/* 통계 실패가 화면을 막지 않는다 */}
}
module.exports={logEvent,KEY,kvEnv};

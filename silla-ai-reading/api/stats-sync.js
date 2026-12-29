'use strict';
/* 통계 동기화 전용 — AUTH_SECRET 파생 비밀키로만 접근, 큐를 비우며 반환 */
const crypto=require('crypto');
const {KEY,kvEnv}=require('../lib/stats.js');
module.exports=async function handler(req,res){
  const secret=process.env.AUTH_SECRET||'';
  const expect=crypto.createHash('sha256').update(secret+':silla-stats-sync').digest('hex');
  const got=String((req.headers&&req.headers['x-stats-secret'])||'');
  if(!secret||got.length!==expect.length||!crypto.timingSafeEqual(Buffer.from(got),Buffer.from(expect))){res.status(401).json({ok:false});return;}
  const {url,token}=kvEnv(); if(!url||!token){res.status(503).json({ok:false});return;}
  async function kv(cmd){const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd)});const j=await r.json();return j.result;}
  try{
    const items=await kv(['LRANGE',KEY,'0','499'])||[];
    if(items.length) await kv(['LTRIM',KEY,String(items.length),'-1']);
    const events=items.map(s=>{try{return JSON.parse(s);}catch(e){return null;}}).filter(Boolean);
    res.status(200).json({ok:true,events});
  }catch(e){res.status(502).json({ok:false});}
};

import {json,digest,passwordHash,verifyPassword,sameOrigin,getUser,audit,cookie,usernameValid,passwordValid,resolveRole} from "../_lib/auth.js";
export async function onRequestGet({request,env}) {
  try{const user=await getUser(request,env);if(!user)return json({ok:false,authenticated:false},401);
    return json({ok:true,authenticated:true,user:{id:user.id,username:user.username,role:user.role}});
  }catch{return json({ok:false,error:"Unable to verify session."},500);}
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  if(!(request.headers.get("Content-Type")||"").toLowerCase().includes("application/json"))return json({ok:false,error:"JSON required."},415);
  let body;try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  try{
    if(body?.action==="setup"){
      if(!env.VTC_SETUP_SECRET)return json({ok:false,error:"Set VTC_SETUP_SECRET in Cloudflare Pages environment variables first."},503);
      if(typeof body.setupSecret!=="string"||(await digest(body.setupSecret))!==(await digest(env.VTC_SETUP_SECRET)))return json({ok:false,error:"Invalid setup key."},403);
      const username=String(body.username||"").trim().toLowerCase();
      if(!usernameValid(username))return json({ok:false,error:"Username must be 3–32 lowercase letters, numbers, dots, underscores or hyphens."},400);
      if(!passwordValid(body.password))return json({ok:false,error:"Password must be at least 14 characters."},400);
      const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first();
      if(Number(count?.total||0)!==0)return json({ok:false,error:"Initial setup is already completed."},409);
      const id=crypto.randomUUID(),hash=await passwordHash(body.password);
      const result=await env.DB.prepare(`INSERT INTO users(id,username,password_hash,role,is_staff,is_active)
        SELECT ?,?,?,'superadmin',0,1 WHERE NOT EXISTS(SELECT 1 FROM users)`).bind(id,username,hash).run();
      if(!result.meta?.changes)return json({ok:false,error:"Initial setup has already been completed."},409);
      await audit(env,id,"initial_superadmin_created","user",id,{username});
      return json({ok:true,message:"Super Admin account created. You can now sign in."},201);
    }
    if(body?.action==="login"){
      const username=String(body.username||"").trim().toLowerCase(),password=typeof body.password==="string"?body.password:"";
      if(!username||!password||password.length>128)return json({ok:false,error:"Invalid username or password."},400);
      const user=await env.DB.prepare("SELECT id,username,password_hash,role,is_staff,is_active FROM users WHERE username=? LIMIT 1").bind(username).first();
      const role=resolveRole(user);
      if(!user||Number(user.is_active)!==1||!role||!(await verifyPassword(password,user.password_hash)))
        return json({ok:false,error:"Invalid username or password."},401);
      const bytes=crypto.getRandomValues(new Uint8Array(32)),token=btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
      const sid=crypto.randomUUID(),expires=new Date(Date.now()+12*60*60*1000).toISOString();
      await env.DB.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at,last_seen_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)")
        .bind(sid,user.id,await digest(token),expires).run();
      await audit(env,user.id,"login","session",sid,{username});
      return json({ok:true,user:{id:user.id,username:user.username,role}},200,{"Set-Cookie":cookie(token,43200)});
    }
    if(body?.action==="logout"){
      const token=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("__Host-vtcbooth_session="))?.split("=").slice(1).join("=");
      if(token){const s=await env.DB.prepare("SELECT id,user_id FROM sessions WHERE token_hash=?").bind(await digest(token)).first();
        if(s){await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(s.id).run();await audit(env,s.user_id,"logout","session",s.id);}}
      return json({ok:true},200,{"Set-Cookie":cookie("",0)});
    }
    return json({ok:false,error:"Unsupported action."},400);
  }catch(e){console.error("auth",e);return json({ok:false,error:"Authentication service error."},500);}
}

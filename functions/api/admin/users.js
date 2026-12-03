import {json,getUser,isSuper,audit,sameOrigin,usernameValid,passwordValid,passwordHash} from "../../_lib/auth.js";
export async function onRequestGet({request,env}) {
  const actor=await getUser(request,env);if(!actor)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(actor))return json({ok:false,error:"Super Admin permission required."},403);
  const rows=await env.DB.prepare("SELECT id,username,role,is_active,created_at,updated_at FROM users ORDER BY created_at").all();
  return json({ok:true,users:rows.results||[]});
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const actor=await getUser(request,env);if(!actor)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(actor))return json({ok:false,error:"Super Admin permission required."},403);
  let body;try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  const username=String(body.username||"").trim().toLowerCase();
  if(!usernameValid(username))return json({ok:false,error:"Username must be 3–32 lowercase letters, numbers, dots, underscores or hyphens."},400);
  if(!passwordValid(body.password))return json({ok:false,error:"Temporary password must be at least 14 characters."},400);
  const id=crypto.randomUUID(),hash=await passwordHash(body.password);
  try{await env.DB.prepare("INSERT INTO users(id,username,password_hash,role,is_active) VALUES(?,?,?,'admin',1)").bind(id,username,hash).run();
    await audit(env,actor.id,"admin_created","user",id,{username});return json({ok:true,user:{id,username,role:"admin",is_active:1}},201);
  }catch{return json({ok:false,error:"Could not create account. Username may already exist."},409);}
}
export async function onRequestPatch({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const actor=await getUser(request,env);if(!actor)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(actor))return json({ok:false,error:"Super Admin permission required."},403);
  let body;try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  if(!body.id||body.id===actor.id)return json({ok:false,error:"Cannot change your own account status."},400);
  const target=await env.DB.prepare("SELECT id,role FROM users WHERE id=?").bind(body.id).first();
  if(!target||target.role==="superadmin")return json({ok:false,error:"Account not found or protected."},404);
  const active=body.is_active?1:0;
  await env.DB.prepare("UPDATE users SET is_active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(active,body.id).run();
  if(!active)await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(body.id).run();
  await audit(env,actor.id,active?"admin_activated":"admin_deactivated","user",body.id);
  return json({ok:true});
}

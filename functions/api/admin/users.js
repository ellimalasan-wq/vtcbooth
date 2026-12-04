import {json,getUser,isSuper,audit,sameOrigin,usernameValid,passwordValid,passwordHash,resolveRole} from "../../_lib/auth.js";
export async function onRequestGet({request,env}) {
  const actor=await getUser(request,env);if(!actor)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(actor))return json({ok:false,error:"Super Admin permission required."},403);
  try{
    const rows=await env.DB.prepare(`SELECT id,username,
      CASE WHEN role='admin' AND is_staff=1 THEN 'staff' ELSE role END AS role,
      is_active,created_at,updated_at FROM users ORDER BY created_at`).all();
    return json({ok:true,users:rows.results||[]});
  }catch(error){console.error("admin users GET",error);return json({ok:false,error:"Unable to load users."},500);}
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const actor=await getUser(request,env);if(!actor)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(actor))return json({ok:false,error:"Super Admin permission required."},403);
  let body;try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false,error:"Invalid request."},400);
  const role=body.role===undefined?"admin":body.role;
  if(role!=="admin"&&role!=="staff")return json({ok:false,error:"Account role must be admin or staff."},400);
  const username=String(body.username||"").trim().toLowerCase();
  if(!usernameValid(username))return json({ok:false,error:"Username must be 3–32 lowercase letters, numbers, dots, underscores or hyphens."},400);
  if(!passwordValid(body.password))return json({ok:false,error:"Temporary password must be at least 14 characters."},400);
  const id=crypto.randomUUID(),hash=await passwordHash(body.password);
  const isStaff=role==="staff"?1:0;
  try{await env.DB.prepare("INSERT INTO users(id,username,password_hash,role,is_staff,is_active) VALUES(?,?,?,'admin',?,1)").bind(id,username,hash,isStaff).run();
    await audit(env,actor.id,role+"_created","user",id,{username});
    return json({ok:true,user:{id,username,role,is_active:1}},201);
  }catch(error){
    if(String(error?.message||"").includes("UNIQUE constraint failed"))
      return json({ok:false,error:"Could not create account. Username may already exist."},409);
    console.error("admin users POST",error);return json({ok:false,error:"Unable to create account."},500);
  }
}
export async function onRequestPatch({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const actor=await getUser(request,env);if(!actor)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(actor))return json({ok:false,error:"Super Admin permission required."},403);
  let body;try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  if(!body||typeof body!=="object"||Array.isArray(body)||typeof body.id!=="string")
    return json({ok:false,error:"A valid account ID is required."},400);
  if(body.id===actor.id)return json({ok:false,error:"Cannot change your own account status."},400);
  if(typeof body.is_active!=="boolean"&&body.is_active!==0&&body.is_active!==1)
    return json({ok:false,error:"is_active must be a boolean."},400);
  const active=body.is_active===true||body.is_active===1?1:0;
  try{
    const target=await env.DB.prepare("SELECT id,role,is_staff FROM users WHERE id=?").bind(body.id).first();
    const targetRole=resolveRole(target);
    if(!target||!["admin","staff"].includes(targetRole))return json({ok:false,error:"Account not found or protected."},404);
    await env.DB.prepare("UPDATE users SET is_active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(active,body.id).run();
    if(!active)await env.DB.prepare("UPDATE sessions SET expires_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(body.id).run();
    await audit(env,actor.id,targetRole+(active?"_activated":"_deactivated"),"user",body.id);
    return json({ok:true});
  }catch(error){console.error("admin users PATCH",error);return json({ok:false,error:"Unable to update account status."},500);}
}

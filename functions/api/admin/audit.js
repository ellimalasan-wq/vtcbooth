import {json,getUser,isSuper} from "../../_lib/auth.js";
export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);if(!user)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(user))return json({ok:false,error:"Super Admin permission required."},403);
  try{
    const rows=await env.DB.prepare(`SELECT a.id,a.actor_user_id,a.action,a.entity_type,a.entity_id,a.details_json,a.created_at,u.username
      FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.created_at DESC LIMIT 300`).all();
    return json({ok:true,logs:rows.results||[]});
  }catch(error){console.error("admin audit GET",error);return json({ok:false,error:"Unable to load audit logs."},500);}
}

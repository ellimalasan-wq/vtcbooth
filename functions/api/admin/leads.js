import {json,getUser,isSuper,canViewLeads,audit,sameOrigin} from "../../_lib/auth.js";
export async function onRequestGet({request,env}) {
  try{const user=await getUser(request,env);if(!user)return json({ok:false,error:"Sign-in required."},401);
    if(!canViewLeads(user))return json({ok:false,error:"Lead Bank permission required."},403);
    const limit=Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit")||500),1),1000);
    const rows=await env.DB.prepare(`SELECT id,ts,name,facility,mobile,email,category,product,
      model_name_snapshot,model_price_cents_snapshot,volume,notes,priority,event,source
      FROM leads ORDER BY ts DESC LIMIT ?`).bind(limit).all();
    return json({ok:true,leads:rows.results||[]});
  }catch(e){console.error(e);return json({ok:false,error:"Unable to load leads."},500);}
}
export async function onRequestDelete({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const user=await getUser(request,env);if(!user)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(user))return json({ok:false,error:"Super Admin permission required."},403);
  const id=new URL(request.url).searchParams.get("id");if(!id)return json({ok:false,error:"Lead ID required."},400);
  const result=await env.DB.prepare("DELETE FROM leads WHERE id=?").bind(id).run();
  if(result.meta?.changes)await audit(env,user.id,"lead_deleted","lead",id);
  return json({ok:true,deleted:!!result.meta?.changes});
}

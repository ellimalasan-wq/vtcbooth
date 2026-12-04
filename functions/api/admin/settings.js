import {json,getUser,isStaff,audit,sameOrigin} from "../../_lib/auth.js";

function validBoothUrl(value) {
  if(typeof value!=="string"||!value.trim()||value.trim().length>500)return null;
  try {
    const url=new URL(value.trim());
    const localHttp=url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname);
    if((url.protocol!=="https:"&&!localHttp)||url.username||url.password||url.search||url.hash)return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);
  if(!user)return json({ok:false,error:"Sign-in required."},401);
  if(!isStaff(user))return json({ok:false,error:"Staff permission required."},403);
  try {
    const setting=await env.DB.prepare("SELECT value FROM app_settings WHERE key='booth_url'").first();
    return json({ok:true,settings:{booth_url:setting?.value||null}});
  } catch(error) {
    console.error("admin settings GET",error);
    return json({ok:false,error:"Unable to load settings."},500);
  }
}

export async function onRequestPatch({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const user=await getUser(request,env);
  if(!user)return json({ok:false,error:"Sign-in required."},401);
  if(!isStaff(user))return json({ok:false,error:"Staff permission required."},403);
  let body;
  try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false,error:"Invalid request."},400);
  const boothUrl=validBoothUrl(body.booth_url);
  if(!boothUrl)return json({ok:false,error:"Enter a valid HTTPS booth URL without query parameters or credentials."},400);
  try {
    await env.DB.prepare(`INSERT INTO app_settings(key,value,updated_by,updated_at)
      VALUES('booth_url',?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,
      updated_at=CURRENT_TIMESTAMP`).bind(boothUrl,user.id).run();
    const url=new URL(boothUrl);
    await audit(env,user.id,"booth_url_updated","setting","booth_url",{hostname:url.hostname,pathname:url.pathname});
    return json({ok:true,settings:{booth_url:boothUrl}});
  } catch(error) {
    console.error("admin settings PATCH",error);
    return json({ok:false,error:"Unable to save booth link."},500);
  }
}

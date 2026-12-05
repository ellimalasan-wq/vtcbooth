import {json,getUser,isStaff,auditStatement,sameOrigin} from "../../_lib/auth.js";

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

function validPrivacyNoticeUrl(value) {
  if(typeof value!=="string"||value.trim().length>500)return null;
  const text=value.trim();
  if(!text)return "";
  try {
    const url=new URL(text);
    const localHttp=url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname);
    if((url.protocol!=="https:"&&!localHttp)||url.username||url.password||url.search||url.hash)return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function readSettings(env) {
  const [booth,privacy]=await Promise.all([
    env.DB.prepare("SELECT value FROM app_settings WHERE key='booth_url'").first(),
    env.DB.prepare("SELECT value FROM app_settings WHERE key='privacy_notice_url'").first(),
  ]);
  return {booth_url:booth?.value||null,privacy_notice_url:privacy?.value||null};
}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);
  if(!user)return json({ok:false,error:"Sign-in required."},401);
  if(!isStaff(user))return json({ok:false,error:"Staff permission required."},403);
  try {
    return json({ok:true,settings:await readSettings(env)});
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
  const hasBoothUrl=Object.prototype.hasOwnProperty.call(body,"booth_url");
  const hasPrivacyUrl=Object.prototype.hasOwnProperty.call(body,"privacy_notice_url");
  if(!hasBoothUrl&&!hasPrivacyUrl)return json({ok:false,error:"Provide a setting to update."},400);
  const boothUrl=hasBoothUrl?validBoothUrl(body.booth_url):null;
  if(hasBoothUrl&&!boothUrl)
    return json({ok:false,error:"Enter a valid HTTPS booth URL without query parameters or credentials."},400);
  const privacyNoticeUrl=hasPrivacyUrl?validPrivacyNoticeUrl(body.privacy_notice_url):null;
  if(hasPrivacyUrl&&privacyNoticeUrl===null)
    return json({ok:false,error:"Enter a valid HTTPS Privacy Notice URL without query parameters or credentials."},400);
  try {
    const statements=[];
    if(hasBoothUrl) {
      statements.push(
        env.DB.prepare(`INSERT INTO app_settings(key,value,updated_by,updated_at)
          VALUES('booth_url',?,?,CURRENT_TIMESTAMP)
          ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,
          updated_at=CURRENT_TIMESTAMP`).bind(boothUrl,user.id)
      );
      const url=new URL(boothUrl);
      statements.push(auditStatement(env,user.id,"booth_url_updated","setting","booth_url",{
        hostname:url.hostname,pathname:url.pathname
      }));
    }
    if(hasPrivacyUrl) {
      statements.push(
        env.DB.prepare(`INSERT INTO app_settings(key,value,updated_by,updated_at)
          VALUES('privacy_notice_url',?,?,CURRENT_TIMESTAMP)
          ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,
          updated_at=CURRENT_TIMESTAMP`).bind(privacyNoticeUrl,user.id)
      );
      const url=privacyNoticeUrl?new URL(privacyNoticeUrl):null;
      statements.push(auditStatement(env,user.id,"privacy_notice_url_updated","setting",
        "privacy_notice_url",url?{hostname:url.hostname,pathname:url.pathname}:{cleared:true}));
    }
    await env.DB.batch(statements);
    return json({ok:true,settings:await readSettings(env)});
  } catch(error) {
    console.error("admin settings PATCH",error);
    return json({ok:false,error:"Unable to save settings."},500);
  }
}

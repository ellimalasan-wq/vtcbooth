import {json} from "../_lib/auth.js";

export async function onRequestGet({env}) {
  try {
    const setting=await env.DB.prepare("SELECT value FROM app_settings WHERE key='privacy_notice_url'").first();
    return json({ok:true,settings:{privacy_notice_url:setting?.value||null}});
  } catch(error) {
    console.error("public settings GET",error);
    return json({ok:false,error:"Unable to load public settings."},500);
  }
}

const COOKIE = "__Host-vtcbooth_session";
const ITERATIONS = 100000;
export function json(data,status=200,headers={}) {
  return new Response(JSON.stringify(data),{status,headers:{
    "Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff",...headers}});
}
function cookies(header="") {
  const out={}; for(const part of header.split(";")){const i=part.indexOf("=");if(i>0)out[part.slice(0,i).trim()]=part.slice(i+1).trim();} return out;
}
export async function digest(value) {
  const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export async function passwordHash(password) {
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:ITERATIONS},key,256);
  return `pbkdf2_sha256$${ITERATIONS}$${b64(salt)}$${b64(bits)}`;
}
export async function verifyPassword(password,stored) {
  try{
    const [scheme,rounds,saltText,expectedText]=stored.split("$"),iterations=Number(rounds);
    if(scheme!=="pbkdf2_sha256"||!Number.isInteger(iterations)||iterations<100000||iterations>100000)return false;
    const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
    const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:unb64(saltText),iterations},key,256);
    const a=new Uint8Array(bits),b=unb64(expectedText);if(a.length!==b.length)return false;
    let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
  }catch{return false;}
}
export function resolveRole(user) {
  const isStaff=Number(user?.is_staff);
  if(user?.role==="admin")return isStaff===1?"staff":isStaff===0?"admin":null;
  if(user?.role==="superadmin")return isStaff===0?"superadmin":null;
  return null;
}
export function sameOrigin(request) {
  const origin=request.headers.get("Origin");if(!origin)return true;
  try{return new URL(origin).origin===new URL(request.url).origin;}catch{return false;}
}
export async function getUser(request,env) {
  const token=cookies(request.headers.get("Cookie")||"")[COOKIE];if(!token)return null;
  const row=await env.DB.prepare(`SELECT u.id,u.username,u.role,u.is_staff,s.id AS session_id
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>? AND u.is_active=1 LIMIT 1`)
    .bind(await digest(token),new Date().toISOString()).first();
  if(!row)return null;
  const role=resolveRole(row);if(!role)return null;
  await env.DB.prepare("UPDATE sessions SET last_seen_at=CURRENT_TIMESTAMP WHERE id=?").bind(row.session_id).run();
  return {id:row.id,username:row.username,role,sessionId:row.session_id};
}
export function auditStatement(env,actor,action,type,entityId=null,details={}) {
  return env.DB.prepare(`INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?)`)
    .bind(actor||null,action,type,entityId,JSON.stringify(details));
}
export async function audit(env,actor,action,type,entityId=null,details={}) {
  await auditStatement(env,actor,action,type,entityId,details).run();
}
export const isSuper=u=>u?.role==="superadmin";
export const isStaff=u=>u?.role==="admin"||u?.role==="superadmin";
export const canViewLeads=u=>["admin","superadmin","staff"].includes(u?.role);
export const cookie=(token,maxAge)=>`${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
export const usernameValid=s=>typeof s==="string"&&/^[a-z0-9._-]{3,32}$/.test(s);
export const passwordValid=s=>typeof s==="string"&&s.length>=14&&s.length<=128;

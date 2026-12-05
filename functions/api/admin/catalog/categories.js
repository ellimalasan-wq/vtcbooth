import {json,getUser,isStaff,isSuper,audit,auditStatement,sameOrigin} from "../../../_lib/auth.js";

const nameValue=value=>typeof value==="string"&&value.trim().length>0&&value.trim().length<=120
  ?value.trim():null;
const orderValue=value=>Number.isInteger(value)&&value>=0&&value<=1000000?value:null;
const activeValue=value=>value===true||value===1?1:value===false||value===0?0:null;
const validId=value=>typeof value==="string"&&value.length>0&&value.length<=64;

async function actorFor(request,env) {
  const actor=await getUser(request,env);
  if(!actor)return {response:json({ok:false,error:"Sign-in required."},401)};
  if(!isStaff(actor))return {response:json({ok:false,error:"Staff permission required."},403)};
  return {actor};
}

export async function onRequestGet({request,env}) {
  const auth=await actorFor(request,env);
  if(auth.response)return auth.response;
  try {
    const rows=await env.DB.prepare(`SELECT id,name,solution_type,is_active,sort_order,created_at,updated_at
      FROM product_categories ORDER BY sort_order,name`).all();
    return json({ok:true,categories:rows.results||[]});
  } catch(error) {
    console.error("admin categories GET",error);
    return json({ok:false,error:"Unable to load categories."},500);
  }
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const auth=await actorFor(request,env);
  if(auth.response)return auth.response;
  let body;
  try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false,error:"Invalid request."},400);
  if(Object.prototype.hasOwnProperty.call(body,"is_active")&&!isSuper(auth.actor))
    return json({ok:false,error:"Super Admin permission required."},403);
  const name=nameValue(body.name);
  const solutionType=body.solution_type===undefined?"equipment":body.solution_type;
  const sortOrder=body.sort_order===undefined?0:orderValue(body.sort_order);
  const requestedActive=body.is_active===undefined?1:activeValue(body.is_active);
  const active=isSuper(auth.actor)?requestedActive:1;
  if(!name)return json({ok:false,error:"Category name is required and must be 120 characters or fewer."},400);
  if(solutionType!=="equipment"&&solutionType!=="consumables")
    return json({ok:false,error:"Choose Equipment or Consumables."},400);
  if(sortOrder===null)return json({ok:false,error:"Sort order must be a non-negative integer."},400);
  if(requestedActive===null)return json({ok:false,error:"is_active must be a boolean."},400);
  const id=crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO product_categories(id,name,solution_type,is_active,sort_order)
        VALUES(?,?,?,?,?)`).bind(id,name,solutionType,active,sortOrder),
      auditStatement(env,auth.actor.id,"category_created","product_category",id,{
        name,solution_type:solutionType,is_active:active,sort_order:sortOrder
      })
    ]);
    return json({ok:true,category:{id,name,solution_type:solutionType,is_active:active,sort_order:sortOrder}},201);
  } catch(error) {
    if(String(error?.message||"").includes("UNIQUE constraint failed"))
      return json({ok:false,error:"A category with that name already exists."},409);
    console.error("admin categories POST",error);
    return json({ok:false,error:"Unable to create category."},500);
  }
}

export async function onRequestPatch({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const auth=await actorFor(request,env);
  if(auth.response)return auth.response;
  let body;
  try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON."},400);}
  if(!body||typeof body!=="object"||Array.isArray(body))
    return json({ok:false,error:"Invalid request."},400);
  if(Object.prototype.hasOwnProperty.call(body,"is_active")&&!isSuper(auth.actor))
    return json({ok:false,error:"Super Admin permission required."},403);
  if(!validId(body.id))return json({ok:false,error:"A valid category ID is required."},400);
  const changes=[];
  const values=[];
  const details={};
  if(Object.prototype.hasOwnProperty.call(body,"name")) {
    const name=nameValue(body.name);
    if(!name)return json({ok:false,error:"Category name is required and must be 120 characters or fewer."},400);
    changes.push("name=?");values.push(name);details.name=name;
  }
  if(Object.prototype.hasOwnProperty.call(body,"solution_type")) {
    const solutionType=body.solution_type;
    if(solutionType!=="equipment"&&solutionType!=="consumables")
      return json({ok:false,error:"Choose Equipment or Consumables."},400);
    let category;
    try {
      category=await env.DB.prepare("SELECT id,solution_type FROM product_categories WHERE id=?")
        .bind(body.id).first();
    } catch(error) {
      console.error("admin categories type lookup",error);
      return json({ok:false,error:"Unable to validate category type."},500);
    }
    if(!category)return json({ok:false,error:"Category not found."},404);
    if(category.solution_type!==solutionType) {
      let products;
      try {
        products=await env.DB.prepare("SELECT COUNT(*) AS count FROM products WHERE category_id=?")
          .bind(body.id).first();
      } catch(error) {
        console.error("admin categories product lookup",error);
        return json({ok:false,error:"Unable to validate category products."},500);
      }
      if(Number(products?.count)>0)
        return json({ok:false,error:"Move or remove this category's products before changing its solution type."},409);
    }
    changes.push("solution_type=?");values.push(solutionType);details.solution_type=solutionType;
  }
  if(Object.prototype.hasOwnProperty.call(body,"is_active")) {
    const active=activeValue(body.is_active);
    if(active===null)return json({ok:false,error:"is_active must be a boolean."},400);
    changes.push("is_active=?");values.push(active);details.is_active=active;
  }
  if(Object.prototype.hasOwnProperty.call(body,"sort_order")) {
    const sortOrder=orderValue(body.sort_order);
    if(sortOrder===null)return json({ok:false,error:"Sort order must be a non-negative integer."},400);
    changes.push("sort_order=?");values.push(sortOrder);details.sort_order=sortOrder;
  }
  if(!changes.length)return json({ok:false,error:"No category changes were provided."},400);
  changes.push("updated_at=CURRENT_TIMESTAMP");
  values.push(body.id);
  try {
    const result=await env.DB.prepare(`UPDATE product_categories SET ${changes.join(",")}
      WHERE id=?`).bind(...values).run();
    if(!result.meta?.changes)return json({ok:false,error:"Category not found."},404);
    await audit(env,auth.actor.id,"category_updated","product_category",body.id,details);
    return json({ok:true});
  } catch(error) {
    if(String(error?.message||"").includes("UNIQUE constraint failed"))
      return json({ok:false,error:"A category with that name already exists."},409);
    console.error("admin categories PATCH",error);
    return json({ok:false,error:"Unable to update category."},500);
  }
}

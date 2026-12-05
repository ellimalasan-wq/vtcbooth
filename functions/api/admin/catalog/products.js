import {json,getUser,isStaff,isSuper,audit,auditStatement,sameOrigin} from "../../../_lib/auth.js";

const nameValue=value=>typeof value==="string"&&value.trim().length>0&&value.trim().length<=180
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
    const rows=await env.DB.prepare(`SELECT p.id,p.category_id,c.name AS category_name,
      p.solution_type,p.name,
      p.is_active,p.sort_order,p.created_at,p.updated_at
      FROM products p JOIN product_categories c ON c.id=p.category_id
      ORDER BY c.sort_order,c.name,p.sort_order,p.name`).all();
    return json({ok:true,products:rows.results||[]});
  } catch(error) {
    console.error("admin products GET",error);
    return json({ok:false,error:"Unable to load products."},500);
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
  const name=nameValue(body.name),categoryId=body.category_id;
  const sortOrder=body.sort_order===undefined?0:orderValue(body.sort_order);
  const requestedActive=body.is_active===undefined?1:activeValue(body.is_active);
  const active=isSuper(auth.actor)?requestedActive:1;
  if(!name)return json({ok:false,error:"Product name is required and must be 180 characters or fewer."},400);
  if(!validId(categoryId))return json({ok:false,error:"A valid category is required."},400);
  if(sortOrder===null)return json({ok:false,error:"Sort order must be a non-negative integer."},400);
  if(requestedActive===null)return json({ok:false,error:"is_active must be a boolean."},400);
  try {
    const category=await env.DB.prepare("SELECT id,is_active,solution_type FROM product_categories WHERE id=?").bind(categoryId).first();
    if(!category)return json({ok:false,error:"Category not found."},404);
    if(Number(category.is_active)!==1)
      return json({ok:false,error:"Products can only be created in active categories."},400);
    if(body.solution_type!==undefined&&body.solution_type!==category.solution_type)
      return json({ok:false,error:"Product type must match its category."},400);
    const id=crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO products(id,category_id,solution_type,name,is_active,sort_order)
        VALUES(?,?,?,?,?,?)`).bind(id,categoryId,category.solution_type,name,active,sortOrder),
      auditStatement(env,auth.actor.id,"product_created","product",id,{
        name,category_id:categoryId,solution_type:category.solution_type,
        is_active:active,sort_order:sortOrder
      })
    ]);
    return json({ok:true,product:{id,category_id:categoryId,solution_type:category.solution_type,
      name,is_active:active,sort_order:sortOrder}},201);
  } catch(error) {
    if(String(error?.message||"").includes("UNIQUE constraint failed"))
      return json({ok:false,error:"A product with that name already exists in this category."},409);
    console.error("admin products POST",error);
    return json({ok:false,error:"Unable to create product."},500);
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
  if(!validId(body.id))return json({ok:false,error:"A valid product ID is required."},400);
  const changes=[],values=[],details={};
  let targetSolutionType=null;
  if(Object.prototype.hasOwnProperty.call(body,"category_id")) {
    if(!validId(body.category_id))return json({ok:false,error:"A valid category is required."},400);
    let category;
    try{category=await env.DB.prepare("SELECT id,is_active,solution_type FROM product_categories WHERE id=?").bind(body.category_id).first();}
    catch(error){console.error("admin products category lookup",error);return json({ok:false,error:"Unable to validate category."},500);}
    if(!category)return json({ok:false,error:"Category not found."},404);
    if(body.solution_type!==undefined&&body.solution_type!==category.solution_type)
      return json({ok:false,error:"Product type must match its category."},400);
    if(Number(category.is_active)!==1) {
      let product;
      try{product=await env.DB.prepare("SELECT category_id FROM products WHERE id=?").bind(body.id).first();}
      catch(error){console.error("admin products category assignment lookup",error);return json({ok:false,error:"Unable to validate product category."},500);}
      if(!product)return json({ok:false,error:"Product not found."},404);
      if(product.category_id!==body.category_id)
        return json({ok:false,error:"Products can only be moved to active categories."},400);
    }
    if(category.solution_type==="consumables") {
      let models;
      try {
        models=await env.DB.prepare("SELECT COUNT(*) AS count FROM product_models WHERE product_id=?")
          .bind(body.id).first();
      } catch(error) {
        console.error("admin products model lookup",error);
        return json({ok:false,error:"Unable to validate product models."},500);
      }
      if(Number(models?.count)>0)
        return json({ok:false,error:"Products with models cannot be moved to Consumables."},409);
    }
    targetSolutionType=category.solution_type;
    changes.push("category_id=?");values.push(body.category_id);details.category_id=body.category_id;
  } else if(Object.prototype.hasOwnProperty.call(body,"solution_type")) {
    return json({ok:false,error:"Choose a category to change a product's solution type."},400);
  }
  if(Object.prototype.hasOwnProperty.call(body,"name")) {
    const name=nameValue(body.name);
    if(!name)return json({ok:false,error:"Product name is required and must be 180 characters or fewer."},400);
    changes.push("name=?");values.push(name);details.name=name;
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
  if(!changes.length)return json({ok:false,error:"No product changes were provided."},400);
  if(targetSolutionType!==null) {
    changes.push("solution_type=?");values.push(targetSolutionType);
    details.solution_type=targetSolutionType;
  }
  changes.push("updated_at=CURRENT_TIMESTAMP");values.push(body.id);
  try {
    const result=await env.DB.prepare(`UPDATE products SET ${changes.join(",")}
      WHERE id=?`).bind(...values).run();
    if(!result.meta?.changes)return json({ok:false,error:"Product not found."},404);
    await audit(env,auth.actor.id,"product_updated","product",body.id,details);
    return json({ok:true});
  } catch(error) {
    if(String(error?.message||"").includes("UNIQUE constraint failed"))
      return json({ok:false,error:"A product with that name already exists in this category."},409);
    console.error("admin products PATCH",error);
    return json({ok:false,error:"Unable to update product."},500);
  }
}

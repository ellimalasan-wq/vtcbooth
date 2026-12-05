import {json,getUser,isStaff,isSuper,audit,auditStatement,sameOrigin} from "../../../_lib/auth.js";

const validId=value=>typeof value==="string"&&value.length>0&&value.length<=64;
const nameValue=value=>typeof value==="string"&&value.trim().length>0&&value.trim().length<=180
  ?value.trim():null;
const orderValue=value=>Number.isInteger(value)&&value>=0&&value<=1000000?value:null;
const activeValue=value=>value===true||value===1?1:value===false||value===0?0:null;
const optionalText=(value,maxLength)=>{
  if(value===undefined||value===null)return {value:null,valid:true};
  if(typeof value!=="string")return {value:null,valid:false};
  const text=value.trim();
  return text.length<=maxLength?{value:text||null,valid:true}:{value:null,valid:false};
};

async function actorFor(request,env) {
  const actor=await getUser(request,env);
  if(!actor)return {response:json({ok:false,error:"Sign-in required."},401)};
  if(!isStaff(actor))return {response:json({ok:false,error:"Staff permission required."},403)};
  return {actor};
}

async function readBody(request) {
  try {
    const body=await request.json();
    return body&&typeof body==="object"&&!Array.isArray(body)
      ?{body}:{response:json({ok:false,error:"Invalid request."},400)};
  } catch {
    return {response:json({ok:false,error:"Invalid JSON."},400)};
  }
}

export async function onRequestGet({request,env}) {
  const auth=await actorFor(request,env);
  if(auth.response)return auth.response;
  try {
    const rows=await env.DB.prepare(`SELECT m.id,m.product_id,p.name AS product_name,
      p.is_active AS product_is_active,p.solution_type,
      c.name AS category_name,c.is_active AS category_is_active,
      m.model_name,m.model_code,m.description,m.price_cents,m.sort_order,m.is_active,
      m.created_at,m.updated_at
      FROM product_models m
      JOIN products p ON p.id=m.product_id
      JOIN product_categories c ON c.id=p.category_id
      WHERE p.solution_type='equipment' AND c.solution_type='equipment'
      ORDER BY c.sort_order,c.name,p.sort_order,p.name,m.sort_order,m.model_name`).all();
    return json({ok:true,models:rows.results||[]});
  } catch(error) {
    console.error("admin models GET",error);
    return json({ok:false,error:"Unable to load product models."},500);
  }
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const auth=await actorFor(request,env);
  if(auth.response)return auth.response;
  const parsed=await readBody(request);
  if(parsed.response)return parsed.response;
  const body=parsed.body;

  const productId=body.product_id;
  const modelName=nameValue(body.model_name);
  const modelCode=optionalText(body.model_code,80);
  const description=optionalText(body.description,1000);
  const priceCents=body.price_cents;
  const sortOrder=body.sort_order===undefined?0:orderValue(body.sort_order);
  if(Object.prototype.hasOwnProperty.call(body,"is_active")&&!isSuper(auth.actor))
    return json({ok:false,error:"Super Admin permission required."},403);
  const requestedActive=body.is_active===undefined?1:activeValue(body.is_active);
  const active=isSuper(auth.actor)?requestedActive:1;
  if(!validId(productId))return json({ok:false,error:"A valid product is required."},400);
  if(!modelName)return json({ok:false,error:"Model name is required and must be 180 characters or fewer."},400);
  if(!modelCode.valid)return json({ok:false,error:"Model code must be 80 characters or fewer."},400);
  if(!description.valid)return json({ok:false,error:"Description must be 1000 characters or fewer."},400);
  if(!Number.isSafeInteger(priceCents)||priceCents<0)
    return json({ok:false,error:"Price must be a non-negative integer number of cents."},400);
  if(sortOrder===null)return json({ok:false,error:"Sort order must be a non-negative integer."},400);
  if(requestedActive===null)return json({ok:false,error:"is_active must be a boolean."},400);

  try {
    const product=await env.DB.prepare(`SELECT p.id FROM products p
      JOIN product_categories c ON c.id=p.category_id
      WHERE p.id=? AND p.is_active=1 AND c.is_active=1
        AND p.solution_type='equipment' AND c.solution_type='equipment'`).bind(productId).first();
    if(!product)return json({ok:false,error:"Models can only be created under active products and categories."},400);
    const id=crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO product_models(
        id,product_id,model_name,model_code,description,price_cents,is_active,sort_order
      ) VALUES(?,?,?,?,?,?,?,?)`)
        .bind(id,productId,modelName,modelCode.value,description.value,priceCents,active,sortOrder),
      auditStatement(env,auth.actor.id,"product_model_created","product_model",id,{
        product_id:productId,model_name:modelName,price_cents:priceCents,
        sort_order:sortOrder,is_active:active
      })
    ]);
    return json({ok:true,model:{
      id,product_id:productId,model_name:modelName,model_code:modelCode.value,
      description:description.value,price_cents:priceCents,is_active:active,sort_order:sortOrder
    }},201);
  } catch(error) {
    if(String(error?.message||"").includes("UNIQUE constraint failed"))
      return json({ok:false,error:"A model with that name already exists for this product."},409);
    console.error("admin models POST",error);
    return json({ok:false,error:"Unable to create product model."},500);
  }
}

export async function onRequestPatch({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const auth=await actorFor(request,env);
  if(auth.response)return auth.response;
  const parsed=await readBody(request);
  if(parsed.response)return parsed.response;
  const body=parsed.body;
  if(Object.prototype.hasOwnProperty.call(body,"is_active")&&!isSuper(auth.actor))
    return json({ok:false,error:"Super Admin permission required."},403);
  if(!validId(body.id))return json({ok:false,error:"A valid model ID is required."},400);

  const changes=[],values=[],details={};
  if(Object.prototype.hasOwnProperty.call(body,"model_name")) {
    const modelName=nameValue(body.model_name);
    if(!modelName)return json({ok:false,error:"Model name is required and must be 180 characters or fewer."},400);
    changes.push("model_name=?");values.push(modelName);details.model_name=modelName;
  }
  if(Object.prototype.hasOwnProperty.call(body,"model_code")) {
    const modelCode=optionalText(body.model_code,80);
    if(!modelCode.valid)return json({ok:false,error:"Model code must be 80 characters or fewer."},400);
    changes.push("model_code=?");values.push(modelCode.value);details.model_code=modelCode.value;
  }
  if(Object.prototype.hasOwnProperty.call(body,"description")) {
    const description=optionalText(body.description,1000);
    if(!description.valid)return json({ok:false,error:"Description must be 1000 characters or fewer."},400);
    changes.push("description=?");values.push(description.value);details.description=description.value;
  }
  if(Object.prototype.hasOwnProperty.call(body,"price_cents")) {
    if(!Number.isSafeInteger(body.price_cents)||body.price_cents<0)
      return json({ok:false,error:"Price must be a non-negative integer number of cents."},400);
    changes.push("price_cents=?");values.push(body.price_cents);details.price_cents=body.price_cents;
  }
  if(Object.prototype.hasOwnProperty.call(body,"sort_order")) {
    const sortOrder=orderValue(body.sort_order);
    if(sortOrder===null)return json({ok:false,error:"Sort order must be a non-negative integer."},400);
    changes.push("sort_order=?");values.push(sortOrder);details.sort_order=sortOrder;
  }
  if(Object.prototype.hasOwnProperty.call(body,"is_active")) {
    const active=activeValue(body.is_active);
    if(active===null)return json({ok:false,error:"is_active must be a boolean."},400);
    if(active===1) {
      try {
        const product=await env.DB.prepare(`SELECT p.id FROM product_models m
          JOIN products p ON p.id=m.product_id
          JOIN product_categories c ON c.id=p.category_id
          WHERE m.id=? AND p.is_active=1 AND c.is_active=1
            AND p.solution_type='equipment' AND c.solution_type='equipment'`)
          .bind(body.id).first();
        if(!product)return json({ok:false,error:"Models can only be activated under active products and categories."},400);
      } catch(error) {
        console.error("admin models product lookup",error);
        return json({ok:false,error:"Unable to validate the model's product."},500);
      }
    }
    changes.push("is_active=?");values.push(active);details.is_active=active;
  }
  if(!changes.length)return json({ok:false,error:"No model changes were provided."},400);
  changes.push("updated_at=CURRENT_TIMESTAMP");
  values.push(body.id);
  try {
    const result=await env.DB.prepare(`UPDATE product_models SET ${changes.join(",")}
      WHERE id=?`).bind(...values).run();
    if(!result.meta?.changes)return json({ok:false,error:"Product model not found."},404);
    await audit(env,auth.actor.id,"product_model_updated","product_model",body.id,details);
    return json({ok:true});
  } catch(error) {
    if(String(error?.message||"").includes("UNIQUE constraint failed"))
      return json({ok:false,error:"A model with that name already exists for this product."},409);
    console.error("admin models PATCH",error);
    return json({ok:false,error:"Unable to update product model."},500);
  }
}

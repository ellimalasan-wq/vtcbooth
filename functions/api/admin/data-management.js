import {
  json,getUser,isSuper,sameOrigin,verifyPassword,digest
} from "../../_lib/auth.js";

const OPERATIONS = {
  clear_leads: {
    confirmation:"DELETE ALL LEADS",
    success:"All leads cleared.",
  },
  clear_catalog: {
    confirmation:"DELETE ALL CATALOG",
    success:"Product catalog cleared.",
  },
};

function countsFromRow(row) {
  return {
    leads:Number(row.lead_count),
    equipment:Number(row.equipment_count),
    consumables:Number(row.consumable_count),
    consent_history:Number(row.consent_history_count),
    categories:Number(row.category_count),
    products:Number(row.product_count),
    models:Number(row.model_count),
  };
}

function successResponse(row,replayed=false) {
  return json({
    ok:true,
    operation:row.operation,
    message:OPERATIONS[row.operation].success,
    counts:countsFromRow(row),
    replayed,
  });
}

async function actorFor(request,env) {
  const user=await getUser(request,env);
  if(!user)return {response:json({ok:false,error:"Sign-in required."},401)};
  if(!isSuper(user))return {response:json({ok:false,error:"Super Admin permission required."},403)};
  return {user};
}

async function readBody(request) {
  if(!(request.headers.get("Content-Type")||"").toLowerCase().includes("application/json")) {
    return {response:json({ok:false,error:"JSON required."},415)};
  }
  if(Number(request.headers.get("Content-Length")||0)>8192) {
    return {response:json({ok:false,error:"Request too large."},413)};
  }
  let body;
  try {
    body=await request.json();
  } catch {
    return {response:json({ok:false,error:"Invalid JSON."},400)};
  }
  if(!body||typeof body!=="object"||Array.isArray(body)) {
    return {response:json({ok:false,error:"Invalid request."},400)};
  }
  return {body};
}

async function preview(env,user,operation) {
  const token=crypto.randomUUID()+crypto.randomUUID();
  const tokenHash=await digest(token);
  const expiresAt=Date.now()+5*60*1000;
  let counts;
  if(operation==="clear_leads") {
    const row=await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM leads) AS leads,
      (SELECT COUNT(*) FROM lead_equipment) AS equipment,
      (SELECT COUNT(*) FROM lead_consumables) AS consumables,
      (SELECT COUNT(*) FROM lead_privacy_consent_history) AS consent_history`).first();
    counts={
      leads:Number(row?.leads||0),
      equipment:Number(row?.equipment||0),
      consumables:Number(row?.consumables||0),
      consent_history:Number(row?.consent_history||0),
    };
  } else {
    const row=await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM product_categories) AS categories,
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM product_models) AS models`).first();
    counts={
      categories:Number(row?.categories||0),
      products:Number(row?.products||0),
      models:Number(row?.models||0),
    };
  }

  await env.DB.prepare(`INSERT INTO data_management_challenges(
      token_hash,actor_user_id,operation,expires_at_ms
    ) VALUES(?,?,?,?)
    ON CONFLICT(actor_user_id,operation) DO UPDATE SET
      token_hash=excluded.token_hash,expires_at_ms=excluded.expires_at_ms,
      created_at=CURRENT_TIMESTAMP`)
    .bind(tokenHash,user.id,operation,expiresAt).run();
  return json({ok:true,operation,counts,challenge:token,expires_at_ms:expiresAt});
}

async function clearOperation(env,user,operation,body) {
  const spec=OPERATIONS[operation];
  if(body.confirmation!==spec.confirmation) {
    return json({ok:false,error:`Type ${spec.confirmation} exactly to continue.`},400);
  }
  if(typeof body.password!=="string"||!body.password||body.password.length>128) {
    return json({ok:false,error:"Enter your current password to confirm this operation."},400);
  }
  if(typeof body.challenge!=="string"||body.challenge.length>128) {
    return json({ok:false,error:"Confirmation expired. Preview the operation again."},400);
  }

  const credential=await env.DB.prepare(`SELECT password_hash FROM users
    WHERE id=? AND is_active=1`).bind(user.id).first();
  if(!credential||!(await verifyPassword(body.password,credential.password_hash))) {
    return json({ok:false,error:"Password reauthentication failed."},401);
  }

  const tokenHash=await digest(body.challenge);
  const prior=await env.DB.prepare(`SELECT token_hash,actor_user_id,operation,
      lead_count,equipment_count,consumable_count,category_count,product_count,model_count
      ,consent_history_count
    FROM data_management_operations
    WHERE token_hash=? AND actor_user_id=? AND operation=?`)
    .bind(tokenHash,user.id,operation).first();
  if(prior)return successResponse(prior,true);

  const now=Date.now();
  const record=env.DB.prepare(`INSERT INTO data_management_operations(
      token_hash,actor_user_id,operation,lead_count,equipment_count,consumable_count,
      consent_history_count,category_count,product_count,model_count
    ) VALUES(
      (SELECT token_hash FROM data_management_challenges
        WHERE token_hash=? AND actor_user_id=? AND operation=? AND expires_at_ms>?),
      ?,?,
      CASE WHEN ?='clear_leads' THEN (SELECT COUNT(*) FROM leads) ELSE 0 END,
      CASE WHEN ?='clear_leads' THEN (SELECT COUNT(*) FROM lead_equipment) ELSE 0 END,
      CASE WHEN ?='clear_leads' THEN (SELECT COUNT(*) FROM lead_consumables) ELSE 0 END,
      CASE WHEN ?='clear_leads' THEN (SELECT COUNT(*) FROM lead_privacy_consent_history) ELSE 0 END,
      CASE WHEN ?='clear_catalog' THEN (SELECT COUNT(*) FROM product_categories) ELSE 0 END,
      CASE WHEN ?='clear_catalog' THEN (SELECT COUNT(*) FROM products) ELSE 0 END,
      CASE WHEN ?='clear_catalog' THEN (SELECT COUNT(*) FROM product_models) ELSE 0 END
    )`).bind(
    tokenHash,user.id,operation,now,user.id,operation,
    operation,operation,operation,operation,operation,operation,operation
  );
  const statements=[
    record,
    env.DB.prepare(`DELETE FROM data_management_challenges
      WHERE token_hash=? AND actor_user_id=? AND operation=? AND expires_at_ms>?`)
      .bind(tokenHash,user.id,operation,now),
    env.DB.prepare(`INSERT INTO audit_logs(
        actor_user_id,action,entity_type,entity_id,details_json
      )
      SELECT actor_user_id,
        CASE operation WHEN 'clear_leads' THEN 'leads_cleared'
          ELSE 'product_catalog_cleared' END,
        'data_management',operation,
        json_object(
          'lead_count',lead_count,'equipment_count',equipment_count,
          'consumable_count',consumable_count,
          'consent_history_count',consent_history_count,
          'category_count',category_count,'product_count',product_count,
          'model_count',model_count
        )
      FROM data_management_operations
      WHERE token_hash=? AND actor_user_id=? AND operation=?`)
      .bind(tokenHash,user.id,operation),
  ];

  if(operation==="clear_leads") {
    statements.push(
      env.DB.prepare(`DELETE FROM lead_equipment
        WHERE EXISTS(SELECT 1 FROM data_management_operations
          WHERE token_hash=? AND operation='clear_leads')`).bind(tokenHash),
      env.DB.prepare(`DELETE FROM lead_consumables
        WHERE EXISTS(SELECT 1 FROM data_management_operations
          WHERE token_hash=? AND operation='clear_leads')`).bind(tokenHash),
      env.DB.prepare(`DELETE FROM leads
        WHERE EXISTS(SELECT 1 FROM data_management_operations
          WHERE token_hash=? AND operation='clear_leads')`).bind(tokenHash)
    );
  } else {
    statements.push(
      env.DB.prepare(`DELETE FROM product_models
        WHERE EXISTS(SELECT 1 FROM data_management_operations
          WHERE token_hash=? AND operation='clear_catalog')`).bind(tokenHash),
      env.DB.prepare(`DELETE FROM products
        WHERE EXISTS(SELECT 1 FROM data_management_operations
          WHERE token_hash=? AND operation='clear_catalog')`).bind(tokenHash),
      env.DB.prepare(`DELETE FROM product_categories
        WHERE EXISTS(SELECT 1 FROM data_management_operations
          WHERE token_hash=? AND operation='clear_catalog')`).bind(tokenHash)
    );
  }
  statements.push(env.DB.prepare(`SELECT token_hash,actor_user_id,operation,
      lead_count,equipment_count,consumable_count,category_count,product_count,model_count
      ,consent_history_count
    FROM data_management_operations
    WHERE token_hash=? AND actor_user_id=? AND operation=?`)
    .bind(tokenHash,user.id,operation));

  try {
    const results=await env.DB.batch(statements);
    const row=results[results.length-1]?.results?.[0];
    if(!row)throw new Error("The completed operation result was not returned.");
    return successResponse(row);
  } catch(error) {
    const completed=await env.DB.prepare(`SELECT token_hash,actor_user_id,operation,
        lead_count,equipment_count,consumable_count,category_count,product_count,model_count
        ,consent_history_count
      FROM data_management_operations
      WHERE token_hash=? AND actor_user_id=? AND operation=?`)
      .bind(tokenHash,user.id,operation).first();
    if(completed)return successResponse(completed,true);
    if(String(error?.message||"").includes("NOT NULL constraint failed: data_management_operations.token_hash")) {
      return json({ok:false,error:"Confirmation expired or already used. Preview the operation again."},409);
    }
    console.error("admin data management clear",error);
    return json({ok:false,error:"Unable to complete the data management operation."},500);
  }
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const auth=await actorFor(request,env);
  if(auth.response)return auth.response;
  const parsed=await readBody(request);
  if(parsed.response)return parsed.response;
  const {body}=parsed;

  if(!Object.prototype.hasOwnProperty.call(OPERATIONS,body.operation)) {
    return json({ok:false,error:"Choose a valid data management operation."},400);
  }
  if(body.action==="preview") {
    try {
      return await preview(env,auth.user,body.operation);
    } catch(error) {
      console.error("admin data management preview",error);
      return json({ok:false,error:"Unable to preview affected records."},500);
    }
  }
  if(body.action==="clear") {
    try {
      return await clearOperation(env,auth.user,body.operation,body);
    } catch(error) {
      console.error("admin data management reauthentication",error);
      return json({ok:false,error:"Unable to verify the confirmation request."},500);
    }
  }
  return json({ok:false,error:"Choose preview or clear."},400);
}

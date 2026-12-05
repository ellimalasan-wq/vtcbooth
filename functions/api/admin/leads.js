import {json,getUser,isSuper,canViewLeads,audit,sameOrigin} from "../../_lib/auth.js";

export async function onRequestGet({request,env}) {
  try {
    const user=await getUser(request,env);
    if(!user)return json({ok:false,error:"Sign-in required."},401);
    if(!canViewLeads(user))return json({ok:false,error:"Lead Bank permission required."},403);

    const limit=Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit")||500),1),1000);
    const leadResult=await env.DB.prepare(`SELECT id,ts,name,facility,mobile,email,category,product,
      model_name_snapshot,model_price_cents_snapshot,volume,notes,priority,event,source,
      solution_type,project_timeline,for_rfq,for_prf,remarks,
      inquiry_preferences_json,inquiry_other,preferred_communication_method,
      customer_satisfaction,customer_feedback,privacy_consent,privacy_consent_at,
      privacy_consent_text_version,age,designation,department,hospital_type,
      hospital_type_other,existing_client,acquired_brands_json,brands_other,
      partnership_duration
      FROM leads ORDER BY ts DESC LIMIT ?`).bind(limit).all();
    const rows=leadResult.results||[];
    const equipmentByLead=new Map(rows.map(lead=>[lead.id,[]]));
    const consumablesByLead=new Map(rows.map(lead=>[lead.id,[]]));
    const consentHistoryByLead=new Map(rows.map(lead=>[lead.id,[]]));

    for(let offset=0;offset<rows.length;offset+=200) {
      const ids=rows.slice(offset,offset+200).map(lead=>lead.id);
      const placeholders=ids.map(()=>"?").join(",");
      const equipmentResult=await env.DB.prepare(`SELECT id,lead_id,line_number,category_id,product_id,
        product_model_id,category_name_snapshot,product_name_snapshot,model_name_snapshot,
        model_price_cents_snapshot,quantity,unit_price_cents,subtotal_cents
        FROM lead_equipment WHERE lead_id IN (${placeholders}) ORDER BY lead_id,line_number`)
        .bind(...ids).all();
      for(const item of equipmentResult.results||[]) {
        equipmentByLead.get(item.lead_id)?.push({
          id:item.id,line_number:Number(item.line_number),
          category_id:item.category_id,product_id:item.product_id,
          product_model_id:item.product_model_id,
          category_name:item.category_name_snapshot,
          product_name:item.product_name_snapshot,
          model_name:item.model_name_snapshot,
          model_price_cents:Number(item.model_price_cents_snapshot),
          quantity:Number(item.quantity),
          unit_price_cents:Number(item.unit_price_cents),
          subtotal_cents:Number(item.subtotal_cents),
          legacy:false,
        });
      }
      const consumableResult=await env.DB.prepare(`SELECT id,lead_id,line_number,category_id,product_id,
        category_name_snapshot,product_name_snapshot,quantity
        FROM lead_consumables WHERE lead_id IN (${placeholders}) ORDER BY lead_id,line_number`)
        .bind(...ids).all();
      for(const item of consumableResult.results||[]) {
        consumablesByLead.get(item.lead_id)?.push({
          id:item.id,line_number:Number(item.line_number),
          category_id:item.category_id,product_id:item.product_id,
          category_name:item.category_name_snapshot,
          product_name:item.product_name_snapshot,
          quantity:Number(item.quantity),
        });
      }
      const consentResult=await env.DB.prepare(`SELECT id,lead_id,consent_status,consented_at,
        consent_text_version,consent_text_snapshot
        FROM lead_privacy_consent_history WHERE lead_id IN (${placeholders})
        ORDER BY lead_id,consented_at,id`).bind(...ids).all();
      for(const item of consentResult.results||[]) {
        consentHistoryByLead.get(item.lead_id)?.push({
          id:item.id,
          consent_status:Number(item.consent_status)===1,
          consented_at:item.consented_at,
          consent_text_version:item.consent_text_version,
          consent_text_snapshot:item.consent_text_snapshot,
        });
      }
    }

    const leads=rows.map(lead=>{
      const solutionType=lead.solution_type==="consumables"?"consumables":"equipment";
      let equipment=equipmentByLead.get(lead.id)||[];
      if(solutionType==="equipment"&&!equipment.length) {
        equipment=[{
          line_number:1,category_name:lead.category,product_name:lead.product,
          model_name:lead.model_name_snapshot,
          model_price_cents:lead.model_price_cents_snapshot===null
            ?null:Number(lead.model_price_cents_snapshot),
          quantity:null,unit_price_cents:lead.model_price_cents_snapshot===null
            ?null:Number(lead.model_price_cents_snapshot),
          subtotal_cents:null,legacy:true,
        }];
      }
      const storedEquipment=equipmentByLead.get(lead.id)||[];
      return {
        ...lead,
        solution_type:solutionType,
        remarks:lead.remarks??lead.notes,
        inquiry_preferences:JSON.parse(lead.inquiry_preferences_json||"[]"),
        inquiry_other:lead.inquiry_other,
        preferred_communication_method:lead.preferred_communication_method,
        customer_satisfaction:lead.customer_satisfaction,
        customer_feedback:lead.customer_feedback,
        privacy_consent:Number(lead.privacy_consent)===1,
        privacy_consent_at:lead.privacy_consent_at,
        privacy_consent_text_version:lead.privacy_consent_text_version,
        acquired_brands:JSON.parse(lead.acquired_brands_json||"[]"),
        privacy_consent_history:consentHistoryByLead.get(lead.id)||[],
        for_rfq:Number(lead.for_rfq)===1,
        for_prf:Number(lead.for_prf)===1,
        equipment:solutionType==="equipment"?equipment:[],
        consumables:consumablesByLead.get(lead.id)||[],
        total_project_cents:solutionType==="equipment"&&storedEquipment.length
          ?storedEquipment.reduce((sum,item)=>sum+item.subtotal_cents,0):null,
      };
    });
    return json({ok:true,leads});
  } catch(error) {
    console.error("admin leads GET",error);
    return json({ok:false,error:"Unable to load leads."},500);
  }
}

export async function onRequestDelete({request,env}) {
  if(!sameOrigin(request))return json({ok:false,error:"Origin not allowed."},403);
  const user=await getUser(request,env);
  if(!user)return json({ok:false,error:"Sign-in required."},401);
  if(!isSuper(user))return json({ok:false,error:"Super Admin permission required."},403);
  const id=new URL(request.url).searchParams.get("id");
  if(!id)return json({ok:false,error:"Lead ID required."},400);
  try {
    const result=await env.DB.prepare("DELETE FROM leads WHERE id=?").bind(id).run();
    if(result.meta?.changes)await audit(env,user.id,"lead_deleted","lead",id);
    return json({ok:true,deleted:!!result.meta?.changes});
  } catch(error) {
    console.error("admin leads DELETE",error);
    return json({ok:false,error:"Unable to delete lead."},500);
  }
}

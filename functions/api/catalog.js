import {json} from "../_lib/auth.js";

export async function onRequestGet({request,env}) {
  const url = new URL(request.url);
  const solutionType = url.searchParams.get("solution_type") || "equipment";
  if (solutionType !== "equipment" && solutionType !== "consumables") {
    return json({ok:false,error:"Choose Equipment or Consumables."},400);
  }
  try {
    const categories=await env.DB.prepare(`SELECT id,name,sort_order,solution_type
      FROM product_categories WHERE is_active=1 AND solution_type=?
      ORDER BY sort_order,name`).bind(solutionType).all();
    const products=await env.DB.prepare(`SELECT p.id,p.category_id,p.name,p.sort_order,p.solution_type
      FROM products p JOIN product_categories c ON c.id=p.category_id
      WHERE p.is_active=1 AND c.is_active=1
        AND p.solution_type=? AND c.solution_type=?
      ORDER BY c.sort_order,c.name,p.sort_order,p.name`)
      .bind(solutionType,solutionType).all();
    const models=await env.DB.prepare(`SELECT m.id,m.product_id,m.model_name,m.price_cents,m.sort_order
      FROM product_models m
      JOIN products p ON p.id=m.product_id
      JOIN product_categories c ON c.id=p.category_id
      WHERE m.is_active=1 AND p.is_active=1 AND c.is_active=1
        AND p.solution_type=? AND c.solution_type=?
      ORDER BY c.sort_order,c.name,p.sort_order,p.name,m.sort_order,m.model_name`)
      .bind(solutionType,solutionType).all();
    const byCategory=new Map((categories.results||[]).map(category=>[
      category.id,{...category,products:[]}
    ]));
    const byProduct=new Map();
    for(const product of products.results||[]) {
      const category=byCategory.get(product.category_id);
      if(category) {
        const entry={id:product.id,name:product.name,sort_order:product.sort_order,
          solution_type:product.solution_type,models:[]};
        category.products.push(entry);
        byProduct.set(product.id,entry);
      }
    }
    for(const model of models.results||[]) {
      const product=byProduct.get(model.product_id);
      if(product)product.models.push({
        id:model.id,name:model.model_name,price_cents:model.price_cents,sort_order:model.sort_order
      });
    }
    return json({ok:true,solution_type:solutionType,categories:[...byCategory.values()]});
  } catch(error) {
    console.error("catalog",error);
    return json({ok:false,error:"Unable to load the product catalog."},500);
  }
}

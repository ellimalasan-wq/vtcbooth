import {json} from "../_lib/auth.js";

export async function onRequestGet({env}) {
  try {
    const categories=await env.DB.prepare(`SELECT id,name,sort_order
      FROM product_categories WHERE is_active=1 ORDER BY sort_order,name`).all();
    const products=await env.DB.prepare(`SELECT p.id,p.category_id,p.name,p.sort_order
      FROM products p JOIN product_categories c ON c.id=p.category_id
      WHERE p.is_active=1 AND c.is_active=1
      ORDER BY c.sort_order,c.name,p.sort_order,p.name`).all();
    const models=await env.DB.prepare(`SELECT m.id,m.product_id,m.model_name,m.price_cents,m.sort_order
      FROM product_models m
      JOIN products p ON p.id=m.product_id
      JOIN product_categories c ON c.id=p.category_id
      WHERE m.is_active=1 AND p.is_active=1 AND c.is_active=1
      ORDER BY c.sort_order,c.name,p.sort_order,p.name,m.sort_order,m.model_name`).all();
    const byCategory=new Map((categories.results||[]).map(category=>[
      category.id,{...category,products:[]}
    ]));
    const byProduct=new Map();
    for(const product of products.results||[]) {
      const category=byCategory.get(product.category_id);
      if(category) {
        const entry={id:product.id,name:product.name,sort_order:product.sort_order,models:[]};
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
    return json({ok:true,categories:[...byCategory.values()]});
  } catch(error) {
    console.error("catalog",error);
    return json({ok:false,error:"Unable to load the product catalog."},500);
  }
}

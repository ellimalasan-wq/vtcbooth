const test=require("node:test");
const assert=require("node:assert/strict");

const baseUrl=process.env.VTCBOOTH_TEST_URL?.replace(/\/+$/,"");

test("Admin Settings, Lead Bank, and reset endpoints require an authenticated role",{
  skip:!baseUrl?"Set VTCBOOTH_TEST_URL to an isolated local Pages development server.":false,
},async()=>{
  for(const path of [
    "/api/admin/catalog/categories",
    "/api/admin/catalog/products",
    "/api/admin/catalog/models",
    "/api/admin/settings",
    "/api/admin/leads",
  ]) {
    const response=await fetch(`${baseUrl}${path}`);
    assert.equal(response.status,401,`${path} must require authentication`);
  }

  const reset=await fetch(`${baseUrl}/api/admin/data-management`,{
    method:"POST",
    headers:{
      "content-type":"application/json",
      "origin":baseUrl,
    },
    body:JSON.stringify({action:"preview",operation:"clear_leads"}),
  });
  assert.equal(reset.status,401,"unauthenticated users cannot preview a reset");
});

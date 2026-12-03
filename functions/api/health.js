
export async function onRequestGet({ env }) {
  if (!env.DB) {
    return Response.json(
      {
        ok: false,
        error: "D1 binding DB is missing"
      },
      { status: 500 }
    );
  }

  try {
    const result = await env.DB
      .prepare("SELECT 1 AS ok")
      .first();

    return Response.json({
      ok: result?.ok === 1,
      service: "vtcbooth-api",
      database: "connected",
      timestamp: new Date().toISOString()
    }, {
      headers: {
        "Cache-Control": "no-store"
      }
    });

  } catch (error) {
    return Response.json({
      ok: false,
      service: "vtcbooth-api",
      error: "D1 query failed"
    }, { status: 503 });
  }
}

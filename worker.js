export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      db = env.DB,
      path = url.pathname;
    const reply = (data, status = 200) =>
      Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
    const fail = () => reply({ error: "Acesso inválido ou expirado" }, 403);
    const query = (sql, ...args) => db.prepare(sql).bind(...args);
    const list = async (...args) => (await query(...args).all()).results;
    const admin =
      env.ADMIN &&
      req.headers.get("Authorization") === "Bearer " + env.ADMIN.trim();
    const token = req.headers.get("X-Rota");
    const body =
      req.method === "POST" ? await req.json().catch(() => null) : null;
    const today = new Date(Date.now() - 10800000).toISOString().slice(0, 10);
    if (path === "/api/dia") {
      if (
        !token ||
        !(await query(
          "SELECT id FROM rotas WHERE id=? AND expira>=?",
          token,
          today,
        ).first())
      )
        return fail();
      if (body) {
        const valid =
          Number.isFinite(body.lat) &&
          Number.isFinite(body.lng) &&
          Math.abs(body.lat) <= 90 &&
          Math.abs(body.lng) <= 180;
        await query(
          "UPDATE paradas SET feito=datetime('now'),lat=?,lng=? WHERE rota=? AND cliente=? AND feito IS NULL",
          valid ? body.lat : null,
          valid ? body.lng : null,
          token,
          body.id,
        ).run();
      }
      return reply(
        await list(
          "SELECT c.id,nome,endereco,c.lat,c.lng,ordem,feito,dia FROM paradas p JOIN clientes c ON cliente=c.id JOIN rotas r ON r.id=p.rota WHERE rota=? ORDER BY ordem",
          token,
        ),
      );
    }
    if (!admin) return fail();
    if (path === "/api/recolhimentos") {
      if (body) {
        const { id, dia, litros, km, detergente, motorista, cliente } = body;
        const values = [litros, km, detergente, motorista, cliente];
        if (
          !/^\d{4}-\d\d-\d\d$/.test(dia) ||
          !Number.isFinite(Date.parse(dia)) ||
          new Date(dia).toISOString().slice(0, 10) !== dia ||
          values.every((v) => v === null) ||
          values.some((v) => v !== null && (!Number.isFinite(v) || v < 0)) ||
          [motorista, cliente].some(
            (v) => v !== null && !Number.isSafeInteger(v),
          )
        )
          return reply({ error: "Confira os valores e a data" }, 400);
        await query(
          "INSERT INTO recolhimentos VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET dia=excluded.dia,litros=excluded.litros,km=excluded.km,detergente=excluded.detergente,motorista=excluded.motorista,cliente=excluded.cliente",
          id,
          dia,
          ...values,
        ).run();
        return reply(true);
      }
      return reply(
        await list(
          "SELECT *,count(*) OVER (PARTITION BY dia) repetidos FROM recolhimentos WHERE substr(dia,1,7)=? ORDER BY dia DESC",
          url.searchParams.get("mes"),
        ),
      );
    }
    if (path === "/api/painel")
      return reply({
        today,
        base: await db.prepare("SELECT * FROM base").first(),
        clientes: await list(
          "SELECT *,date(ultima,'+'||dias||' days') vence FROM clientes ORDER BY vence IS NULL,vence,nome",
        ),
        rotas: await list(
          "SELECT r.*,p.cliente,p.ordem,p.feito,p.lat,p.lng FROM rotas r JOIN paradas p ON p.rota=r.id ORDER BY dia DESC, ordem",
        ),
      });
    if (path === "/api/cliente" && body) {
      const {
        id,
        nome,
        regiao,
        dias,
        ultima,
        endereco,
        lat,
        lng,
        contato,
        obs,
      } = body;
      if (
        !nome?.trim() ||
        (dias !== null && (!Number.isInteger(dias) || dias < 1)) ||
        ((lat !== null || lng !== null) &&
          (!Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            Math.abs(lat) > 90 ||
            Math.abs(lng) > 180))
      )
        return reply({ error: "Revise os campos" }, 400);
      await query(
        "INSERT INTO clientes(id,nome,regiao,dias,ultima,endereco,lat,lng,contato,obs,fonte) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET nome=excluded.nome,regiao=excluded.regiao,dias=excluded.dias,ultima=excluded.ultima,endereco=excluded.endereco,lat=excluded.lat,lng=excluded.lng,contato=excluded.contato,obs=excluded.obs,fonte=excluded.fonte",
        id,
        nome,
        regiao,
        dias,
        ultima,
        endereco,
        lat,
        lng,
        contato,
        obs,
        lat === null ? null : "Administração",
      ).run();
      return reply(true);
    }
    if (path === "/api/rota" && body) {
      const { dia, ids, minutos } = body,
        id = crypto.randomUUID();
      if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > 60 ||
        !/^\d{4}-\d\d-\d\d$/.test(dia) ||
        dia < today
      )
        return reply({ error: "Confira a data e as paradas" }, 400);
      try {
        await db.batch([
          query(
            "INSERT INTO rotas VALUES(?,?,?,date(?,'+2 days'))",
            id,
            dia,
            minutos,
            dia,
          ),
          ...ids.map((c, i) =>
            query(
              "INSERT INTO paradas(rota,cliente,ordem) VALUES(?,?,?)",
              id,
              c,
              i + 1,
            ),
          ),
        ]);
      } catch {
        return reply(
          { error: "Parada já programada. Atualize o painel." },
          409,
        );
      }
      return reply(id);
    }
    if (path === "/api/encerrar" && body) {
      await db.batch([
        query("UPDATE rotas SET expira='' WHERE id=?", body.id),
        query("DELETE FROM paradas WHERE rota=? AND feito IS NULL", body.id),
      ]);
      return reply(true);
    }
    return reply({}, 404);
  },
};

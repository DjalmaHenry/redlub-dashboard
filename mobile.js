export async function mobile({
  queryBatch,
  query,
  list,
  reply,
  req,
  body,
  path,
  today,
}) {
  const key = req.headers
    .get("Authorization")
    ?.match(/^Bearer ([a-f0-9-]{36})$/)?.[1];
  if (
    !key ||
    !(await query("SELECT id FROM aparelho WHERE chave=?", key).first())
  )
    return reply({ error: "Vincule o aparelho novamente." }, 403);
  if (path === "/api/mobile" && req.method === "GET") {
    const routes = await list(
      "SELECT r.id,r.dia,r.concluido,r.expira,c.km_inicio,c.km_fim FROM rotas r LEFT JOIN recolhimentos c ON c.id=r.id WHERE r.expira<>'' ORDER BY r.dia DESC",
    );
    const stops = await list(
      "SELECT p.*,c.nome,c.endereco,c.lat AS destinoLat,c.lng AS destinoLng,c.contato,c.pix,c.valor_pix,c.horario FROM paradas p JOIN clientes c ON c.id=p.cliente JOIN rotas r ON r.id=p.rota WHERE r.expira<>'' ORDER BY p.ordem",
    );
    return reply({
      routes,
      stops,
      today,
      clients: await list(
        "SELECT id,nome,endereco,lat,lng,contato,pix FROM clientes WHERE excluido_em IS NULL ORDER BY nome",
      ),
    });
  }
  const invalid = () => reply({ error: "Dados inválidos." }, 400);
  if (!body || req.method !== "POST") return invalid();
  const { lat, lng, instante, precisao, rota, cliente, acao, id } = body;
  const gps =
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    Number.isFinite(lng) &&
    Math.abs(lng) <= 180;
  if (
    !Number.isSafeInteger(instante) ||
    instante > Date.now() + 300000 ||
    instante < 1
  )
    return invalid();
  if (acao === "gps") {
    if (!gps || !Number.isFinite(precisao)) return invalid();
    await query(
      "UPDATE aparelho SET lat=?,lng=?,instante=?,precisao=? WHERE chave=? AND coalesce(instante,0)<?",
      lat,
      lng,
      instante,
      precisao,
      key,
      instante,
    ).run();
    return reply(true);
  }
  if (
    typeof id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    typeof rota !== "string"
  )
    return invalid();
  if (await query("SELECT id FROM eventos_app WHERE id=?", id).first())
    return reply(true);
  const time = new Date(instante).toISOString().replace("T", " ").slice(0, 23);
  const active =
    "EXISTS(SELECT 1 FROM rotas WHERE id=? AND concluido IS NULL AND expira<>'' AND dia<=?)";
  let statement;
  if (acao === "km") {
    const { inicio, fim } = body;
    if (
      [inicio, fim].some((v) => v != null && (!Number.isFinite(v) || v < 0)) ||
      (inicio != null && fim != null && fim < inicio)
    )
      return invalid();
    statement = query(
      "UPDATE recolhimentos SET km_inicio=?,km_fim=?,km=CASE WHEN ? IS NULL OR ? IS NULL THEN km ELSE round(?-?,2) END WHERE id=? AND " +
        active,
      inicio ?? null,
      fim ?? null,
      inicio ?? null,
      fim ?? null,
      fim ?? null,
      inicio ?? null,
      rota,
      rota,
      today,
    );
  } else if (acao === "concluir") {
    statement = query(
      "UPDATE rotas SET concluido=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM paradas WHERE rota=? AND feito IS NULL AND adiado IS NULL) AND " +
        active,
      time,
      rota,
      rota,
      rota,
      today,
    );
  } else if (!Number.isSafeInteger(cliente)) return invalid();
  else if (acao === "adicionar") {
    statement = query(
      "INSERT OR IGNORE INTO paradas(rota,cliente,ordem) SELECT ?,id,(SELECT coalesce(max(ordem),0)+1 FROM paradas WHERE rota=?) FROM clientes WHERE excluido_em IS NULL AND id=? AND NOT EXISTS(SELECT 1 FROM paradas WHERE rota=? AND cliente=?) AND " +
        active,
      rota,
      rota,
      cliente,
      rota,
      cliente,
      rota,
      today,
    );
  } else if (acao === "adiar") {
    statement = query(
      "UPDATE paradas SET adiado=? WHERE rota=? AND cliente=? AND feito IS NULL AND adiado IS NULL AND " +
        active,
      time,
      rota,
      cliente,
      rota,
      today,
    );
  } else if (["coletar", "editar"].includes(acao)) {
    const amounts = [body.litros, body.detergente, body.hcp, body.valor];
    if (
      amounts.some(
        (v, i) =>
          !Number.isFinite(v) || v < 0 || (i >= 2 && !Number.isSafeInteger(v)),
      )
    )
      return invalid();
    const edit = acao === "editar";
    statement = query(
      "UPDATE paradas SET litros=?,detergente=?,valor_hcp=?,valor_cliente=?" +
        (edit ? "" : ",feito=?,lat=?,lng=?") +
        " WHERE rota=? AND cliente=? AND adiado IS NULL AND feito IS " +
        (edit ? "NOT NULL" : "NULL") +
        " AND " +
        active,
      ...amounts,
      ...(edit ? [] : [time, gps ? lat : null, gps ? lng : null]),
      rota,
      cliente,
      rota,
      today,
    );
  } else return invalid();
  const [result] = await bodyBatch(statement, id);
  return result.meta.changes
    ? reply(true)
    : reply(
        { error: "Roteiro alterado ou encerrado. Confira a pendência." },
        409,
      );
  function bodyBatch(statement, id) {
    return queryBatch([
      statement,
      query("INSERT INTO eventos_app(id) SELECT ? WHERE changes()>0", id),
    ]);
  }
}

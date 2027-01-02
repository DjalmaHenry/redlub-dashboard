import { mobile } from "./mobile.js";
async function hash(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 100000,
      salt: enc.encode(salt),
    },
    key,
    256,
  );
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
function recolhimentoValues(body, previous, admin = false) {
  const keys = [
    "litros",
    "km",
    "detergente",
    "motorista",
    "cliente",
    "km_inicio",
    "km_fim",
  ];
  const values = keys.map((key) => {
    if (!admin && key === "km") return previous.km ?? null;
    return (
      (admin && Object.hasOwn(body, key)
        ? body[key]
        : (body[key] ?? previous[key])) ?? null
    );
  });
  if (values.some((v) => v !== null && (!Number.isFinite(v) || v < 0)))
    return null;
  if (values.slice(3, 5).some((v) => v !== null && !Number.isSafeInteger(v)))
    return null;
  const [start, end] = values.slice(5);
  if (start !== null && end !== null) {
    if (end < start) return null;
    values[1] = Math.round((end - start) * 100) / 100;
  }
  return values;
}
function parcelaVencimento(first, index, period) {
  const date = new Date(first);
  const days = { diaria: 1, semanal: 7, quinzenal: 15 };
  const months = {
    mensal: 1,
    bimestral: 2,
    trimestral: 3,
    semestral: 6,
    anual: 12,
  };
  if (Object.hasOwn(days, period)) {
    date.setUTCDate(date.getUTCDate() + index * days[period]);
  } else if (Object.hasOwn(months, period)) {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + index * months[period]);
    const last = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
    );
    date.setUTCDate(Math.min(day, last.getUTCDate()));
  } else return null;
  return date.toISOString().split("T")[0];
}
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
    const token = req.headers.get("X-Rota");
    const isPhone = /iPhone|iPod|Windows Phone|Android.*Mobile/i.test(
      req.headers.get("User-Agent") || "",
    );
    const body =
      req.method === "POST" ? await req.json().catch(() => null) : null;
    const today = new Date(Date.now() - 10800000).toISOString().slice(0, 10);
    if (
      path === "/api/mobile/vincular" &&
      body &&
      typeof body.codigo === "string"
    ) {
      const code = body.codigo.trim().toUpperCase();
      if (!/^[A-F0-9]{12}$/.test(code)) return fail();
      const chave = crypto.randomUUID();
      const result = await query(
        "UPDATE aparelho SET chave=?, instante=NULL WHERE id=1 AND chave=? AND instante>?",
        chave,
        "pendente:" + code,
        Date.now(),
      ).run();
      return result.meta.changes === 1 ? reply({ chave }) : fail();
    }
    if (path === "/api/mobile")
      return mobile({
        queryBatch: (items) => db.batch(items),
        query,
        list,
        reply,
        req,
        body,
        path,
        today,
      });
    if (path === "/api/dia/localizacao") {
      if (!isPhone) return fail();
      if (
        !token ||
        req.method !== "POST" ||
        !body ||
        req.headers.get("Origin") !== url.origin
      )
        return fail();
      const { lat, lng, precisao } = body;
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
      )
        return reply({ error: "Posição inválida." }, 400);
      const result = await query(
        `
        INSERT INTO localizacao_motorista(rota,lat,lng,precisao,atualizado)
        SELECT id,?,?,?,unixepoch() FROM rotas
        WHERE id=? AND dia<=? AND expira>=? AND concluido IS NULL
        ON CONFLICT(rota) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,
          precisao=excluded.precisao,atualizado=excluded.atualizado
        WHERE excluded.atualizado-localizacao_motorista.atualizado>=10
      `,
        lat,
        lng,
        Number.isFinite(precisao) && precisao >= 0 ? precisao : null,
        token,
        today,
        today,
      ).run();
      if (
        !result.meta.changes &&
        !(await query(
          "SELECT id FROM rotas WHERE id=? AND dia<=? AND expira>=? AND concluido IS NULL",
          token,
          today,
          today,
        ).first())
      )
        return fail();
      return reply(true);
    }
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
      const route = await query(
        "SELECT * FROM rotas WHERE id=?",
        token,
      ).first();
      if (url.searchParams.has("recolhimento") && req.method === "GET")
        return reply(
          (await query(
            "SELECT * FROM recolhimentos WHERE id=?",
            token,
          ).first()) || {},
        );
      if (url.searchParams.has("buscar") && !route.concluido) {
        const term = url.searchParams.get("buscar").trim();
        if (term.length < 2) return reply([]);
        return reply(
          await list(
            "SELECT id,nome,endereco FROM clientes WHERE excluido_em IS NULL AND instr(lower(nome||' '||coalesce(endereco,'')),lower(?))>0 AND NOT EXISTS(SELECT 1 FROM paradas WHERE cliente=clientes.id AND (rota=? OR (feito IS NULL AND adiado IS NULL))) ORDER BY nome LIMIT 40",
            term,
            token,
          ),
        );
      }
      if (body) {
        if (route.concluido) return reply({ error: "Roteiro concluído" }, 409);
        const open =
          "EXISTS(SELECT 1 FROM rotas WHERE id=? AND concluido IS NULL)";
        const action = body.acao || "coletar";
        if (action === "recolhimento") {
          const previous =
            (await query(
              "SELECT * FROM recolhimentos WHERE id=?",
              token,
            ).first()) || {};
          const values = recolhimentoValues(
            { km_inicio: body.km_inicio, km_fim: body.km_fim },
            previous,
          );
          if (!values)
            return reply(
              {
                error:
                  "Confira os valores. O odômetro final deve ser igual ou maior que o inicial.",
              },
              400,
            );
          const result = await query(
            `INSERT INTO recolhimentos(id,dia,litros,km,detergente,motorista,cliente,km_inicio,km_fim)
              SELECT id,dia,?,?,?,?,?,?,? FROM rotas WHERE id=? AND concluido IS NULL
              ON CONFLICT(id) DO UPDATE SET litros=excluded.litros,km=excluded.km,
              detergente=excluded.detergente,motorista=excluded.motorista,cliente=excluded.cliente,
              km_inicio=excluded.km_inicio,km_fim=excluded.km_fim`,
            ...values,
            token,
          ).run();
          return result.meta.changes
            ? reply(true)
            : reply({ error: "Roteiro concluído." }, 409);
        }
        let result;
        if (action === "adicionar") {
          try {
            result = await query(
              "INSERT INTO paradas(rota,cliente,ordem) SELECT ?,id,(SELECT coalesce(max(ordem),0)+1 FROM paradas WHERE rota=?) FROM clientes WHERE excluido_em IS NULL AND id=? AND " +
                open,
              token,
              token,
              body.id,
              token,
            ).run();
          } catch {
            return reply({ error: "Cliente já programado" }, 409);
          }
        } else if (action === "concluir") {
          result = await query(
            "UPDATE rotas SET concluido=datetime('now') WHERE id=? AND concluido IS NULL AND NOT EXISTS(SELECT 1 FROM paradas WHERE rota=? AND feito IS NULL AND adiado IS NULL)",
            token,
            token,
          ).run();
        } else if (action === "adiar") {
          result = await query(
            "UPDATE paradas SET adiado=datetime('now') WHERE rota=? AND cliente=? AND feito IS NULL AND adiado IS NULL AND " +
              open,
            token,
            body.id,
            token,
          ).run();
        } else if (action === "coletar") {
          const amounts = ["litros", "detergente", "motorista", "cliente"].map(
            (key) => body[key] ?? (key === "motorista" ? null : 0),
          );
          amounts.push(body.hcp ?? (body.motorista == null ? 0 : null));
          if (
            amounts.some(
              (value, index) =>
                value !== null &&
                (!Number.isFinite(value) ||
                  value < 0 ||
                  (index >= 2 && !Number.isSafeInteger(value))),
            )
          )
            return reply({ error: "Confira os valores da coleta." }, 400);
          const valid =
            isPhone &&
            Number.isFinite(body.lat) &&
            Number.isFinite(body.lng) &&
            Math.abs(body.lat) <= 90 &&
            Math.abs(body.lng) <= 180;
          result = await query(
            "UPDATE paradas SET feito=strftime('%Y-%m-%d %H:%M:%f','now'),lat=?,lng=?,litros=?,detergente=?,valor_motorista=?,valor_cliente=?,valor_hcp=? WHERE rota=? AND cliente=? AND feito IS NULL AND adiado IS NULL AND " +
              open,
            valid ? body.lat : null,
            valid ? body.lng : null,
            ...amounts,
            token,
            body.id,
            token,
          ).run();
        }
        if (!result?.meta.changes)
          return reply(
            { error: "Confira as paradas pendentes e atualize o roteiro." },
            409,
          );
      }
      return reply(
        await list(
          "SELECT c.id,nome,endereco,contato,pix,valor_pix,horario,ordem,feito,adiado,dia,concluido,p.litros,p.detergente,p.valor_motorista,p.valor_cliente FROM paradas p JOIN clientes c ON cliente=c.id JOIN rotas r ON r.id=p.rota WHERE rota=? ORDER BY ordem",
          token,
        ),
      );
    }
    const now = Math.floor(Date.now() / 1000);
    const session = req.headers
      .get("Cookie")
      ?.match(/(?:^|; )__Host-redlub=([a-f0-9-]+)/)?.[1];
    if (req.method === "POST" && req.headers.get("Origin") !== url.origin)
      return fail();
    if (path === "/api/login" && body) {
      const minute = Math.floor(now / 60);
      const tries = await query(
        "INSERT INTO tentativas VALUES(?,?,1) ON CONFLICT(ip) DO UPDATE SET minuto=excluded.minuto,total=CASE WHEN minuto=excluded.minuto THEN total+1 ELSE 1 END RETURNING total",
        req.headers.get("CF-Connecting-IP") || "local",
        minute,
      ).first();
      if (tries.total > 12)
        return reply({ error: "Aguarde um minuto e tente novamente." }, 429);
      const user = await query("SELECT * FROM acesso WHERE id=1").first();
      if (
        !user ||
        body.login !== "admin" ||
        typeof body.senha !== "string" ||
        body.senha.length > 256 ||
        (user.temporaria && user.validade < now) ||
        (await hash(body.senha, user.salt)) !== user.senha
      )
        return fail();
      if (user.temporaria && !body.nova) return reply({ trocar: true });
      const sid = crypto.randomUUID();
      let salt = user.salt,
        senha = user.senha;
      if (user.temporaria) {
        if (
          typeof body.nova !== "string" ||
          body.nova.trim().length < 9 ||
          body.nova.length > 256 ||
          body.nova === body.senha ||
          new Set(body.nova).size < 6
        )
          return reply(
            {
              error:
                "Escolha outra senha com 9 ou mais caracteres, sendo pelo menos 6 diferentes.",
            },
            400,
          );
        salt = crypto.randomUUID();
        senha = await hash(body.nova, salt);
      }
      const result = await query(
        "UPDATE acesso SET salt=?,senha=?,temporaria=0,sessao=?,expira=? WHERE id=1 AND senha=?",
        salt,
        senha,
        sid,
        now + 28800,
        user.senha,
      ).run();
      if (!result.meta.changes) return fail();
      const response = reply({ trocar: false });
      response.headers.set(
        "Set-Cookie",
        "__Host-redlub=" +
          sid +
          "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800",
      );
      return response;
    }
    if (
      !session ||
      !(await query(
        "SELECT id FROM acesso WHERE id=1 AND sessao=? AND expira>? AND temporaria=0",
        session,
        now,
      ).first())
    )
      return fail();
    if (path === "/api/aparelho") {
      if (body?.gerar) {
        const codigo = crypto.randomUUID().slice(-12).toUpperCase();
        await query(
          "INSERT OR REPLACE INTO aparelho(id,chave,instante) VALUES(1,?,?)",
          "pendente:" + codigo,
          Date.now() + 600000,
        ).run();
        return reply({ codigo });
      }
      if (body?.revogar) {
        await db.prepare("DELETE FROM aparelho").run();
        return reply(true);
      }
      return reply(
        await db
          .prepare(
            "SELECT lat,lng,CASE WHEN chave NOT LIKE 'pendente:%' THEN instante END AS instante,precisao,CASE WHEN chave LIKE 'pendente:%' THEN instante END AS validade FROM aparelho",
          )
          .first(),
      );
    }
    if (path === "/api/sair" && body) {
      await query(
        "UPDATE acesso SET sessao=NULL WHERE sessao=?",
        session,
      ).run();
      return reply(true);
    }
    if (path === "/api/financeiro") {
      if (req.method === "GET") {
        const { results } = await query(
          "SELECT * FROM financeiro WHERE excluido=0 ORDER BY movimento DESC, id",
        ).all();
        return reply({ lancamentos: results });
      }
      if (req.method !== "POST" || !body) return reply({}, 405);
      const { id, tipo, movimento, vencimento, liquidacao, valor_centavos } =
        body;
      const invalid = () =>
        reply({ error: "Confira os dados do lançamento." }, 400);
      const missing = () => reply({ error: "Lançamento não encontrado." }, 404);
      if (
        id != null &&
        (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id))
      )
        return invalid();
      if (body.excluir === true) {
        if (!id) return invalid();
        const result = await query(
          "UPDATE financeiro SET excluido=1 WHERE id=? AND excluido=0",
          id,
        ).run();
        return result.meta.changes ? reply({ id }) : missing();
      }
      const validDate = (value) => {
        if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value))
          return false;
        const parsed = new Date(value);
        return (
          Number.isFinite(+parsed) &&
          parsed.toISOString().slice(0, 10) === value
        );
      };
      const fields = [
        "descricao",
        "pessoa",
        "conta",
        "documento",
        "observacao",
      ].map((key) => body[key] ?? "");
      if (
        !["despesa", "receita"].includes(tipo) ||
        fields.some(
          (value) => typeof value !== "string" || value.length > 2000,
        ) ||
        !fields[0].trim() ||
        !validDate(movimento) ||
        !validDate(vencimento) ||
        (liquidacao != null && !validDate(liquidacao)) ||
        !Number.isSafeInteger(valor_centavos) ||
        valor_centavos <= 0
      )
        return invalid();
      const entryId = id ?? crypto.randomUUID();
      const values = [
        tipo,
        ...fields.map((value) => value.trim()),
        movimento,
        vencimento,
        liquidacao ?? null,
        valor_centavos,
        entryId,
      ];
      if (body.parcelamento != null) {
        const { quantidade, periodicidade, movimento_no_vencimento } =
          body.parcelamento;
        if (
          id ||
          liquidacao != null ||
          !Number.isInteger(quantidade) ||
          quantidade < 2 ||
          quantidade > 120 ||
          typeof periodicidade !== "string"
        )
          return invalid();
        const statements = [];
        for (let index = 0; index < quantidade; index++) {
          const due = parcelaVencimento(vencimento, index, periodicidade);
          if (!due || !validDate(due)) return invalid();
          statements.push(
            query(
              `INSERT INTO financeiro (tipo,descricao,pessoa,conta,documento,observacao,movimento,vencimento,liquidacao,valor_centavos,id,grupo_parcelas,numero_parcela,total_parcelas)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
              ...values.slice(0, 6),
              movimento_no_vencimento === true ? due : movimento,
              due,
              null,
              valor_centavos,
              crypto.randomUUID(),
              entryId,
              index + 1,
              quantidade,
            ),
          );
        }
        await db.batch(statements);
        return reply({ grupo: entryId, parcelas: quantidade });
      }
      if (id) {
        const result = await query(
          "UPDATE financeiro SET tipo=?,descricao=?,pessoa=?,conta=?,documento=?,observacao=?,movimento=?,vencimento=?,liquidacao=?,valor_centavos=? WHERE id=? AND excluido=0",
          ...values,
        ).run();
        return result.meta.changes ? reply({ id }) : missing();
      }
      await query(
        "INSERT INTO financeiro (tipo,descricao,pessoa,conta,documento,observacao,movimento,vencimento,liquidacao,valor_centavos,id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        ...values,
      ).run();
      return reply({ id: entryId });
    }
    if (path === "/api/recolhimentos") {
      if (body) {
        const { id, dia } = body;
        const previous =
          (await query("SELECT * FROM recolhimentos WHERE id=?", id).first()) ||
          {};
        const values = recolhimentoValues(body, previous, true);
        const hcp = Object.hasOwn(body, "hcp")
          ? body.hcp
          : (previous.hcp ?? null);
        if (
          !/^\d{4}-\d\d-\d\d$/.test(dia) ||
          !Number.isFinite(Date.parse(dia)) ||
          new Date(dia).toISOString().slice(0, 10) !== dia ||
          !values ||
          (hcp !== null && (!Number.isSafeInteger(hcp) || hcp < 0))
        )
          return reply({ error: "Confira os valores e a data" }, 400);
        await query(
          `INSERT INTO recolhimentos(id,dia,litros,km,detergente,motorista,cliente,km_inicio,km_fim,hcp)
           VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET dia=excluded.dia,litros=excluded.litros,
           km=excluded.km,detergente=excluded.detergente,motorista=excluded.motorista,cliente=excluded.cliente,
           km_inicio=excluded.km_inicio,km_fim=excluded.km_fim,hcp=excluded.hcp`,
          id,
          dia,
          ...values,
          hcp,
        ).run();
        return reply(true);
      }
      return reply(
        await list(
          `WITH totais AS (
             SELECT p.rota, sum(p.litros) AS litros, sum(p.detergente) AS detergente,
               sum(p.valor_motorista) AS motorista, sum(p.valor_cliente) AS cliente, sum(p.valor_hcp) AS hcp
             FROM paradas p JOIN rotas r ON r.id=p.rota
             WHERE p.feito IS NOT NULL AND substr(r.dia,1,7)=? GROUP BY p.rota
           )
           SELECT c.*, r.id IS NOT NULL AS do_roteiro, count(*) OVER (PARTITION BY c.dia) repetidos,
             t.litros AS soma_litros, t.detergente AS soma_detergente,
             t.motorista AS soma_motorista, t.cliente AS soma_cliente, t.hcp AS soma_hcp
           FROM recolhimentos c LEFT JOIN rotas r ON r.id=c.id LEFT JOIN totais t ON t.rota=c.id
           WHERE substr(c.dia,1,7)=? ORDER BY c.dia DESC`,
          url.searchParams.get("mes"),
          url.searchParams.get("mes"),
        ),
      );
    }
    if (path === "/api/rota/acompanhamento" && req.method === "POST") {
      const keys = ["litros", "detergente", "valor_hcp", "valor_cliente"];
      if (
        !body ||
        typeof body.rota !== "string" ||
        !Number.isSafeInteger(body.cliente) ||
        keys.some(
          (key, index) =>
            !Number.isFinite(body[key]) ||
            body[key] < 0 ||
            (index >= 2 && !Number.isSafeInteger(body[key])),
        )
      )
        return reply({ error: "Confira os dados da coleta." }, 400);
      const result = await query(
        "UPDATE paradas SET litros=?,detergente=?,valor_hcp=?,valor_cliente=? WHERE rota=? AND cliente=? AND feito IS NOT NULL",
        ...keys.map((key) => body[key]),
        body.rota,
        body.cliente,
      ).run();
      return result.meta.changes
        ? reply(true)
        : reply({ error: "Coleta não encontrada." }, 404);
    }
    if (path === "/api/rota/acompanhamento" && req.method === "GET") {
      const id = url.searchParams.get("id");
      const route = await query(
        "SELECT dia,expira,concluido FROM rotas WHERE id=?",
        id,
      ).first();
      if (!route) return reply({ error: "Roteiro não encontrado." }, 404);
      const [paradas, posicao, base] = await Promise.all([
        list(
          `SELECT p.cliente,p.ordem,p.feito,p.adiado,p.lat,p.lng,c.nome,c.endereco,
          c.lat AS cliente_lat,c.lng AS cliente_lng,p.litros,p.detergente,p.valor_hcp,p.valor_cliente
          FROM paradas p JOIN clientes c ON c.id=p.cliente WHERE p.rota=? ORDER BY p.ordem`,
          id,
        ),
        query(
          "SELECT lat,lng,precisao,atualizado FROM localizacao_motorista WHERE rota=?",
          id,
        ).first(),
        db.prepare("SELECT endereco,lat,lng FROM base").first(),
      ]);
      return reply({ route, paradas, posicao, base, today });
    }
    if (path === "/api/painel")
      return reply({
        today,
        base: await db.prepare("SELECT * FROM base").first(),
        clientes: await list(
          "SELECT clientes.*,nomes_ovu.original,date(ultima,'+'||dias||' days') vence FROM clientes LEFT JOIN nomes_ovu USING(id) ORDER BY vence IS NULL,vence,nome",
        ),
        rotas: await list(
          "SELECT r.*,p.cliente,p.ordem,p.feito,p.adiado,p.lat,p.lng FROM rotas r JOIN paradas p ON p.rota=r.id ORDER BY dia DESC, ordem",
        ),
      });
    if (path === "/api/cliente" && body) {
      if (body.excluir === true) {
        if (!Number.isSafeInteger(body.id))
          return reply({ error: "Cliente inválido." }, 400);
        const result = await query(
          `UPDATE clientes SET excluido_em=datetime('now')
           WHERE id=? AND excluido_em IS NULL AND NOT EXISTS (
             SELECT 1 FROM paradas p JOIN rotas r ON r.id=p.rota
             WHERE p.cliente=clientes.id AND p.feito IS NULL AND p.adiado IS NULL
             AND r.concluido IS NULL AND r.expira>=?
           )`,
          body.id,
          today,
        ).run();
        return result.meta.changes
          ? reply(true)
          : reply(
              {
                error:
                  "Cliente indisponível ou com coleta pendente em um roteiro ativo.",
              },
              409,
            );
      }
      const {
        id,
        nome,
        regiao,
        dias,
        ultima,
        endereco,
        contato,
        obs,
        cep,
        rua,
        numero,
        cidade,
        pix,
        valor_pix,
        horario,
      } = body;
      if (
        typeof nome !== "string" ||
        !nome.trim() ||
        (dias !== null && (!Number.isInteger(dias) || dias < 1)) ||
        (cep && !/^\d{5}-?\d{3}$/.test(cep)) ||
        (horario && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(horario)) ||
        (valor_pix != null &&
          (!Number.isSafeInteger(valor_pix) || valor_pix < 0))
      )
        return reply({ error: "Revise os campos" }, 400);
      const fields = {
        nome,
        regiao,
        dias,
        ultima,
        endereco,
        contato,
        obs,
        cep,
        rua,
        numero,
        cidade,
        pix,
        valor_pix,
        ...(horario !== undefined ? { horario: horario || null } : {}),
      };
      const keys = Object.keys(fields);
      const saved = await query(
        "INSERT INTO clientes(id," +
          keys.join(",") +
          ") VALUES(" +
          Array(keys.length + 1)
            .fill("?")
            .join(",") +
          ") ON CONFLICT(id) DO UPDATE SET lat=CASE WHEN coalesce(clientes.endereco,'')=coalesce(excluded.endereco,'') THEN clientes.lat END,lng=CASE WHEN coalesce(clientes.endereco,'')=coalesce(excluded.endereco,'') THEN clientes.lng END,fonte=CASE WHEN coalesce(clientes.endereco,'')<>coalesce(excluded.endereco,'') THEN 'Administração' ELSE clientes.fonte END," +
          keys.map((k) => k + "=excluded." + k).join(","),
        id,
        ...Object.values(fields).map((v) => v ?? null),
      ).run();
      if (
        body.ponto &&
        Number.isFinite(body.ponto.lat) &&
        Number.isFinite(body.ponto.lng) &&
        Math.abs(body.ponto.lat) <= 90 &&
        Math.abs(body.ponto.lng) <= 180
      )
        await query(
          "UPDATE clientes SET lat=?,lng=?,fonte='Administração' WHERE id=?",
          body.ponto.lat,
          body.ponto.lng,
          id ?? saved.meta.last_row_id,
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
            "INSERT INTO rotas(id,dia,minutos,expira) VALUES(?,?,?,date(?,'+2 days'))",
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
    if (path === "/api/cep" && req.method === "GET") {
      const cep = url.searchParams.get("cep");
      if (!/^\d{8}$/.test(cep || ""))
        return reply({ error: "Informe oito dígitos." }, 400);
      try {
        const response = await fetch(
          "https://viacep.com.br/ws/" + cep + "/json/",
          { signal: AbortSignal.timeout(5000) },
        );
        if (!response.ok) throw Error();
        const result = await response.json();
        if (result.erro) return reply({ error: "CEP não encontrado." }, 404);
        return reply({
          rua: result.logradouro,
          bairro: result.bairro,
          cidade: result.localidade + " - " + result.uf,
        });
      } catch {
        return reply(
          {
            error:
              "ViaCEP indisponível. Você pode preencher o endereço manualmente.",
          },
          502,
        );
      }
    }
    if (path === "/api/rota/ordem" && body) {
      const { id, ids, anterior } = body;
      if (
        ![ids, anterior].every(
          (v) =>
            Array.isArray(v) && v.length > 0 && v.every(Number.isSafeInteger),
        ) ||
        ids.length !== anterior.length ||
        new Set(ids).size !== ids.length ||
        !ids.every((cliente) => anterior.includes(cliente))
      )
        return reply({ error: "Ordem inválida." }, 400);
      const result = await query(
        `
        WITH anteriores AS MATERIALIZED (
          SELECT cliente, ordem FROM paradas WHERE rota=? AND feito IS NULL AND adiado IS NULL ORDER BY ordem
        ), posicoes AS MATERIALIZED (
          SELECT ordem, row_number() OVER (ORDER BY ordem)-1 AS posicao FROM anteriores
        )
        UPDATE paradas SET ordem=(SELECT ordem FROM posicoes JOIN json_each(?) ON key=posicao WHERE value=paradas.cliente)
        WHERE rota=? AND cliente IN (SELECT cliente FROM anteriores)
          AND (SELECT json_group_array(cliente) FROM anteriores)=?
          AND EXISTS (SELECT 1 FROM rotas WHERE id=? AND concluido IS NULL AND expira>=?)
      `,
        id,
        JSON.stringify(ids),
        id,
        JSON.stringify(anterior),
        id,
        today,
      ).run();
      return result.meta.changes
        ? reply(true)
        : reply(
            {
              error:
                "As paradas mudaram. Atualize o roteiro e tente novamente.",
            },
            409,
          );
    }
    if (path === "/api/encerrar" && body) {
      await db.batch([
        query("UPDATE rotas SET expira='' WHERE id=?", body.id),
        query(
          "DELETE FROM paradas WHERE rota=? AND feito IS NULL AND adiado IS NULL",
          body.id,
        ),
      ]);
      return reply(true);
    }
    return reply({}, 404);
  },
};

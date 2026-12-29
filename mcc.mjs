export function readPaid(buffer) {
  let html;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    html = new TextDecoder("windows-1252").decode(buffer);
  }
  const fail = () => {
    throw Error(
      "Verifique o formato e o total do relatório de Contas Pagas do MCC.",
    );
  };
  const rows = html
    .split(/<tr\b[^>]*>/i)
    .slice(1)
    .map((row) =>
      Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), (m) =>
        m[1]
          .replace(/<[^>]*>/g, "")
          .replace(/&nbsp;?/gi, " ")
          .replaceAll("&amp;", "&")
          .trim(),
      ),
    );
  const headers = [
    "Vencimento",
    "Pagamento",
    "Data movimento",
    "Documento",
    "Descrição",
    "Nome",
    "Valor",
    "Observações",
  ];
  if (
    !/^(?:relatório de )?contas pagas$/i.test(rows[0]?.[0]) ||
    rows[2]?.length !== headers.length ||
    headers.some((h, i) => h.toLowerCase() !== rows[2][i].toLowerCase()) ||
    rows.length < 5
  )
    fail();
  function cents(s) {
    if (!/^R\$\s*-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d\d$/.test(s)) fail();
    let n = Number(s.replace(/[^0-9-]/g, ""));
    if (!Number.isSafeInteger(n)) fail();
    return n;
  }
  const footer = rows.pop();
  if (footer.slice(0, 3).some((v) => /\d{2}\/\d{2}\/\d{4}/.test(v))) fail();
  const total = cents(footer[6]);
  const entries = rows.slice(3).map((c) => {
    if (c.length !== 8) fail();
    for (const date of c.slice(0, 3)) {
      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(date)) fail();
      const iso = date.split("/").reverse().join("-");
      const parsed = new Date(iso);
      if (
        !Number.isFinite(parsed.valueOf()) ||
        parsed.toISOString().slice(0, 10) !== iso
      )
        fail();
    }
    return { cells: c, value: cents(c[6]) };
  });
  if (entries.reduce((a, b) => a + BigInt(b.value), 0n) !== BigInt(total))
    fail();
  return { entries, period: rows[1][0] };
}

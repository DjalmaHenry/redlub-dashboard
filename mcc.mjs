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
  if (
    !/contas pagas/i.test(rows[0]?.[0]) ||
    !/^Vencimento$/i.test(rows[2]?.[0]) ||
    rows.length < 5
  )
    fail();
  function cents(s) {
    if (!/^R\$\s*-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d\d$/.test(s)) fail();
    let n = Number(s.replace(/[^0-9-]/g, ""));
    if (!Number.isSafeInteger(n)) fail();
    return n;
  }
  const total = cents(rows.pop()[6]);
  const entries = rows.slice(3).map((c) => {
    if (c.length !== 8) fail();
    return { cells: c, value: cents(c[6]) };
  });
  if (entries.reduce((a, b) => a + b.value, 0) !== total) fail();
  return { entries, period: rows[1][0] };
}

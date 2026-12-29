import { test } from "node:test";
import assert from "node:assert/strict";
import { readPaid } from "./mcc.mjs";
const row = (...cells) =>
  "<tr>" + cells.map((c) => "<td>" + c + "</td>").join("") + "</tr>";
const header =
  row("Relatório de Contas Pagas") +
  row("Período") +
  row(
    "Vencimento",
    "Pagamento",
    "Data movimento",
    "Documento",
    "Descrição",
    "Nome",
    "Valor",
    "Observações",
  );
const line = row(
  "29/02/2024",
  "01/03/2024",
  "01/02/2024",
  "",
  "Teste",
  "",
  "R$ 1.234,56",
  "",
);
const footer = row("", "", "", "", "", "", "R$ 2.469,12", "");
const report = header + line + line + footer;
for (const encoding of ["utf8", "latin1"])
  test(encoding, () =>
    assert.deepEqual(
      readPaid(Buffer.from(report, encoding)).entries.map((r) => r.value),
      [123456, 123456],
    ),
  );
for (const [name, data] of Object.entries({
  "colunas trocadas": report.replace("Pagamento", "Nome"),
  "data impossível": report.replace("29/02/2024", "31/02/2024"),
  "valor inválido": report.replace("1.234,56", "1.234,5"),
  "sem total": header + line + line,
  "soma incorreta": header + line + footer,
  "outro relatório": report.replace("Contas Pagas", "Contas Recebidas"),
  "coluna ausente": report.replace("<td>Teste</td>", ""),
}))
  test(name, () => assert.throws(() => readPaid(Buffer.from(data))));

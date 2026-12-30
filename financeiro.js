import "./financeiro.css";

export async function showFinance({ main, api, esc, openReport }) {
  const money = (cents) =>
    (cents / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Recife",
  });
  const date = (value) => (value ? value.split("-").reverse().join("/") : "—");
  let tipo = "despesa";
  let selected;
  let entries = [];
  let filtered = [];
  let loaded = false;
  main.innerHTML = `<section class="finance">
    <h1>Financeiro</h1>
    <div class="fin-tabs" aria-label="Tipo de lançamento">
      <button type="button" data-kind="despesa" aria-pressed="true">Despesas</button>
      <button type="button" data-kind="receita" aria-pressed="false">Receitas</button>
      <button type="button" data-kind="dashboard" aria-pressed="false">Dashboard</button>
      <button type="button" data-action="report">Abrir relatório do MCC</button>
    </div>
    <div class="fin-filters">
      <label>De<input type="date" data-filter="from" value="${today.slice(0, 7)}-01"></label>
      <label>Até<input type="date" data-filter="to"></label>
      <label>Data<select data-filter="date"><option value="movimento">Movimento</option><option value="prazo">Pagamento ou vencimento</option><option value="todas">Todas as datas</option></select></label>
      <label>Conta<select data-filter="account"><option value="">Todas as contas</option></select></label>
      <label>Situação<select data-filter="status"><option value="">Todos</option><option value="aberto">Em aberto</option><option value="baixado">Baixados</option></select></label>
      <label>Ordem<select data-filter="order"><option value="movimento">Data de movimento</option><option value="prazo">Pagamento ou vencimento</option><option value="documento">Documento</option><option value="descricao">Descrição</option><option value="pessoa">Pessoa</option><option value="valor_centavos">Valor</option><option value="situacao">Situação</option><option value="observacao">Observação</option></select></label>
    </div>
    <div class="fin-actions">
      <button type="button" data-action="new">Incluir nova despesa</button>
      <button type="button" data-action="installments">Incluir parcelamento</button>
      <button type="button" data-action="edit">Alterar</button>
      <button type="button" data-action="exclude">Excluir</button>
      <button type="button" data-action="settle">Baixar</button>
      <button type="button" data-action="reload">Atualizar</button>
      <label>Localizar<input type="search" data-filter="search" placeholder="Descrição, pessoa ou documento"></label>
    </div>
    <p data-status role="status">Carregando lançamentos…</p>
    <div data-table></div>
    <dialog aria-labelledby="fin-title"></dialog>
  </section>`;
  const root = main.querySelector(".finance");
  const dialog = root.querySelector("dialog");
  const status = root.querySelector("[data-status]");
  const filter = (name) => root.querySelector(`[data-filter="${name}"]`);
  const action = (name) => root.querySelector(`[data-action="${name}"]`);
  const prazo = (item) => item.liquidacao || item.vencimento;
  const situation = (item) =>
    item.liquidacao
      ? item.tipo === "despesa"
        ? "Pago"
        : "Recebido"
      : item.tipo === "despesa"
        ? "A pagar"
        : "A receber";
  const accounts = () =>
    [...new Set(entries.map((item) => item.conta).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, "pt-BR"),
    );
  const optionList = (values) =>
    values.map((value) => `<option value="${esc(value)}"></option>`).join("");
  function paint() {
    const from = filter("from").value,
      to = filter("to").value;
    const query = filter("search").value.trim().toLocaleLowerCase("pt-BR");
    const order = filter("order").value;
    const key = (item) =>
      order === "prazo"
        ? prazo(item)
        : order === "situacao"
          ? situation(item)
          : item[order];
    const inRange = (value) =>
      value && (!from || value >= from) && (!to || value <= to);
    filtered = entries
      .filter((item) => {
        if (
          (tipo !== "dashboard" && item.tipo !== tipo) ||
          (filter("account").value && item.conta !== filter("account").value)
        )
          return false;
        if (
          filter("status").value &&
          filter("status").value !== (item.liquidacao ? "baixado" : "aberto")
        )
          return false;
        const mode = filter("date").value;
        const dates =
          mode === "todas"
            ? [item.movimento, item.vencimento, item.liquidacao]
            : [mode === "prazo" ? prazo(item) : item.movimento];
        if ((from || to) && !dates.some(inRange)) return false;
        return [
          item.descricao,
          item.pessoa,
          item.documento,
          item.observacao,
        ].some((value) =>
          String(value ?? "")
            .toLocaleLowerCase("pt-BR")
            .includes(query),
        );
      })
      .sort((a, b) =>
        order === "valor_centavos"
          ? key(a) - key(b)
          : String(key(a) ?? "").localeCompare(String(key(b) ?? ""), "pt-BR"),
      );
    if (!filtered.some((item) => item.id === selected)) selected = undefined;
    const row = filtered.find((item) => item.id === selected);
    action("edit").disabled = action("exclude").disabled = !row;
    action("settle").disabled = !row || !!row.liquidacao;
    action("new").disabled = !loaded;
    action("new").textContent = `Incluir nova ${tipo}`;
    const headers = [
      "Data",
      "Pgto./vcto.",
      "Documento",
      tipo === "despesa" ? "Descrição da despesa" : "Descrição da receita",
      tipo === "despesa" ? "Fornecedor" : "Cliente",
      "Valor",
      "Situação",
      "Observação",
    ];
    const table = root.querySelector("[data-table]");
    if (tipo === "dashboard") {
      for (const name of ["new", "edit", "exclude", "settle"])
        action(name).hidden = true;
      table.innerHTML = loaded
        ? '<dl class="fin-totals">' +
          ["Pago", "Recebido", "A pagar", "A receber"]
            .map((label) => {
              const total = filtered
                .filter((item) => situation(item) === label)
                .reduce((sum, item) => sum + item.valor_centavos, 0);
              return `<div><dt>${label}</dt><dd>${money(total)}</dd></div>`;
            })
            .join("") +
          "</dl>"
        : "";
      if (loaded) status.textContent = `${filtered.length} lançamentos`;
      return;
    }
    for (const name of ["new", "edit", "exclude", "settle"])
      action(name).hidden = false;
    const body = filtered
      .map((item, index) => {
        const cells = [
          date(item.movimento),
          date(prazo(item)),
          item.documento,
          item.descricao,
          item.pessoa,
          money(item.valor_centavos) +
            (item.total_parcelas
              ? ` · ${item.numero_parcela}/${item.total_parcelas}`
              : ""),
          situation(item),
          item.observacao,
        ];
        return `<tr data-row="${index}" class="${item.id === selected ? "selected" : ""}">
        ${cells.map((cell, i) => `<td data-label="${headers[i]}">${i === 3 ? `<button class="fin-select" aria-pressed="${item.id === selected}">${esc(cell || "Sem descrição")}</button>` : esc(cell || "—")}</td>`).join("")}
      </tr>`;
      })
      .join("");
    if (loaded)
      status.textContent = `${filtered.length} lançamentos · ${money(filtered.reduce((total, item) => total + item.valor_centavos, 0))}`;
    table.innerHTML = filtered.length
      ? `<div class="fin-table"><table><thead><tr>${headers.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`
      : loaded
        ? "<p>Nenhum lançamento para os filtros selecionados.</p>"
        : "";
  }
  async function load() {
    try {
      ({ lancamentos: entries } = await api("financeiro"));
      loaded = true;
      const old = filter("account").value;
      filter("account").innerHTML =
        '<option value="">Todas as contas</option>' +
        accounts()
          .map((account) => `<option>${esc(account)}</option>`)
          .join("");
      if (accounts().includes(old)) filter("account").value = old;
      paint();
    } catch (error) {
      status.textContent = error.message;
    }
  }
  function editor(item, mode) {
    const installments = mode === "installments";
    const editing = !!item;
    const expense = tipo === "despesa";
    const field = (label, name, v = "", type = "text", attrs = "") =>
      `<label>${label}<input type="${type}" name="${name}" value="${esc(v)}" ${attrs}></label>`;
    dialog.innerHTML = `<form>
      <h2 id="fin-title">${mode === "exclude" ? "Excluir lançamento" : mode === "settle" ? "Baixar lançamento" : editing ? "Alterar " + tipo : "Nova " + tipo}</h2>
      ${
        mode === "exclude"
          ? `<p>Excluir ${esc(item.descricao)} de ${money(item.valor_centavos)}?</p>`
          : mode === "settle"
            ? field(
                "Conta",
                "conta",
                item.conta,
                "text",
                "required list=fin-accounts",
              ) +
              field("Data da baixa", "liquidacao", today, "date", "required")
            : `
      <div class="fin-form">
        ${field(expense ? "Conta origem" : "Conta destino", "conta", item?.conta || "Caixa Interno", "text", "required list=fin-accounts")}
        ${field("Documento", "documento", item?.documento)}
        ${field("Data movimento", "movimento", item?.movimento || today, "date", "required")}
        ${field(expense ? "Despesa referente a" : "Receita referente a", "descricao", item?.descricao, "text", "required list=fin-items")}
        ${field(expense ? "Fornecedor (Credor)" : "Cliente (Devedor)", "pessoa", item?.pessoa, "text", "list=fin-people")}
        ${field(installments ? "Valor da parcela (R$)" : "Valor (R$)", "valor", editing ? (item.valor_centavos / 100).toFixed(2).replace(".", ",") : "", "text", 'required inputmode="decimal"')}
        ${
          installments
            ? `<label>Nº de parcelas<input name="quantidade" type="number" min="2" max="120" value="2" required></label>
        <label>Periodicidade<select name="periodicidade">
        <option value="mensal">Mensal</option><option value="diaria">Diária</option>
        <option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option>
        <option value="bimestral">Bimestral</option><option value="trimestral">Trimestral</option>
        <option value="semestral">Semestral</option><option value="anual">Anual</option>
        </select></label><label><input type="checkbox" name="movimento_no_vencimento"> Usar o vencimento como data de movimento</label>`
            : ""
        }
        <label>Situação<select name="situacao"><option value="liquidado">${expense ? "Pago" : "Recebido"}</option><option value="aberto">${expense ? "A pagar" : "A receber"}</option></select></label>
        ${field(installments ? "Primeiro vencimento" : "Vencimento", "vencimento", item?.vencimento || today, "date", "required")}
        ${field(expense ? "Data pagamento" : "Data recebimento", "liquidacao", item?.liquidacao || today, "date")}
        ${field("Observações", "observacao", item?.observacao)}
      </div>`
      }
      <datalist id="fin-accounts">${optionList(accounts())}</datalist>
      <datalist id="fin-items">${optionList([
        ...new Set(
          entries
            .filter((record) => record.tipo === tipo)
            .map((record) => record.descricao)
            .filter(Boolean),
        ),
      ])}</datalist>
      <datalist id="fin-people">${optionList([
        ...new Set(
          entries
            .filter((record) => record.tipo === tipo)
            .map((record) => record.pessoa)
            .filter(Boolean),
        ),
      ])}</datalist>
      <p role="alert"></p>
      <div class="fin-actions"><button type="button" data-cancel>Cancelar</button><button type="submit">${mode === "exclude" ? "Excluir" : "Confirmar"}</button></div>
    </form>`;
    const form = dialog.querySelector("form");
    const situationField = form.elements.situacao;
    if (situationField) {
      situationField.value =
        installments || (editing && !item.liquidacao) ? "aberto" : "liquidado";
      if (installments) situationField.closest("label").hidden = true;
      const syncDate = () => {
        const open = situationField.value === "aberto";
        form.elements.liquidacao.closest("label").hidden = open;
        form.elements.liquidacao.required = !open;
      };
      syncDate();
      situationField.onchange = syncDate;
    }
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    form.onsubmit = async (event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      const submit = form.querySelector('[type="submit"]');
      try {
        let body;
        if (mode === "exclude") body = { id: item.id, excluir: true };
        else if (mode === "settle")
          body = {
            ...item,
            conta: fields.conta,
            liquidacao: fields.liquidacao,
          };
        else {
          const raw = fields.valor.trim();
          if (!/^\d+(?:,\d{1,2})?$|^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(raw))
            throw Error("Informe o valor em reais e centavos, como 125,90.");
          const [reais, centavos = ""] = raw.replaceAll(".", "").split(",");
          const valor_centavos =
            Number(reais) * 100 + Number(centavos.padEnd(2, "0"));
          if (valor_centavos <= 0 || !Number.isSafeInteger(valor_centavos))
            throw Error("Informe um valor válido maior que zero.");
          const { valor, situacao, ...record } = fields;
          body = {
            ...record,
            id: item?.id,
            tipo,
            valor_centavos,
            liquidacao: situacao === "aberto" ? null : record.liquidacao,
          };
          if (installments) {
            body.parcelamento = {
              quantidade: Number(fields.quantidade),
              periodicidade: fields.periodicidade,
              movimento_no_vencimento: fields.movimento_no_vencimento === "on",
            };
          }
        }
        submit.disabled = true;
        await api("financeiro", body);
        dialog.close();
        await load();
      } catch (error) {
        form.querySelector("[role=alert]").textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    };
    dialog.showModal();
  }
  root.addEventListener("input", (event) => {
    if (event.target.matches("[data-filter]")) paint();
  });
  root.addEventListener("click", (event) => {
    const kind = event.target.closest("[data-kind]");
    if (kind) {
      tipo = kind.dataset.kind;
      for (const button of root.querySelectorAll("[data-kind]"))
        button.setAttribute("aria-pressed", String(button === kind));
      selected = undefined;
      paint();
    }
    const row = event.target.closest("[data-row]");
    if (row) {
      selected = filtered[Number(row.dataset.row)].id;
      for (const candidate of root.querySelectorAll("[data-row]")) {
        candidate.classList.toggle("selected", candidate === row);
        candidate
          .querySelector(".fin-select")
          .setAttribute("aria-pressed", String(candidate === row));
      }
      action("edit").disabled = action("exclude").disabled = false;
      action("settle").disabled =
        !!filtered[Number(row.dataset.row)].liquidacao;
    }
    const command = event.target.closest("[data-action]")?.dataset.action;
    if (!command) return;
    const item = filtered.find((record) => record.id === selected);
    if (command === "report") openReport();
    if (command === "reload") load();
    if (command === "new" && loaded) editor();
    if (command === "installments" && loaded && tipo !== "dashboard")
      editor(undefined, "installments");
    if (item && command === "edit") editor(item);
    if (item && command === "exclude") editor(item, "exclude");
    if (item && command === "settle" && !item.liquidacao)
      editor(item, "settle");
  });
  root.addEventListener("dblclick", (event) => {
    const row = event.target.closest("[data-row]");
    if (row) editor(filtered[Number(row.dataset.row)]);
  });
  paint();
  await load();
}

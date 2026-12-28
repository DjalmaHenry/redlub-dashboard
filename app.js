import {
  createElement,
  Truck,
  Users,
  Route,
  ClipboardList,
  LogOut,
  CalendarClock,
  MapPinOff,
  ClockAlert,
  Search,
  Plus,
  FileText,
  ArrowRight,
  MapPinned,
} from "lucide";
function icon(target, shape) {
  const el = createElement(shape);
  el.setAttribute("aria-hidden", "true");
  target.prepend(el);
}
import "./style.css";
import L from "leaflet";
import QR from "qrcode";
import { jsPDF } from "jspdf";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  dialog = $("dialog");
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const date = (v) => (v ? v.split("-").reverse().join("/") : "—");
const token = location.hash.slice(1);
let data,
  day,
  region = "",
  status = "Vencidos",
  search = "",
  minutes = 480,
  chosen = [],
  map,
  view = "Coletas";
const point = (c) =>
  c.lat != null && c.lng != null && !c.fonte?.includes("revisar");
const xy = (c) => [c.lat, c.lng];
const client = (id) => data.clientes.find((c) => c.id === id);
const link = (id) => location.origin + "/#" + id;
async function api(path, body) {
  const r = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: token
      ? { "X-Rota": token }
      : { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await r.json();
  if (!r.ok) throw Error(json.error || "Falha ao salvar");
  return json;
}
window.onunhandledrejection = (e) => alert(e.reason.message);
async function start() {
  if (token) return driver();
  sessionStorage.removeItem("keyAdmin");
  try {
    data = await api("painel");
  } catch (e) {
    return login();
  }
  day ??= data.today;
  $("nav").innerHTML = [
    "Coletas",
    "Clientes",
    "Roteiros",
    "Recolhimentos",
    "Sair",
  ]
    .map(
      (v) =>
        '<button class="' +
        (v === view ? "active" : "") +
        '">' +
        v +
        "</button>",
    )
    .join("");
  $("nav")
    .querySelectorAll("button")
    .forEach((b, i) =>
      icon(b, [Truck, Users, Route, ClipboardList, LogOut][i]),
    );
  $("nav").onclick = async (e) => {
    const target = e.target.closest("button");
    if (!target) return;
    view = target.textContent;
    if (view === "Sair") {
      await api("sair", {});
      location.reload();
      return;
    }
    status = view === "Clientes" ? "Todos" : "Vencidos";
    region = search = "";
    chosen = [];
    start();
  };
  if (view === "Recolhimentos") return records(day.slice(0, 7));
  if (view === "Roteiros") return historyView();
  const regions = [
    ...new Set(
      data.clientes.map((c) => c.regiao?.trim().toLowerCase()).filter(Boolean),
    ),
  ].sort();
  main.innerHTML =
    "<h1>" +
    view +
    '</h1><section></section><div class="row"><input id="q" placeholder="Buscar cliente" value="' +
    esc(search) +
    '"><select id="region"><option value="">Todas as regiões</option>' +
    regions.map((v) => "<option>" + esc(v) + "</option>").join("") +
    '</select><input type="date" id="day" value="' +
    day +
    '"><button id="add">Novo cliente</button></div><div class="layout"><div class="scroll"></div><div id="map"></div></div><footer></footer>';
  icon($("#add"), Plus);
  icon($("#q").parentElement, Search);
  $("#q").setAttribute("aria-label", "Buscar cliente");
  $("#day").setAttribute("aria-label", "Data de referência");
  $("#region").setAttribute("aria-label", "Região");
  $("#region").value = region;
  $("#region").onchange = (e) => {
    region = e.target.value;
    chosen = [];
    draw();
  };
  $("#day").onchange = (e) => {
    day = e.target.value || data.today;
    chosen = [];
    draw();
  };
  $("#q").oninput = (e) => {
    search = e.target.value;
    draw();
  };
  $("#add").onclick = () => edit({});
  draw();
}
function login(initial) {
  $("nav").innerHTML = "";
  const fields = initial
    ? '<h1>Crie sua senha</h1><small>Use pelo menos 9 caracteres, com pelo menos 6 diferentes.</small><label>Nova senha<input type="password" name="nova" required minlength="9" maxlength="256" autocomplete="new-password"></label><label>Confirme a senha<input name="confirmar" type="password" required autocomplete="new-password"></label>'
    : '<h1>Gestão de coletas</h1><label>Usuário<input name="login" required autocomplete="username"></label><label>Senha<input type="password" name="senha" required autocomplete="current-password"></label>';
  main.innerHTML =
    '<form class="login"><img width="190" src="/redlub.png" alt="RedLub Recioleo">' +
    fields +
    '<button class="primary">' +
    (initial ? "Salvar senha e entrar" : "Entrar") +
    '</button><output role="alert"></output></form>';
  icon($(".login button"), ArrowRight);
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    const button = $("form button");
    button.disabled = true;
    try {
      if (initial && values.nova !== values.confirmar)
        throw Error("As senhas devem ser iguais.");
      const result = await api(
        "login",
        initial ? { ...initial, nova: values.nova } : values,
      );
      if (result.trocar) return login(values);
      await start();
    } catch (err) {
      $("output").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
}
function displayMap(items, route = []) {
  map?.remove();
  map = L.map("map").setView(xy(data.base), 11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap",
    maxZoom: 19,
  }).addTo(map);
  const pin = (c, n) =>
    L.marker(xy(c), {
      icon: L.divIcon({
        className: "",
        iconSize: [28, 28],
        html:
          '<span class="pin ' +
          (n ? "" : "black") +
          '">' +
          (n || "") +
          "</span>",
      }),
    })
      .addTo(map)
      .bindTooltip(esc(c.nome || data.base.endereco));
  pin(data.base, "R");
  for (const c of items.filter(point))
    pin(c, route.findIndex((x) => x.id === c.id) + 1).on("click", () =>
      view === "Roteiros" ? null : toggle(c),
    );
  const line = [data.base, ...route.filter(point)].map(xy);
  if (line.length > 1)
    L.polyline(line, { color: "#006743", dashArray: "6 6" }).addTo(map);
  map.fitBounds([xy(data.base), ...items.filter(point).map(xy)], {
    padding: [32, 32],
    maxZoom: 14,
  });
  if (view !== "Roteiros")
    map.on("click", (e) => edit({ lat: e.latlng.lat, lng: e.latlng.lng }));
}
const busy = (c) => data.rotas.some((r) => r.cliente === c.id && !r.feito);
function toggle(c) {
  if (busy(c)) return alert("Já programado");
  if (!point(c)) return edit(c);
  chosen = chosen.includes(c) ? chosen.filter((x) => x !== c) : [...chosen, c];
  draw();
}
function distance(a, b) {
  return Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 110);
}
function travel(a, b) {
  return Math.ceil((distance(a, b) * 1.4 * 60) / 18) + 15;
}
function estimate(list) {
  return list.reduce((m, c, i) => m + travel(list[i - 1] || data.base, c), 0);
}
function draw() {
  const all = data.clientes.filter(
    (c) =>
      (!region || c.regiao?.trim().toLowerCase() === region) &&
      c.nome.toLowerCase().includes(search.toLowerCase()),
  );
  const groups = {
    Todos: all,
    Vencidos: all.filter((c) => c.vence && c.vence < day),
    "Vencem na data": all.filter((c) => c.vence === day),
    "Sem localização": all.filter((c) => !point(c)),
  };
  $("section").innerHTML = Object.entries(groups)
    .map(
      ([k, v]) =>
        '<button class="' +
        (status === k ? "active" : "") +
        '"><strong>' +
        v.length +
        "</strong>" +
        k +
        "</button>",
    )
    .join("");
  $("section")
    .querySelectorAll("button")
    .forEach((b, i) => {
      icon(b, [Users, ClockAlert, CalendarClock, MapPinOff][i]);
      b.setAttribute("aria-pressed", b.classList.contains("active"));
    });
  $("section")
    .querySelectorAll("button")
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          status = Object.keys(groups)[i];
          chosen = [];
          draw();
        }),
    );
  const items = groups[status],
    scroll = $(".scroll"),
    pos = scroll.scrollTop;
  scroll.innerHTML =
    "<table><thead><tr><th></th><th>Cliente</th><th>Última coleta</th><th>Próxima</th></tr></thead><tbody>" +
    items
      .map(
        (c) =>
          '<tr><td><input type="checkbox" aria-label="Selecionar" ' +
          (chosen.includes(c) ? "checked" : "") +
          "></td><td><b>" +
          esc(c.nome) +
          "</b><small>" +
          esc(c.regiao) +
          " " +
          (busy(c) ? " · Programado" : point(c) ? "" : " · Localizar") +
          "</small></td><td>" +
          date(c.ultima) +
          "</td><td>" +
          (c.vence && c.vence < day
            ? '<span class="late">' + date(c.vence) + "</span>"
            : date(c.vence)) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table>";
  if (!items.length)
    scroll.insertAdjacentHTML(
      "beforeend",
      "<p>Nenhum cliente para esses filtros.</p>",
    );
  scroll.scrollTop = pos;
  document
    .querySelectorAll("tbody tr")
    .forEach(
      (tr, i) =>
        (tr.onclick = (e) =>
          e.target.matches("input") ? toggle(items[i]) : edit(items[i])),
    );
  displayMap(items, chosen);
  const total = estimate(chosen);
  $("footer").innerHTML =
    "<div><b>" +
    chosen.length +
    " paradas · " +
    Math.floor(total / 60) +
    "h " +
    (total % 60) +
    ' min</b><small>Saída de Paulista · 15 min por coleta · trânsito estimado</small></div><label>Minutos disponíveis<input id="duration" type="number" min="15" max="1440" value="' +
    minutes +
    '"></label><button id="suggest">Sugerir ordem</button><button class="primary" id="pdf" ' +
    (!chosen.length || total > minutes || day < data.today ? "disabled" : "") +
    ">Criar roteiro e PDF</button>";
  icon($("#suggest"), Route);
  icon($("#pdf"), FileText);
  icon($("footer div"), MapPinned);
  $("#duration").onchange = (e) => {
    minutes = Math.max(15, Math.min(1440, Number(e.target.value)));
    draw();
  };
  $("#suggest").onclick = () => {
    let pool = chosen.length
      ? [...chosen]
      : items.filter((c) => point(c) && !busy(c) && c.vence && c.vence <= day);
    chosen = [];
    while (pool.length && chosen.length < 60) {
      const last = chosen.at(-1) || data.base;
      pool.sort((a, b) => distance(last, a) - distance(last, b));
      if (estimate(chosen) + travel(last, pool[0]) > minutes) break;
      chosen.push(pool.shift());
    }
    if (!chosen.length)
      alert(
        "Nenhuma coleta localizada cabe no período. Confira os endereços e o tempo disponível.",
      );
    draw();
  };
  $("#pdf").onclick = async (e) => {
    e.target.disabled = true;
    try {
      const id = await api("rota", {
        dia: day,
        ids: chosen.map((c) => c.id),
        minutos: total,
      });
      await pdf(id, day, chosen);
      chosen = [];
      view = "Roteiros";
      await start();
    } finally {
      e.target.disabled = false;
    }
  };
}
function edit(c) {
  const fields = {
    nome: "Cliente",
    regiao: "Região",
    ultima: "Última coleta",
    dias: "Intervalo em dias",
    contato: "Contato",
    obs: "Observações",
    endereco: "Endereço",
    lat: "Latitude",
    lng: "Longitude",
  };
  dialog.innerHTML =
    "<form>" +
    Object.entries(fields)
      .map(
        ([k, title]) =>
          "<label>" +
          title +
          '<input name="' +
          k +
          '" value="' +
          esc(c[k]) +
          '" ' +
          (k === "nome"
            ? "required"
            : k === "ultima"
              ? 'type="date"'
              : k === "dias"
                ? 'type="number" min="1"'
                : ["lat", "lng"].includes(k)
                  ? 'type="number" step="any"'
                  : "") +
          "></label>",
      )
      .join("") +
    '<div class="row"><a target="_blank" href="https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent([c.nome, c.regiao, "PE"].join(" ")) +
    '">Google Maps</a><button type="button">Cancelar</button><button class="primary">Salvar</button></div></form>';
  dialog.showModal();
  $("dialog button").onclick = () => dialog.close();
  $("dialog form").onsubmit = async (e) => {
    e.preventDefault();
    const obj = Object.fromEntries(new FormData(e.target));
    for (const k of ["dias", "lat", "lng"])
      obj[k] = obj[k] ? Number(obj[k]) : null;
    await api("cliente", {
      ...obj,
      id: c.id || null,
      ultima: obj.ultima || null,
    });
    dialog.close();
    chosen = [];
    await start();
  };
}
async function pdf(id, dia, list) {
  const doc = new jsPDF();
  const qr = await QR.toDataURL(link(id), { width: 350 });
  doc.setFontSize(24);
  doc.text("RedLub   /   " + date(dia), 15, 24);
  doc.addImage(qr, "PNG", 150, 8, 45, 45);
  doc.setFontSize(10);
  doc.text("Saída: " + data.base.endereco, 15, 37, { maxWidth: 130 });
  doc.text("Ordem sugerida   |   " + list.length + " paradas", 15, 49);
  let y = 65;
  for (const [i, c] of list.entries()) {
    const lines = doc.splitTextToSize(
      i + 1 + ". " + c.nome + "  /  " + (c.endereco || xy(c).join(", ")),
      175,
    );
    if (y + lines.length * 5 > 280) {
      doc.addPage();
      y = 20;
    }
    doc.text(lines, 15, y);
    y += lines.length * 5 + 7;
  }
  doc.save("RedLub-" + dia + ".pdf");
}
function historyView() {
  main.innerHTML =
    '<h1>Roteiros</h1><div id="map"></div><div id="history"></div>';
  const ids = [...new Set(data.rotas.map((r) => r.id))];
  if (!ids.length) $("#history").textContent = "Nenhum roteiro criado.";
  displayMap([]);
  for (const id of ids) {
    const stops = data.rotas.filter((r) => r.id === id),
      route = stops[0],
      list = stops.map((r) => client(r.cliente));
    const done = stops
      .filter((r) => r.feito)
      .sort((a, b) => a.feito.localeCompare(b.feito))
      .map((r) => ({
        ...client(r.cliente),
        lat: r.lat ?? client(r.cliente).lat,
        lng: r.lng ?? client(r.cliente).lng,
      }));
    const a = document.createElement("article");
    a.innerHTML =
      "<h2>" +
      date(route.dia) +
      " · " +
      done.length +
      "/" +
      list.length +
      "</h2><p>" +
      done.map((c) => esc(c.nome)).join(" → ") +
      '</p><div class="row"><button>Ver sequência</button><button>PDF</button><a href="' +
      link(id) +
      '" target="_blank">Motorista</a><button>Encerrar</button></div>';
    const buttons = a.querySelectorAll("button");
    buttons[0].onclick = () => {
      displayMap(done, done);
      scrollTo(0, 0);
    };
    buttons[1].onclick = () => pdf(id, route.dia, list);
    buttons[2].onclick = async () => {
      if (confirm("Desativar o QR e liberar paradas pendentes?")) {
        await api("encerrar", { id });
        start();
      }
    };
    $("#history").append(a);
  }
}
async function driver() {
  document.body.classList.add("driver");
  let rows;
  try {
    rows = await api("dia");
  } catch {
    main.textContent = "Roteiro indisponível ou expirado.";
    return;
  }
  main.innerHTML =
    "<h1>" +
    date(rows[0]?.dia) +
    "</h1><h2>" +
    rows.filter((c) => c.feito).length +
    " de " +
    rows.length +
    " coletados</h2>";
  for (const c of rows) {
    const a = document.createElement("article"),
      dest = xy(c).join(",");
    a.innerHTML =
      "<h2>" +
      c.ordem +
      ". " +
      esc(c.nome) +
      "</h2><p>" +
      esc(c.endereco) +
      "</p>" +
      (c.feito
        ? "Coletado"
        : '<div class="row"><a href="https://www.google.com/maps/dir/?api=1&destination=' +
          dest +
          '">Google Maps</a><a href="https://waze.com/ul?ll=' +
          dest +
          '&navigate=yes">Waze</a><button class="primary">Coletado</button></div>');
    if (!c.feito)
      a.querySelector("button").onclick = async (e) => {
        if (!confirm("Confirmar coleta em " + c.nome + "?")) return;
        e.target.disabled = true;
        try {
          const gps = await new Promise((resolve) =>
            navigator.geolocation
              ? navigator.geolocation.getCurrentPosition(
                  (p) =>
                    resolve({
                      lat: p.coords.latitude,
                      lng: p.coords.longitude,
                    }),
                  () => resolve({}),
                  { timeout: 6000 },
                )
              : resolve({}),
          );
          await api("dia", { id: c.id, ...gps });
          await driver();
        } finally {
          e.target.disabled = false;
        }
      };
    main.append(a);
  }
}
async function records(month) {
  const rows = await api("recolhimentos?mes=" + month);
  if (view !== "Recolhimentos") return;
  const fields = {
    litros: "Óleo (L)",
    km: "Distância (km)",
    detergente: "Detergentes",
    motorista: "Motorista (R$)",
    cliente: "Cliente (R$)",
  };
  const keys = Object.keys(fields);
  const money = (k) => ["motorista", "cliente"].includes(k);
  const fmt = (k, v) =>
    v == null
      ? "—"
      : money(k)
        ? (v / 100).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL",
          })
        : v.toLocaleString("pt-BR");
  const cells = (r) =>
    keys.map((k) => "<td>" + fmt(k, r[k]) + "</td>").join("");
  const totals = {};
  for (const k of keys) {
    const numbers = rows.map((r) => r[k]).filter((v) => v !== null);
    totals[k] = numbers.length ? numbers.reduce((a, b) => a + b, 0) : null;
  }
  main.innerHTML =
    '<h1>Recolhimentos</h1><div class="row"><input aria-label="Mês" type="month" value="' +
    month +
    '"><button class="primary">Novo recolhimento</button></div><h2>' +
    rows.length +
    ' lançamentos</h2><div class="scroll" style="height:62vh;background:white"><table><thead><tr><th>Data</th>' +
    Object.values(fields)
      .map((v) => "<th>" + v + "</th>")
      .join("") +
    "</tr><tr><th>Mês</th>" +
    cells(totals).replaceAll("<td>", "<th>").replaceAll("</td>", "</th>") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (r) =>
          "<tr><td>" +
          date(r.dia) +
          (r.repetidos > 1 ? "<small>Data repetida</small>" : "") +
          "</td>" +
          cells(r) +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div>";
  $("main input").onchange = (e) => {
    if (e.target.value) records(e.target.value);
  };
  $("main button").onclick = () =>
    form({
      id: crypto.randomUUID(),
      dia: data.today.startsWith(month) ? data.today : month + "-01",
    });
  document
    .querySelectorAll("tbody tr")
    .forEach((tr, i) => (tr.onclick = () => form(rows[i])));
  function form(row) {
    dialog.innerHTML =
      '<form><h2>Recolhimento</h2><label>Data<input type="date" name="dia" value="' +
      row.dia +
      '" required></label>' +
      keys
        .map(
          (k) =>
            "<label>" +
            fields[k] +
            '<input name="' +
            k +
            '" type="number" min="0" step="0.01" value="' +
            (row[k] == null ? "" : row[k] / (money(k) ? 100 : 1)) +
            '"></label>',
        )
        .join("") +
      '<div class="row"><button type="button">Cancelar</button><button class="primary">Salvar</button></div></form>';
    dialog.showModal();
    $("dialog button").onclick = () => dialog.close();
    $("dialog form").onsubmit = async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.target));
      for (const k of keys)
        values[k] =
          values[k] === ""
            ? null
            : money(k)
              ? Math.round(Number(values[k]) * 100)
              : Number(values[k]);
      await api("recolhimentos", { id: row.id, ...values });
      dialog.close();
      await records(values.dia.slice(0, 7));
    };
  }
}
start();

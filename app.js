import {
  createElement,
  Truck,
  Users,
  Route,
  ClipboardList,
  Wallet,
  LogOut,
  MapPinOff,
  ClockAlert,
  Search,
  Plus,
  FileText,
  ArrowRight,
  MapPinned,
  Car,
  Check,
  Clock,
  House,
  MapPin,
} from "lucide";
function icon(target, shape) {
  const el = createElement(shape);
  el.setAttribute("aria-hidden", "true");
  target.prepend(el);
}
import "./style.css";
import { showFinance } from "./financeiro.js";
import { readPaid } from "./mcc.mjs";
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
const trackingRoute = new URLSearchParams(location.search).get("acompanhar");
let data,
  day,
  region = "",
  status = "Todos",
  search = "",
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
  if (trackingRoute) return followRoute(trackingRoute);
  if (view === "Coletas")
    data.clientes = data.clientes.filter((c) => !c.excluido_em);
  try {
    const draft = JSON.parse(localStorage.getItem("redlub-roteiro") || "null");
    if (Array.isArray(draft?.ids)) {
      chosen = draft.ids.map(client).filter((c) => c && !busy(c));
      day ??= draft.day;
      departure = draft.departure || departure;
    }
  } catch {
    chosen = chosen.map(({ id }) => client(id)).filter((c) => c && !busy(c));
  }
  day ??= data.today;
  $("nav").innerHTML = [
    "Coletas",
    "Roteiros",
    "Recolhimentos",
    "Financeiro",
    "Rastreamento",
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
      icon(b, [Truck, Route, ClipboardList, Wallet, Car, LogOut][i]),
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
    status = "Todos";
    region = search = "";
    start();
  };
  if (view === "Recolhimentos") return records(day.slice(0, 7));
  if (view === "Roteiros") return historyView();
  if (view === "Rastreamento") return deviceMap();
  if (view === "Financeiro")
    return showFinance({ main, api, esc, openReport: paidReport });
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
    '"><button id="print-list">Imprimir listagem</button><button id="add">Novo cliente</button></div><div class="layout"><div class="scroll"></div><div id="map"></div></div><footer></footer>';
  icon($("#print-list"), FileText);
  icon($("#add"), Plus);
  icon($("#q").parentElement, Search);
  $("#q").setAttribute("aria-label", "Buscar cliente");
  $("#day").setAttribute("aria-label", "Data de referência");
  $("#region").setAttribute("aria-label", "Região");
  $("#region").value = region;
  $("#region").onchange = (e) => {
    region = e.target.value;
    draw();
  };
  $("#day").onchange = (e) => {
    day = e.target.value || data.today;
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
    '<form class="login"><img width="190" src="/redlub-original.png" alt="RedLub Recioleo">' +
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
let geography,
  streetMode = false;
const northeast = [
  [-18.6, -49],
  [-0.7, -32.1],
];
const capitals = new Set([
  "Recife",
  "Salvador",
  "São Luís",
  "Fortaleza",
  "Teresina",
  "Natal",
  "João Pessoa",
  "Maceió",
  "Aracaju",
]);
async function regionalMap(instance) {
  const controls = L.control({ position: "topright" });
  const bar = L.DomUtil.create("div", "map-tools");
  bar.innerHTML = "<button>Nordeste</button><button>Ruas</button>";
  L.DomEvent.disableClickPropagation(bar);
  controls.onAdd = () => bar;
  controls.addTo(instance);
  const [overview, streets] = bar.children;
  overview.onclick = () => {
    setStreets(false);
    instance.fitBounds(northeast);
  };
  const layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    bounds: northeast,
    noWrap: true,
    referrerPolicy: "origin",
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  const labels = L.layerGroup();
  function setStreets(on) {
    streetMode = on;
    streets.textContent = on ? "Municípios" : "Ruas";
    if (on) {
      labels.remove();
      layer.addTo(instance);
    } else {
      layer.remove();
      labels.addTo(instance);
    }
  }
  streets.onclick = () => setStreets(!streetMode);
  layer.on("tileerror", () => {
    if (instance.hasLayer(layer)) {
      setStreets(false);
      streets.textContent = "Tentar ruas";
    }
  });
  instance.attributionControl.addAttribution("IBGE · Malhas municipais");
  try {
    geography ??= fetch("/nordeste.json").then((r) => r.json());
    const geo = await geography;
    if (instance !== map) return;
    const cities = [];
    const fills = ["#e6eee5", "#eff3e9", "#dcece0", "#f4f3e8", "#dce9e7"];
    instance.createPane("municipal").style.zIndex = "310";
    const regions = L.geoJSON(geo, {
      pane: "municipal",
      interactive: false,
      style: (f) => ({
        fillColor: fills[Number(f.properties.codarea) % 5],
        color: "#90aea0",
        weight: 0.8,
        fillOpacity: 1,
      }),
      onEachFeature: (f, polygon) => {
        const name = f.properties.nome;
        cities.push({
          name,
          center: polygon.getBounds().getCenter(),
          capital: capitals.has(name),
        });
      },
    }).addTo(instance);
    function refresh() {
      labels.clearLayers();
      const zoom = instance.getZoom(),
        used = [];
      regions.setStyle({ weight: zoom < 8 ? 0.25 : 1 });
      for (const { name, center, capital } of cities) {
        if (!instance.getBounds().contains(center) || (!capital && zoom < 8))
          continue;
        const p = instance.latLngToContainerPoint(center);
        if (
          used.some(
            (q) => Math.abs(p.x - q.x) < 110 && Math.abs(p.y - q.y) < 28,
          )
        )
          continue;
        used.push(p);
        L.marker(center, {
          pane: "shadowPane",
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: "city-label",
            html: esc(name),
            iconSize: [140, 20],
          }),
        }).addTo(labels);
      }
    }
    cities.sort((a, b) => Number(b.capital) - Number(a.capital));
    instance.on("moveend", refresh);
    refresh();
    instance.createPane("streets").style.zIndex = "350";
    layer.options.pane = "streets";
    setStreets(streetMode);
  } catch {
    geography = null;
    if (instance === map) setStreets(true);
  }
}
function displayMap(items, route = []) {
  map?.remove();
  map = L.map("map", {
    preferCanvas: true,
    minZoom: 4,
    maxZoom: 19,
    maxBounds: northeast,
    maxBoundsViscosity: 1,
  }).setView(xy(data.base), 11);
  regionalMap(map);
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
      .bindTooltip(
        esc(c.nome ? c.nome + " · " + (c.endereco || "") : data.base.endereco),
      );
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
    maxZoom: 11,
  });
  if (view !== "Roteiros")
    map.on("click", (e) => {
      if (map.picking) {
        map.picked = e.latlng;
        map.picking = false;
        map.getContainer().classList.remove("picking");
        dialog.showModal();
      } else edit({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
}
const busy = (c) =>
  data.rotas.some((r) => r.cliente === c.id && !r.feito && !r.adiado);
function toggle(c) {
  if (busy(c)) return alert("Já programado");

  chosen = chosen.includes(c) ? chosen.filter((x) => x !== c) : [...chosen, c];
  draw();
}
function saveDraft() {
  try {
    localStorage.setItem(
      "redlub-roteiro",
      JSON.stringify({ ids: chosen.map((c) => c.id), day, departure }),
    );
  } catch {
    return false;
  }
  return true;
}
function distance(a, b) {
  return Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 110);
}
function travel(a, b) {
  return (
    (Number.isFinite(a?.lat) && Number.isFinite(b?.lat)
      ? Math.ceil((distance(a, b) * 1.4 * 60) / 18)
      : 45) + 15
  );
}
let departure = "08:00";
const shiftMinutes = 8 * 60;
const lunchMinutes = 60;
const minuteOf = (value) =>
  Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
function orderStops(clients) {
  const pool = [...clients],
    stops = [];
  const start = minuteOf(departure);
  const lunch =
    start <= 12 * 60 && start + shiftMinutes >= 13 * 60
      ? 12 * 60
      : start + 4 * 60;
  const resume = lunch + lunchMinutes;
  const afterTravel = (from, duration) => {
    if (from >= resume || from + duration < lunch) return from + duration;
    return Math.max(from, lunch) < resume && from >= lunch
      ? resume + duration
      : from + duration + lunchMinutes;
  };
  let clock = start,
    last = data.base;
  const late = [];
  while (pool.length && stops.length < 60) {
    const timed = pool
      .filter((c) => c.horario)
      .sort((a, b) => a.horario.localeCompare(b.horario))[0];
    const arrival = (c) => {
      const ready = Math.max(
        afterTravel(clock, travel(last, c) - 15),
        c.horario ? minuteOf(c.horario) : 0,
      );
      return ready < resume && ready + 15 > lunch ? resume : ready;
    };
    const finish = (c) => arrival(c) + 15;
    const flexible = pool.filter(
      (c) =>
        !c.horario &&
        (!timed ||
          afterTravel(finish(c), travel(c, timed) - 15) <=
            minuteOf(timed.horario)),
    );
    flexible.sort((a, b) =>
      a.vence && b.vence
        ? a.vence.localeCompare(b.vence) || travel(last, a) - travel(last, b)
        : travel(last, a) - travel(last, b),
    );
    const next = flexible[0] || timed;
    if (next.horario && arrival(next) > minuteOf(next.horario)) late.push(next);
    clock = finish(next);
    last = next;
    stops.push(next);
    pool.splice(pool.indexOf(next), 1);
  }
  return { stops, elapsed: clock - start, late };
}
const clientNames = new Intl.Collator("pt-BR", {
  sensitivity: "base",
  numeric: true,
});
function draw() {
  const draftSaved = saveDraft();
  const all = data.clientes.filter(
    (c) =>
      (!region || c.regiao?.trim().toLowerCase() === region) &&
      [c.nome, c.original, c.endereco, c.regiao]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  all.sort((a, b) => clientNames.compare(a.nome.trim(), b.nome.trim()));
  const groups = {
    Todos: all,
    Vencidos: all.filter((c) => c.vence && c.vence < day),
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
      icon(b, [Users, ClockAlert, MapPinOff][i]);
      b.setAttribute("aria-pressed", b.classList.contains("active"));
    });
  $("section")
    .querySelectorAll("button")
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          status = Object.keys(groups)[i];
          draw();
        }),
    );
  const items = groups[status],
    scroll = $(".scroll"),
    pos = scroll.scrollTop;
  $("#print-list").disabled = !items.length;
  $("#print-list").onclick = () => printListing(items);
  scroll.innerHTML =
    "<table><thead><tr><th></th><th>Cliente</th><th>Última coleta</th><th>Próxima</th><th></th></tr></thead><tbody>" +
    items
      .map(
        (c) =>
          '<tr><td><input type="checkbox" aria-label="Selecionar" ' +
          (chosen.includes(c) ? "checked" : "") +
          "></td><td><b>" +
          esc(c.nome) +
          "</b><small>" +
          esc(c.endereco || c.regiao || "Endereço pendente") +
          " " +
          (busy(c) ? " · Programado" : point(c) ? "" : " · Localizar") +
          "</small></td><td>" +
          date(c.ultima) +
          "</td><td>" +
          (c.vence && c.vence < day
            ? '<span class="late">' + date(c.vence) + "</span>"
            : date(c.vence)) +
          '</td><td><button class="edit">Editar</button></td></tr>',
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
          e.target.closest(".edit") ? edit(items[i]) : toggle(items[i])),
    );
  const { stops, elapsed: total, late } = orderStops(chosen);
  displayMap(items, stops);
  const missing = chosen.filter((c) => !c.endereco && !point(c)).length;
  $("footer").innerHTML =
    "<div><b>" +
    chosen.length +
    " selecionados · " +
    missing +
    " sem endereço · " +
    Math.floor(total / 60) +
    "h " +
    (total % 60) +
    ' min</b><small>Jornada de 8h com 1h de almoço · 15 min por coleta</small></div><label>Saída<input id="departure" type="time" value="' +
    departure +
    '"></label><button class="primary" id="pdf" ' +
    (missing || !chosen.length || chosen.length > 60 || day < data.today
      ? "disabled"
      : "") +
    ">Criar roteiro</button>" +
    (late.length
      ? "<small>" +
        late.length +
        " parada(s) com atraso estimado no horário solicitado</small>"
      : "") +
    (draftSaved
      ? ""
      : "<small>O navegador não conseguiu salvar a seleção.</small>") +
    (chosen.length
      ? '<button id="clear-selection">Limpar seleção</button>'
      : "");
  if ($("#clear-selection"))
    $("#clear-selection").onclick = () => {
      chosen = [];
      draw();
    };
  $("#departure").onchange = (e) => {
    if (e.target.value) departure = e.target.value;
    draw();
  };
  icon($("#pdf"), FileText);
  icon($("footer div"), MapPinned);
  $("#pdf").onclick = async (e) => {
    if (
      late.length &&
      !confirm(
        "Horário em conflito para " +
          late.map((c) => c.nome).join(", ") +
          ". Criar mesmo assim?",
      )
    )
      return;
    e.target.disabled = true;
    try {
      const id = await api("rota", {
        dia: day,
        ids: stops.map((c) => c.id),
        minutos: total,
      });
      await pdf(id, day, stops);
      chosen = [];
      saveDraft();
      view = "Roteiros";
      await start();
    } finally {
      e.target.disabled = false;
    }
  };
}
function edit(c) {
  const addressKeys = ["cep", "rua", "numero", "cidade"];
  const legacyAddress = Boolean(c.endereco && !c.rua && !c.cidade);
  const fields = {
    nome: "Cliente",
    regiao: "Região",
    ultima: "Última coleta",
    dias: "Intervalo em dias",
    contato: "Contato",
    horario: "Horário solicitado (opcional)",
    obs: "Observações",
    ...(legacyAddress
      ? { cep: "CEP", endereco: "Endereço" }
      : { cep: "CEP", rua: "Rua", numero: "Número", cidade: "Cidade / UF" }),
    pix: "Chave Pix",
    valor_pix: "Valor do Pix (R$)",
  };
  dialog.innerHTML =
    "<form>" +
    (c.original
      ? '<small class="origin">OVU · ' + esc(c.original) + "</small>"
      : "") +
    Object.entries(fields)
      .map(
        ([k, title]) =>
          "<label>" +
          title +
          '<input name="' +
          k +
          '" value="' +
          esc(k === "valor_pix" && c[k] != null ? c[k] / 100 : c[k]) +
          '" ' +
          (k === "nome"
            ? "required"
            : k === "ultima"
              ? 'type="date"'
              : k === "dias"
                ? 'type="number" min="1"'
                : k === "horario"
                  ? 'type="time"'
                  : k === "valor_pix"
                    ? 'type="number" min="0" step="0.01"'
                    : "") +
          "></label>",
      )
      .join("") +
    '<small class="origin" id="cep-status" role="status"></small><div class="row"><a target="_blank" href="https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent([c.nome, c.regiao, "PE"].join(" ")) +
    '">Google Maps</a>' +
    (c.id ? "" : '<button type="button" id="pick">Fixar no mapa</button>') +
    '<button type="button" id="cancel">Cancelar</button><button class="primary">Salvar</button></div></form>';
  dialog.showModal();
  const form = dialog.querySelector("form");
  if (c.id) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-client";
    remove.textContent = "Excluir cliente";
    form.append(remove);
    remove.onclick = async () => {
      if (
        !confirm(
          "Excluir " +
            c.nome +
            " da lista de clientes? O histórico de coletas será preservado.",
        )
      )
        return;
      remove.disabled = true;
      try {
        await api("cliente", { id: c.id, excluir: true });
        map.picked = null;
        dialog.close();
        await start();
      } catch (error) {
        remove.disabled = false;
        alert(error.message);
      }
    };
  }
  let lookedUpCep, neighborhood;
  form.elements.cep.oninput = async () => {
    const input = form.elements.cep;
    const message = form.querySelector("#cep-status");
    const cep = input.value.replace(/\D/g, "");
    input.value = cep.slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");
    lookedUpCep = neighborhood = null;
    message.textContent = "";
    if (cep.length !== 8) return;
    const original = Object.fromEntries(new FormData(form));
    message.textContent = "Consultando CEP…";
    try {
      const address = await api("cep?cep=" + cep);
      if (!form.isConnected || input.value.replace(/\D/g, "") !== cep) return;
      if (legacyAddress) {
        const suggestion = [address.rua, address.bairro, address.cidade]
          .filter(Boolean)
          .join(", ");
        const apply = document.createElement("button");
        apply.type = "button";
        apply.textContent = "Usar endereço do CEP";
        apply.onclick = () => {
          form.elements.endereco.value = suggestion + ", " + input.value;
          message.textContent = "Complete o número do imóvel no endereço.";
        };
        message.replaceChildren(suggestion + " ", apply);
        return;
      }
      for (const key of ["rua", "cidade"]) {
        if (address[key] && form.elements[key].value === original[key])
          form.elements[key].value = address[key];
      }
      lookedUpCep = input.value;
      neighborhood = address.bairro;
      message.textContent = "Confira o endereço e preencha o número.";
    } catch (error) {
      if (form.isConnected && input.value.replace(/\D/g, "") === cep)
        message.textContent = error.message;
    }
  };
  $("#cancel").onclick = () => {
    map.picked = null;
    dialog.close();
  };
  map.picked = c.lat != null ? { lat: c.lat, lng: c.lng } : null;
  form.querySelector("#pick")?.addEventListener("click", () => {
    dialog.close();
    map.picking = true;
    map.getContainer().classList.add("picking");
    if (!streetMode) $(".map-tools button:last-child").click();
  });
  $("dialog form").onsubmit = async (e) => {
    e.preventDefault();
    const obj = Object.fromEntries(new FormData(e.target));
    for (const k of ["dias", "valor_pix"])
      obj[k] = obj[k] ? Number(obj[k]) : null;
    if (obj.valor_pix != null) obj.valor_pix = Math.round(obj.valor_pix * 100);
    if (!legacyAddress) {
      for (const key of addressKeys) obj[key] = obj[key].trim();
      const changed = addressKeys.some((key) => obj[key] !== (c[key] || ""));
      obj.endereco =
        changed || !c.endereco
          ? [
              obj.rua,
              obj.numero,
              lookedUpCep === obj.cep && neighborhood,
              obj.cidade,
              obj.cep,
            ]
              .filter(Boolean)
              .join(", ")
          : c.endereco;
    }
    await api("cliente", {
      ...obj,
      ponto:
        map.picked &&
        (obj.endereco === c.endereco ||
          map.picked.lat !== c.lat ||
          map.picked.lng !== c.lng)
          ? map.picked
          : null,
      id: c.id || null,
      ultima: obj.ultima || null,
    });
    dialog.close();
    await start();
  };
}
function printListing(items) {
  const doc = new jsPDF({ format: "a4", orientation: "portrait", unit: "mm" });
  const margin = 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageBottom = pageHeight - 16;
  const widths = [41, 56, 35, 26, 28];
  const labels = [
    "Cliente",
    "Endereço",
    "Contato",
    "Última coleta",
    "Próxima coleta",
  ];
  const totalWidth = widths.reduce((total, width) => total + width, 0);
  const filters = [
    status,
    date(day),
    region && "Região: " + region,
    search.trim() && "Busca: " + search.trim().slice(0, 150),
  ]
    .filter(Boolean)
    .join("  |  ");
  let y;
  function header() {
    doc.setTextColor(0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.text("RedLub — Listagem de clientes", margin, 17);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const caption = doc.splitTextToSize(
      items.length + " clientes  |  " + filters,
      totalWidth,
    );
    doc.text(caption, margin, 24);
    y = 26 + caption.length * 4;
    doc.setFillColor(238, 241, 239);
    doc.rect(margin, y, totalWidth, 8, "F");
    doc.setFont("helvetica", "bold");
    let x = margin;
    labels.forEach((label, i) => {
      doc.text(label, x + 2, y + 5);
      x += widths[i];
    });
    y += 8;
    doc.setFont("helvetica", "normal");
  }
  header();
  for (const client of items) {
    const values = [
      client.nome,
      client.endereco,
      client.contato,
      date(client.ultima),
      date(client.vence),
    ];
    const cells = values.map((value, i) =>
      doc.splitTextToSize(String(value || "—"), widths[i] - 4),
    );
    const lineCount = Math.max(...cells.map((lines) => lines.length));
    const rowHeight = lineCount * 4 + 4;
    if (y + rowHeight > pageBottom) {
      doc.addPage("a4", "portrait");
      header();
    }
    for (let offset = 0; offset < lineCount;) {
      const size = Math.min(
        lineCount - offset,
        Math.floor((pageBottom - y - 4) / 4),
      );
      let x = margin;
      cells.forEach((lines, i) => {
        if (offset < lines.length)
          doc.text(lines.slice(offset, offset + size), x + 2, y + 4, {
            lineHeightFactor: 4 / (9 * 0.352778),
          });
        x += widths[i];
      });
      y += size * 4 + 4;
      doc.setDrawColor(200);
      doc.line(margin, y, margin + totalWidth, y);
      offset += size;
      if (offset < lineCount) {
        doc.addPage("a4", "portrait");
        header();
      }
    }
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.text(page + " / " + pages, margin + totalWidth, pageHeight - 8, {
      align: "right",
    });
  }
  doc.save("RedLub-listagem-" + day + ".pdf");
}
async function pdf(id, dia, list) {
  const doc = new jsPDF();
  const qr = await QR.toDataURL(link(id), { width: 350 });
  doc.setFontSize(24);
  doc.text("RedLub   /   " + date(dia), 15, 24);
  doc.addImage(qr, "PNG", 150, 8, 45, 45);
  doc.link(150, 8, 45, 45, { url: link(id) });
  doc.setFontSize(10);
  doc.text("Saída: " + data.base.endereco, 15, 37, { maxWidth: 130 });
  doc.text("Ordem sugerida   |   " + list.length + " paradas", 15, 49);
  let y = 65;
  for (const [i, c] of list.entries()) {
    const lines = doc.splitTextToSize(
      i +
        1 +
        ". " +
        c.nome +
        "  /  " +
        (c.endereco || "") +
        "\n" +
        [c.horario && "Chegada solicitada: " + c.horario, ...paymentLines(c)]
          .filter(Boolean)
          .join("\n"),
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
function editRouteOrder(route, stops) {
  const ids = stops.filter((s) => !s.feito && !s.adiado).map((s) => s.cliente);
  const anterior = [...ids];
  dialog.innerHTML =
    '<h2>Editar ordem das paradas</h2><ol></ol><div class="row"><button>Cancelar</button><button class="primary">Salvar ordem</button></div><output role="status"></output>';
  const [cancel, save] = dialog.querySelectorAll(".row button");
  cancel.onclick = () => dialog.close();
  function render() {
    const list = dialog.querySelector("ol");
    list.replaceChildren();
    ids.forEach((id, index) => {
      const item = document.createElement("li");
      item.textContent = client(id)?.nome || String(id);
      for (const delta of [-1, 1]) {
        const button = document.createElement("button");
        button.textContent = delta < 0 ? "Subir" : "Descer";
        button.disabled = index + delta < 0 || index + delta >= ids.length;
        button.onclick = () => {
          [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
          render();
        };
        item.append(" ", button);
      }
      list.append(item);
    });
    save.disabled = ids.every((id, i) => id === anterior[i]);
  }
  save.onclick = async () => {
    save.disabled = true;
    try {
      await api("rota/ordem", { id: route.id, ids, anterior });
      dialog.close();
      await start();
    } catch (error) {
      dialog.querySelector("output").textContent = error.message;
      save.disabled = false;
    }
  };
  render();
  dialog.showModal();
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
      '" target="_blank">Motorista</a><button>Encerrar</button><a href="?acompanhar=' +
      encodeURIComponent(id) +
      '" target="_blank">Acompanhar roteiro</a></div>';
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
    if (
      !route.concluido &&
      route.expira >= data.today &&
      stops.filter((s) => !s.feito && !s.adiado).length > 1
    ) {
      const editOrder = document.createElement("button");
      editOrder.textContent = "Editar ordem";
      editOrder.onclick = () => editRouteOrder(route, stops);
      a.querySelector(".row").append(editOrder);
    }
    $("#history").append(a);
  }
}
const paymentLines = (c) =>
  [
    c.contato && "Contato: " + c.contato,
    c.pix && "Chave Pix: " + c.pix,
    c.valor_pix != null &&
      "Valor Pix: " +
        (c.valor_pix / 100).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        }),
  ].filter(Boolean);
const collectedAt = (value) =>
  new Date(value.replace(" ", "T") + "Z").toLocaleString("pt-BR", {
    timeZone: "America/Recife",
  });
const routeSymbols = {
  driver: Car,
  done: Check,
  pending: MapPin,
  deferred: Clock,
  base: House,
};
function routeSymbol(kind) {
  const badge = document.createElement("span");
  badge.className = "live-symbol live-symbol-" + kind;
  icon(badge, routeSymbols[kind]);
  return badge;
}
function followRoute(id) {
  main.classList.add("live-route");
  main.innerHTML = `
    <a class="live-back" href="/">Voltar ao painel</a>
    <div class="live-heading"><h1>Acompanhar roteiro</h1><p id="live-status" role="status">Carregando roteiro…</p></div>
    <div class="live-grid">
      <div class="live-map-panel">
        <div class="live-toolbar"><h2>Mapa do roteiro</h2><div><button id="live-fit">Ver todos os pontos</button><button id="live-driver" disabled>Localizar motorista</button></div></div>
        <div id="map" aria-label="Mapa do roteiro"></div>
        <div class="live-map-caption"><span id="live-position">Aguardando localização do motorista</span><small class="live-legend"></small></div>
      </div>
      <div class="live-sidebar">
        <div class="live-progress"><h2>Progresso da coleta</h2><p id="live-count"></p><progress id="live-progress" value="0" max="1" aria-label="Progresso da coleta"></progress></div>
        <div class="live-filters" role="group" aria-label="Filtrar paradas"></div>
        <div id="live-stops" aria-label="Paradas do roteiro"></div>
      </div>
    </div>`;
  for (const [kind, label] of Object.entries({
    driver: "Motorista",
    pending: "A coletar",
    deferred: "Adiado",
    done: "Coletado",
    base: "Base",
  })) {
    const item = document.createElement("span");
    item.append(routeSymbol(kind), label);
    $(".live-legend").append(item);
  }
  let markers,
    position,
    coords = [],
    records,
    filter = "done",
    first = true;
  const pins = new Map();
  const groups = [
    ["done", "Coletados"],
    ["pending", "Pendentes"],
    ["deferred", "Adiados"],
  ];
  function focusPin(key) {
    const pin = pins.get(key);
    if (!pin) return;
    map.setView(pin.getLatLng(), Math.max(14, map.getZoom()));
    pin.openTooltip();
  }
  function renderStops() {
    const rows = records[filter];
    $(".live-filters").innerHTML = groups
      .map(
        ([key, label]) =>
          '<button data-filter="' +
          key +
          '" aria-pressed="' +
          (filter === key) +
          '">' +
          label +
          " <b>" +
          records[key].length +
          "</b></button>",
      )
      .join("");
    $("#live-stops").innerHTML = rows.length
      ? "<ol>" +
        rows
          .map((stop, index) => {
            const stamp = stop.feito || stop.adiado;
            const gps = Number.isFinite(stop.lat) && Number.isFinite(stop.lng);
            const content =
              "<span>" +
              (filter === "done" ? index + 1 : stop.ordem) +
              "</span><div><b>" +
              esc(stop.nome) +
              "</b><small>" +
              esc(stop.endereco || "Endereço pendente") +
              "</small>" +
              (stamp ? "<time>" + esc(collectedAt(stamp)) + "</time>" : "") +
              (stop.feito
                ? "<small>" +
                  (gps
                    ? "GPS da coleta registrado"
                    : "GPS da coleta indisponível") +
                  "</small>"
                : "") +
              "</div>";
            return (
              "<li>" +
              (pins.has(stop.cliente)
                ? '<button class="live-stop" data-point="' +
                  stop.cliente +
                  '">' +
                  content +
                  "</button>"
                : '<div class="live-stop">' + content + "</div>") +
              (gps || stop.feito ? '<div class="live-stop-actions">' : "") +
              (gps
                ? '<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' +
                  encodeURIComponent(xy(stop).join(",")) +
                  '">Abrir local da coleta</a>'
                : "") +
              (stop.feito
                ? '<button type="button" data-edit-coleta="' +
                  stop.cliente +
                  '">Editar coleta</button>'
                : "") +
              (gps || stop.feito ? "</div>" : "") +
              "</li>"
            );
          })
          .join("") +
        "</ol>"
      : "<p>Nenhuma parada neste status.</p>";
  }
  $(".live-filters").onclick = (e) => {
    const button = e.target.closest("button[data-filter]");
    if (!button || !records) return;
    filter = button.dataset.filter;
    renderStops();
    $(".live-filters [aria-pressed=true]").focus();
  };
  $("#live-stops").onclick = (e) => {
    const edit = e.target.closest("[data-edit-coleta]");
    if (edit) {
      const stop = records.done.find(
        (row) => row.cliente === Number(edit.dataset.editColeta),
      );
      if (stop) editCollection(stop);
      return;
    }
    const button = e.target.closest("[data-point]");
    if (button) focusPin(Number(button.dataset.point));
  };
  function editCollection(stop) {
    const fields = [
      ["litros", "Óleo recolhido (L)"],
      ["detergente", "Detergente entregue"],
      ["valor_hcp", "Doação ao HCP (R$)"],
      ["valor_cliente", "Valor enviado ao cliente (R$)"],
    ];
    dialog.innerHTML = `<form><h2>Editar coleta</h2><p>${esc(stop.nome)}</p>${fields
      .map(
        ([key, label], index) =>
          `<label>${label}<input name="${key}" type="number" inputmode="decimal" min="0" step="0.01" value="${stop[key] == null ? "" : stop[key] / (index >= 2 ? 100 : 1)}"></label>`,
      )
      .join(
        "",
      )}<p role="status"></p><div class="row"><button type="button">Cancelar</button><button type="submit" class="primary">Salvar</button></div></form>`;
    const form = dialog.querySelector("form");
    form.querySelector('[type="button"]').onclick = () => dialog.close();
    form.onsubmit = async (event) => {
      event.preventDefault();
      const save = form.querySelector('[type="submit"]');
      save.disabled = true;
      try {
        const data = new FormData(form);
        const amounts = Object.fromEntries(
          fields.map(([key], index) => {
            const amount = Number(data.get(key));
            return [key, index >= 2 ? Math.round(amount * 100) : amount];
          }),
        );
        await api("rota/acompanhamento", {
          rota: id,
          cliente: stop.cliente,
          ...amounts,
        });
        if (dialog.contains(form)) dialog.close();
        await refresh();
      } catch (error) {
        form.querySelector('[role="status"]').textContent = error.message;
      } finally {
        save.disabled = false;
      }
    };
    dialog.showModal();
  }
  $("#live-fit").onclick = () => {
    if (coords.length)
      map.fitBounds(coords, { padding: [28, 28], maxZoom: 13 });
  };
  $("#live-driver").onclick = () => focusPin("driver");

  async function refresh() {
    try {
      const { route, paradas, posicao, base, today } = await api(
        "rota/acompanhamento?id=" + encodeURIComponent(id),
      );
      if (!markers) {
        map = L.map("map", { preferCanvas: true }).setView(xy(base), 11);
        regionalMap(map);
        markers = L.layerGroup().addTo(map);
      }
      const finished = route.concluido || route.expira < today;
      const done = paradas
        .filter((p) => p.feito)
        .sort((a, b) => a.feito.localeCompare(b.feito));
      records = {
        done,
        pending: paradas.filter((p) => !p.feito && !p.adiado),
        deferred: paradas.filter((p) => p.adiado),
      };
      if (first && !done.length && records.pending.length) filter = "pending";
      const openPin = [...pins].find(([, pin]) => pin.isTooltipOpen())?.[0];
      markers.clearLayers();
      pins.clear();
      coords = [xy(base)];
      const addPin = (key, loc, label, kind) => {
        const size = kind === "driver" ? 48 : 32;
        const pin = L.marker(loc, {
          icon: L.divIcon({
            className: "live-marker",
            html: routeSymbol(kind),
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
            tooltipAnchor: [0, -size / 2],
          }),
          title: label,
          alt: label,
          zIndexOffset: kind === "driver" ? 1000 : 0,
        })
          .bindTooltip(esc(label))
          .addTo(markers);
        pins.set(key, pin);
        coords.push(loc);
      };
      addPin("base", xy(base), "Base RedLub", "base");
      for (const [key] of groups) {
        records[key].forEach((stop, index) => {
          const gps = Number.isFinite(stop.lat) && Number.isFinite(stop.lng);
          const loc = gps ? xy(stop) : [stop.cliente_lat, stop.cliente_lng];
          if (loc.every(Number.isFinite))
            addPin(
              stop.cliente,
              loc,
              (key === "done" ? index + 1 : stop.ordem) + ". " + stop.nome,
              key,
            );
        });
      }
      const actual = done.filter((p) => xy(p).every(Number.isFinite)).map(xy);
      if (actual.length > 1)
        L.polyline(actual, {
          color: "#E4002B",
          dashArray: "5 6",
          interactive: false,
        }).addTo(markers);
      position = posicao;
      if (position) {
        addPin("driver", xy(position), "Última posição do motorista", "driver");
        if (position.precisao != null)
          L.circle(xy(position), {
            radius: position.precisao,
            color: "#E4002B",
            weight: 1,
            fillOpacity: 0.08,
            interactive: false,
          }).addTo(markers);
      }
      if (openPin != null) pins.get(openPin)?.openTooltip();
      $("#live-driver").disabled = !position;
      const age = position
        ? Math.max(0, Math.floor(Date.now() / 1000) - position.atualizado)
        : null;
      $("#live-status").textContent =
        date(route.dia) +
        " · " +
        (finished ? "Roteiro encerrado" : "Acompanhamento ativo");
      $("#live-position").textContent = position
        ? (age <= 60 ? "GPS recebido às " : "Último GPS às ") +
          new Date(position.atualizado * 1000).toLocaleTimeString("pt-BR", {
            timeZone: "America/Recife",
          })
        : "Aguardando localização do motorista";
      $("#live-count").textContent =
        done.length + " de " + paradas.length + " coletadas";
      $("#live-progress").max = paradas.length || 1;
      $("#live-progress").value = done.length;
      const signature = JSON.stringify(records);
      if (signature !== lastStops) {
        renderStops();
        lastStops = signature;
      }
      if (first) {
        $("#live-fit").click();
        first = false;
      }
      if (!finished) setTimeout(refresh, 10000);
    } catch (error) {
      $("#live-status").textContent = error.message + " Tentando atualizar…";
      setTimeout(refresh, 10000);
    }
  }
  let lastStops;
  return refresh();
}

let locationWatch = null;
let trackingAttempted = false;
let lastLocationSent = 0;
let trackingMessage = "";
function stopLocationSharing() {
  if (locationWatch !== null) navigator.geolocation.clearWatch(locationWatch);
  locationWatch = null;
}
window.addEventListener("pagehide", stopLocationSharing);
window.addEventListener("pageshow", (event) => {
  if (event.persisted && token) {
    trackingAttempted = false;
    driver();
  }
});
function setTrackingMessage(value) {
  trackingMessage = value;
  const message = $("#share-status");
  if (message) message.textContent = value;
}
const isPhone = () =>
  /iPhone|iPod|Windows Phone|Android.*Mobile/i.test(navigator.userAgent);
function startLocationSharing() {
  if (!isPhone()) {
    stopLocationSharing();
    setTrackingMessage("Rastreamento disponível no celular do motorista.");
    return;
  }
  if (trackingAttempted) {
    setTrackingMessage(trackingMessage);
    return;
  }
  trackingAttempted = true;
  if (!navigator.geolocation) {
    setTrackingMessage("GPS indisponível neste navegador.");
    return;
  }
  setTrackingMessage("Aguardando localização do celular.");
  lastLocationSent = 0;
  locationWatch = navigator.geolocation.watchPosition(
    async ({ coords }) => {
      if (locationWatch === null || Date.now() - lastLocationSent < 10000)
        return;
      lastLocationSent = Date.now();
      try {
        await api("dia/localizacao", {
          lat: coords.latitude,
          lng: coords.longitude,
          precisao: coords.accuracy,
        });
        if (locationWatch !== null)
          setTrackingMessage(
            "Localização compartilhada enquanto esta página estiver aberta.",
          );
      } catch (error) {
        if (locationWatch !== null) setTrackingMessage(error.message);
      }
    },
    (error) => {
      if (error.code === 1) stopLocationSharing();
      setTrackingMessage(
        error.code === 1
          ? "Localização bloqueada nas permissões do navegador."
          : "GPS indisponível no momento.",
      );
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 },
  );
}
async function driver() {
  document.body.classList.add("driver");
  let rows;
  try {
    rows = await api("dia");
  } catch {
    stopLocationSharing();
    main.textContent = "Roteiro indisponível ou expirado.";
    return;
  }
  const finished = rows[0]?.concluido;
  if (finished) stopLocationSharing();
  const open = rows.filter((c) => !c.feito && !c.adiado);
  main.innerHTML =
    "<h1>Roteiro · " +
    date(rows[0]?.dia) +
    "</h1><h2>" +
    rows.filter((c) => c.feito).length +
    " de " +
    rows.length +
    " coletados</h2>";
  if (finished)
    main.insertAdjacentHTML(
      "beforeend",
      '<article class="celebrate" role="status"><h2>Roteiro concluído!</h2><p>' +
        esc(collectedAt(finished)) +
        "</p></article>",
    );
  const act = async (btn, body) => {
    btn.disabled = true;
    try {
      await api("dia", body);
      await driver();
    } finally {
      btn.disabled = false;
    }
  };
  if (!finished) {
    let record = {};
    try {
      record = await api("dia?recolhimento");
    } catch {
      // Collecting stops is still possible when the summary is unavailable.
    }
    const summary = document.createElement("article");
    summary.className = "driver-recolhimento";
    const inputs = {
      km_inicio: "Odômetro inicial (km)",
      km_fim: "Odômetro final (km)",
    };
    summary.innerHTML =
      '<form><h2>Dados do recolhimento</h2><div class="row">' +
      Object.entries(inputs)
        .map(
          ([key, label]) =>
            `<label>${label}<input type="number" inputmode="decimal" min="0" step="0.01" name="${key}" value="${record[key] ?? ""}"></label>`,
        )
        .join("") +
      '</div><button type="submit">Salvar dados</button><p role="status"></p></form>';
    main.append(summary);
    const summaryForm = summary.querySelector("form");
    const feedback = summary.querySelector('[role="status"]');
    const saveSummary = async () => {
      const values = Object.fromEntries(
        [...new FormData(summaryForm)]
          .filter(([, value]) => value !== "")
          .map(([key, value]) => [key, Number(value)]),
      );
      await api("dia", { acao: "recolhimento", ...values });
    };
    summaryForm.onsubmit = async (event) => {
      event.preventDefault();
      const button = summaryForm.querySelector("button");
      button.disabled = true;
      try {
        await saveSummary();
        feedback.textContent = "Dados salvos.";
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
    const controls = document.createElement("article");
    controls.innerHTML =
      '<div class="row"><button id="extra">Adicionar cliente</button><button id="finish" class="primary">Concluir roteiro</button></div><small id="share-status" role="status"></small>';
    main.append(controls);
    startLocationSharing();
    $("#finish").disabled = !!open.length;
    $("#finish").onclick = async (e) => {
      const button = e.currentTarget;
      if (!summaryForm.reportValidity()) return;
      button.disabled = true;
      try {
        await saveSummary();
        await act(button, { acao: "concluir" });
      } catch (error) {
        feedback.textContent = error.message;
        button.disabled = false;
      }
    };
    $("#extra").onclick = () => {
      dialog.innerHTML =
        '<h2>Adicionar cliente</h2><label>Nome ou endereço<input type="search"></label><div class="results"></div><form method="dialog"><button>Fechar</button></form>';
      dialog.showModal();
      const input = dialog.querySelector("input"),
        results = dialog.querySelector(".results");
      input.oninput = async () => {
        const term = input.value.trim();
        const matches =
          term.length >= 2
            ? await api("dia?buscar=" + encodeURIComponent(term))
            : [];
        if (input.value.trim() !== term || !dialog.open) return;
        results.replaceChildren();
        for (const c of matches) {
          const btn = document.createElement("button");
          btn.textContent = [c.nome, c.endereco].filter(Boolean).join(" · ");
          btn.onclick = async () => {
            await act(btn, { acao: "adicionar", id: c.id });
            dialog.close();
          };
          results.append(btn);
        }
      };
    };
  }
  for (const c of rows) {
    const a = document.createElement("article"),
      loc = encodeURIComponent([c.nome, c.endereco].filter(Boolean).join(", "));
    const state = c.feito ? "Coletado" : c.adiado ? "Adiado" : "";
    a.innerHTML =
      "<h2>" +
      c.ordem +
      ". " +
      esc(c.nome) +
      "</h2><p>" +
      esc(c.endereco || "Endereço pendente") +
      "</p>";
    if (c.horario)
      a.insertAdjacentHTML(
        "beforeend",
        "<small>Chegada solicitada · " + esc(c.horario) + "</small>",
      );
    for (const line of paymentLines(c)) {
      const p = document.createElement("p"),
        btn = document.createElement("button");
      btn.textContent = "Copiar";
      btn.onclick = async () => {
        await navigator.clipboard.writeText(line.slice(line.indexOf(": ") + 2));
        btn.textContent = "Copiado";
      };
      p.append(line + " ", btn);
      a.append(p);
    }
    if (state)
      a.insertAdjacentHTML(
        "beforeend",
        "<b>" +
          state +
          "</b><small>" +
          esc(collectedAt(c.feito || c.adiado)) +
          "</small>",
      );
    else if (!finished) {
      a.insertAdjacentHTML(
        "beforeend",
        '<div class="row"><a href="https://www.google.com/maps/dir/?api=1&destination=' +
          loc +
          '">Google Maps</a><a href="https://waze.com/ul?q=' +
          loc +
          '&navigate=yes">Waze</a><button class="primary">Marcar como coletado</button><button>Adiar</button></div>',
      );
      const [collect, postpone] = a.querySelectorAll(".row button");
      postpone.onclick = () => act(postpone, { acao: "adiar", id: c.id });
      collect.onclick = () => {
        const fields = {
          litros: "Óleo recolhido (L)",
          detergente: "Detergente entregue",
          hcp: "Valor de doação ao HCP (R$)",
          cliente: "Valor enviado ao cliente (R$)",
        };
        dialog.innerHTML = `<form><h2>Registrar coleta</h2><p>${esc(c.nome)}</p>${Object.entries(
          fields,
        )
          .map(
            ([key, label]) =>
              `<label>${label}<input name="${key}" type="number" min="0" step="0.01" inputmode="decimal"></label>`,
          )
          .join(
            "",
          )}<p role="status"></p><div class="row"><button type="button">Cancelar</button><button type="submit" class="primary">Salvar coleta</button></div></form>`;
        const form = dialog.querySelector("form");
        const cancel = form.querySelector('[type="button"]');
        const save = form.querySelector('[type="submit"]');
        cancel.onclick = () => dialog.close();
        form.onsubmit = async (event) => {
          event.preventDefault();
          save.disabled = cancel.disabled = true;
          const amounts = Object.fromEntries(
            [...new FormData(form)]
              .filter(([, value]) => value !== "")
              .map(([key, value]) => [
                key,
                ["hcp", "cliente"].includes(key)
                  ? Math.round(Number(value) * 100)
                  : Number(value),
              ]),
          );
          try {
            const position = await new Promise((resolve) =>
              isPhone() && navigator.geolocation
                ? navigator.geolocation.getCurrentPosition(
                    (p) =>
                      resolve({
                        lat: p.coords.latitude,
                        lng: p.coords.longitude,
                      }),
                    () => resolve({}),
                    { timeout: 7000, enableHighAccuracy: true },
                  )
                : resolve({}),
            );
            if (
              position.lat == null &&
              !confirm(
                "Localização indisponível. Registrar somente data e hora?",
              )
            )
              return;
            if (!dialog.open) return;
            await api("dia", {
              id: c.id,
              acao: "coletar",
              ...amounts,
              ...position,
            });
            dialog.close();
            await driver();
          } catch (error) {
            form.querySelector('[role="status"]').textContent = error.message;
          } finally {
            save.disabled = cancel.disabled = false;
          }
        };
        dialog.showModal();
      };
    }
    main.append(a);
  }
}
async function records(month) {
  const rows = await api("recolhimentos?mes=" + month);
  if (view !== "Recolhimentos") return;
  const fields = {
    litros: "Óleo (L)",
    km: "Distância (km)",
    km_inicio: "Odômetro inicial",
    km_fim: "Odômetro final",
    detergente: "Detergentes",
    motorista: "Motorista (R$)",
    hcp: "Doação ao HCP (R$)",
    cliente: "Cliente (R$)",
  };
  const keys = Object.keys(fields);
  const money = (k) => ["motorista", "cliente", "hcp"].includes(k);
  const fmt = (k, v) =>
    v == null
      ? "—"
      : money(k)
        ? (v / 100).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL",
          })
        : v.toLocaleString("pt-BR");
  const value = (r, k) =>
    k === "hcp" ? (r.hcp ?? r.soma_hcp) : (r["soma_" + k] ?? r[k]);
  const cells = (r) =>
    keys.map((k) => "<td>" + fmt(k, value(r, k)) + "</td>").join("");
  const totals = {};
  for (const k of keys) {
    if (k === "km_inicio" || k === "km_fim") continue;
    const numbers = rows.map((r) => value(r, k)).filter((v) => v != null);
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
          (r.do_roteiro ? "<small>Roteiro</small>" : "") +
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
        .map((k) => {
          if (k === "hcp")
            return `<label>Doação ao HCP (R$)<input name="hcp" type="number" min="0" step="0.01" value="${row.hcp == null ? "" : row.hcp / 100}" placeholder="${row.soma_hcp == null ? "" : (row.soma_hcp / 100).toFixed(2)}"><small>${row.soma_hcp == null ? "" : "Deixe em branco para usar a soma do roteiro."}</small></label>`;
          return (
            "<label>" +
            fields[k] +
            '<input name="' +
            k +
            '" type="number" min="0" step="0.01" value="' +
            (value(row, k) == null
              ? ""
              : value(row, k) / (money(k) ? 100 : 1)) +
            '"' +
            (row["soma_" + k] == null
              ? ""
              : ' disabled title="Soma das coletas do roteiro"') +
            "></label>"
          );
        })
        .join("") +
      '<div class="row"><button type="button">Cancelar</button><button class="primary">Salvar</button></div></form>';
    dialog.showModal();
    $("dialog button").onclick = () => dialog.close();
    $("dialog form").onsubmit = async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.target));
      for (const k of keys)
        if (Object.hasOwn(values, k))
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
async function deviceMap() {
  main.innerHTML =
    '<h1>Rastreamento do motorista</h1><article><div class="row"><button id="pair">Gerar código de uso único</button><button id="revoke">Revogar acesso</button></div><p id="device-status" role="status"></p><div id="device-map" style="height:55vh"></div></article>';
  const status = $("#device-status");
  const instance = L.map("device-map").setView([-8.05, -34.9], 11);
  regionalMap(instance);
  let pin;
  $("#pair").onclick = async () => {
    if (!confirm("Gerar código e desconectar o celular anterior?")) return;
    const { codigo } = await api("aparelho", { gerar: true });
    dialog.innerHTML =
      '<h2>Vincular celular</h2><p>Uso único · válido por 10 minutos</p><input readonly aria-label="Código" value="' +
      codigo +
      '"><form method="dialog"><button>Fechar</button></form>';
    dialog.showModal();
    update();
  };
  $("#revoke").onclick = async () => {
    if (confirm("Revogar o acesso do celular?")) {
      await api("aparelho", { revogar: true });
      update();
    }
  };
  async function update() {
    if (!status.isConnected) {
      clearInterval(timer);
      instance.remove();
      return;
    }
    try {
      const p = await api("aparelho");
      if (p?.validade) {
        pin?.remove();
        pin = null;
        status.textContent =
          p.validade > Date.now() ? "Aguardando vinculação" : "Código expirado";
        return;
      }
      if (!p?.instante) {
        pin?.remove();
        pin = null;
        status.textContent = p
          ? "Aguardando GPS do celular"
          : "Nenhum celular vinculado";
        return;
      }
      status.textContent =
        (Date.now() - p.instante < 120000 ? "Ativo" : "Última posição") +
        " · " +
        new Date(p.instante).toLocaleString("pt-BR", {
          timeZone: "America/Recife",
        }) +
        " · precisão de " +
        Math.round(p.precisao) +
        " m";
      if (!pin) {
        instance.setView(xy(p), 15);
        pin = L.marker(xy(p), {
          icon: L.divIcon({
            html: createElement(Car).outerHTML,
            className: "device-car",
            iconSize: [44, 44],
          }),
        }).addTo(instance);
      } else pin.setLatLng(xy(p));
    } catch {
      status.textContent = "Falha ao atualizar o rastreamento.";
    }
  }
  const timer = setInterval(update, 15000);
  await update();
}
function paidReport() {
  const labels = [
    "Vencimento",
    "Pagamento",
    "Data movimento",
    "Documento",
    "Descrição",
    "Nome",
    "Valor",
    "Observações",
  ];
  main.innerHTML =
    '<section class="paid"><button type="button" data-return-finance>Voltar ao Financeiro</button><h1>Contas pagas</h1><label>Abrir relatório do MCC (.html)<input type="file" accept=".html,.htm"></label><p>Consulta local. O arquivo fica neste dispositivo.</p><div role="status"></div></section>';
  $("[data-return-finance]").onclick = () =>
    showFinance({ main, api, esc, openReport: paidReport });
  const file = $(".paid input"),
    out = $(".paid [role=status]");
  file.onchange = async () => {
    const chosenFile = file.files[0];
    out.replaceChildren();
    if (!chosenFile) return;
    try {
      const report = readPaid(await chosenFile.arrayBuffer());
      if (file.files[0] !== chosenFile) return;
      out.innerHTML =
        "<p>" +
        esc(report.period) +
        '</p><input type="search" aria-label="Buscar no relatório" placeholder="Buscar por nome, documento ou descrição"><div></div>';
      const query = out.querySelector("input"),
        result = out.lastElementChild;
      query.oninput = () => {
        const rows = report.entries.filter((r) =>
          r.cells
            .join(" ")
            .toLowerCase()
            .includes(query.value.trim().toLowerCase()),
        );
        const sum = (
          rows.reduce((a, r) => a + r.value, 0) / 100
        ).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
        result.innerHTML =
          '<p class="balance">' +
          rows.length +
          " registros <strong>" +
          sum +
          '</strong></p><div class="ledger"><table><thead><tr>' +
          labels.map((l) => "<th>" + l + "</th>").join("") +
          "</tr></thead><tbody>" +
          rows
            .map(
              (r) =>
                "<tr>" +
                r.cells.map((v) => "<td>" + esc(v) + "</td>").join("") +
                "</tr>",
            )
            .join("") +
          '</tbody></table></div><div class="compactPaid">' +
          rows
            .map(
              ({ cells: c }) =>
                "<details><summary>" +
                esc(c[5] || c[4]) +
                " <b>" +
                esc(c[6]) +
                "</b></summary>" +
                labels
                  .map(
                    (l, i) =>
                      "<p>" + l + " <b>" + esc(c[i] || "—") + "</b></p>",
                  )
                  .join("") +
                "</details>",
            )
            .join("") +
          "</div>";
      };
      query.oninput();
    } catch (e) {
      out.textContent = e.message;
    }
  };
}


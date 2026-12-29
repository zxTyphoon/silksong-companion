import { el } from "./dom.js";
import { createMap } from "./map.js";
import { decodeSave, readSave } from "./save.js";

const data = await (await fetch("/data.json")).json();
const $ = id => document.getElementById(id);
const TABS = [
  ["left", "What’s left"], ["journal", "Hunter’s Journal"], ["fish", "Fish"], ["tools", "Tools and crests"], ["wishes", "Wishes"],
  ["upgrades", "Upgrades"], ["travel", "Fleas and travel"], ["collections", "Collections"],
];
const title = Object.fromEntries(TABS);
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

let save = null, tab = "left", selected = null, typed = "", query = "", rows = new Map(), moved = true;
const options = { missing: true, lures: true, byPlace: {} };

// ---- The items, and what the save says about them

const FISH = data.fish.map(([id, name, lure]) => ({ tab: "fish", group: "Fish", id, name, lure, how: lure === "Standard" ? "" : `Needs the ${lure} Lure.`, icon: `fish/${slug(id)}` }));
const POOLS = Object.fromEntries(FISH.map(f => [f.name, Object.keys(data.pools).filter(id => data.pools[id].fish[f.name])
  .sort((a, b) => data.pools[b].fish[f.name] - data.pools[a].fish[f.name])]));
for (const f of FISH) f.places = POOLS[f.name].map(id => ({ ...data.pools[id].spot, chance: data.pools[id].fish[f.name] }));
const ITEMS = [...FISH, ...data.items];
for (const item of ITEMS) item.key = `${item.tab}/${item.id}`;
const byKey = new Map(ITEMS.map(item => [item.key, item]));
const areaOfPool = id => data.pools[id].area ?? data.pools[id].place;

function slug(name) { return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

function readItems() {
  const lures = { Standard: true, Lava: save.has({ flag: "hasLavaLure" }), Lifeblood: save.has({ flag: "HasLocketLure" }) };
  for (const item of ITEMS) {
    item.counts = !item.optional;
    if (item.tab === "fish") {
      item.done = save.has({ list: "ReelbugsDeposited", name: item.id, field: "IsDeposited" });
      item.carried = !item.done && save.amount("Collectables", item.id) > 0;
      item.canCatch = lures[item.lure];
    } else if (item.tab === "journal") {
      item.have = Math.min(save.kills(item.id), item.need);
      item.done = item.have >= item.need;
      if (item.steelSoul) item.counts = save.steelSoul;
    } else item.done = save.has(item.check);
    // Some places only exist before or after the world changes in Act 3.
    const now = item.places.filter(s => !s.act || (s.act === 3) === save.act3);
    item.spots = (now.length ? now : item.places).toSorted((a, b) => !!b.l - !!a.l); // places on a map first
    item.gone = item.places.length > 0 && !now.length;
  }
  readItems.lures = lures;
}
const left = list => list.filter(i => i.counts && !i.done);
const inTab = id => ITEMS.filter(i => i.tab === id);
const areas = item => [...new Set(item.spots.map(s => s.a))];
const whole = item => item.hint ? `${item.name} (${item.hint})` : item.name;

// ---- Parts of the page

// One strand per item, like the silk on Hornet's spool. A missing one is a snapped red strand.
function meter(list) {
  const items = list.filter(i => i.counts), step = Math.min(7, 392 / items.length), width = Math.max(step * items.length, 1);
  const x = i => ((i + 0.5) * step).toFixed(2);
  const lines = (keep, path) => items.map((item, i) => keep(item) ? path(x(i)) : "").join("");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${width} 22`);
  svg.style.width = width + "px";
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${items.filter(i => i.done).length} of ${items.length}`);
  svg.style.setProperty("--strand", Math.max(0.9, Math.min(1.8, step * 0.5)));
  svg.innerHTML = `<path class="found" d="${lines(i => i.done, x => `M${x} 1V21`)}"/><path class="snapped" d="${lines(i => !i.done, x => `M${x} 1V7M${x} 16V21`)}"/>`;
  const tip = el("span", { className: "tip", hidden: true });
  const at = e => { const box = svg.getBoundingClientRect(); return items[Math.min(items.length - 1, Math.max(0, Math.floor((e.clientX - box.left) / box.width * items.length)))]; };
  svg.addEventListener("pointermove", e => { const item = at(e); tip.textContent = `${whole(item)}${item.done ? "" : ", still missing"}`; tip.hidden = false; });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  svg.addEventListener("click", e => { 
    const item = at(e);
    if (item.done || item.carried) options.missing = false; // no filter may hide the item
    if (item.canCatch === false) options.lures = false;
    open(item.tab, item.key);
  });
  return el("div", { className: "meter" }, svg, tip);
}

const picture = (path, props) => path && el("img", { src: `/art/${path}.webp`, alt: "", loading: "lazy", onerror() { this.remove(); }, ...props });

function status(item) {
  if (item.done) return el("span", { className: "status got" }, item.tab === "fish" ? "Handed in" : item.tab === "journal" ? "Complete" : item.tab === "wishes" ? "Granted" : "Found");
  if (item.carried) return el("span", { className: "status carried" }, "Carrying");
  if (item.tab === "journal") return el("span", { className: "status" }, `${item.have} / ${item.need}`);
  return null;
}

function row(item, under) {
  const node = el("li", { className: `item${item.done ? " done" : ""}` }, el("button", { type: "button", id: item.key, ariaExpanded: "false", onclick: () => select(item.key) },
    el("span", { className: "icon" }, picture(item.icon)),
    el("span", { className: "text" }, el("span", { className: "name" }, item.name), el("span", { className: "under" }, under ?? item.hint ?? areas(item).slice(0, 3).join(", "))),
    status(item)));
  rows.set(item.key, node);
  return node;
}

function detail(item) {
  const need = item.need - item.have, here = areas(item);
  const place = (text, spot) => spot.l ? el("button", { type: "button", className: "place", onclick: () => map.show(item, item.spots.indexOf(spot)) }, text) : el("span", { className: "dim" }, `${text} (on no map)`);
  const text = [
    item.tab === "journal" && !item.done && el("p", {}, need === 1 ? "One more kill completes this entry." : `${need} more kills complete this entry.`),
    (item.how || item.note) && el("p", {}, item.how || item.note),
    item.gone && !item.done && el("p", { className: "dim" }, save.act3 ? "These places are from before Act 3 and have changed since." : "These places only open up in Act 3."),
    !item.counts && item.why && el("p", { className: "dim" }, `Doesn’t count towards completion: ${item.why}`),
  ];
  const shown = item.spots.some(s => s.l);
  const spots = item.tab !== "journal" ? item.spots.map(s => place(s.n ? `${s.n}, ${s.a}` : s.chance ? `${s.a} ${s.chance}%` : s.a, s))
    : here.map(area => { const list = item.spots.filter(s => s.a === area); return place(list.length > 1 ? `${area}, ${plural(list.length, "place")}` : area, list[0]); });
  return el("div", { className: "detail" }, item.tab === "journal" && picture(`enemies/${slug(item.id)}`, { className: "enemy" }), text,
    spots.length > 0 && el("div", { className: "places" }, el("span", { className: "dim" }, shown ? "Show on the map:" : "Not on any map:"), shown ? spots : here.join(", ")));
}

function select(key, { stay = false, scroll = false } = {}) {
  key = rows.get(key)?.firstChild.id ?? key; // on the fish tab, a fish stands for its pool
  const close = rows.get(selected);
  if (close) { close.classList.remove("open"); close.querySelector(".detail")?.remove(); close.firstChild.ariaExpanded = "false"; }
  selected = key === selected && !stay ? null : key;
  const node = rows.get(selected), item = byKey.get(selected);
  history.replaceState(null, "", "#" + tab + (item ? "/" + encodeURIComponent(selected) : ""));
  if (!node) { selected = null; return map.show(null); }
  node.classList.add("open");
  node.firstChild.ariaExpanded = "true";
  if (item) node.append(detail(item));
  if (item) map.show(item, Math.max(0, item.spots.indexOf(item.at)));
  else map.show({ key: selected, ...poolView(selected) });
  for (let up = node.parentElement; up; up = up.parentElement) if (up.tagName === "DETAILS") up.open = true;
  if (scroll) { node.scrollIntoView({ block: "center" }); node.firstChild.focus({ preventScroll: true }); }
}

function section(name, items, under, folded) {
  const n = left(items).length, head = [el("h3", {}, name), el("span", { className: n ? "count" : "count none" }, n ? `${n} left` : "Done")];
  const list = el("ul", {}, items.map(item => row(item, under?.(item))));
  return folded === undefined ? el("section", {}, el("div", { className: "head" }, head), list)
    : el("details", { className: "area", open: !folded }, el("summary", { className: "head", id: "area/" + name, onclick() { if (!this.parentElement.open) map.area(items.map(i => i.at).filter(Boolean)); } }, head), list);
}

// Give every item one place, using as few places as possible: keep taking the place with the most items not yet given one.
function byPlace(items) {
  const groups = new Map();
  let rest = items.filter(i => areas(i).length);
  while (rest.length) {
    const count = new Map();
    for (const item of rest) for (const area of areas(item)) count.set(area, (count.get(area) ?? 0) + 1);
    const best = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    const here = rest.filter(i => areas(i).includes(best));
    for (const item of here) item.at = item.spots.find(s => s.a === best);
    groups.set(best, here);
    rest = rest.filter(i => !areas(i).includes(best));
  }
  const nowhere = items.filter(i => !areas(i).length);
  if (nowhere.length) groups.set("No fixed place", nowhere);
  return [...groups];
}
const byKind = items => [...Map.groupBy(items, i => i.group)];
const alsoIn = area => item => { const more = areas(item).filter(a => a !== area); return more.length ? `Also in ${more.slice(0, 2).join(", ")}${more.length > 2 ? " and more" : ""}` : ""; };
const plain = text => text.toLowerCase().replaceAll("’", "'");
const matches = item => plain(`${whole(item)} ${item.group} ${item.how ?? ""} ${areas(item).join(" ")}`).includes(query);
const check = (label, name) => el("label", {}, el("input", { type: "checkbox", id: name, checked: options[name], onchange() { options[name] = this.checked; render(); } }), label);
const search = placeholder => el("input", { type: "search", id: "search", placeholder, ariaLabel: placeholder, value: typed, oninput() { typed = this.value; query = plain(typed).trim(); render(true); } });

// ---- The tabs

function overview() {
  const all = left(ITEMS).filter(matches), places = byPlace(all);
  map.pins(pinsFor(all), moved);
  const total = left(ITEMS).length;
  return [
    el("div", { className: "intro" }, el("p", { className: "big" }, total ? plural(total, "thing") + " left to find" : "Nothing left to find"),
      el("p", { className: "dim" }, `The game counts ${save.percent}% of a possible ${data.maxPercent}%, after ${plural(save.hours, "hour")} of play.`)),
    el("div", { className: "summary" }, TABS.slice(1).map(([id, name]) => {
      const list = inTab(id).filter(i => i.counts), done = list.filter(i => i.done).length;
      return el("div", { className: "line" }, el("a", { href: "#" + id }, name), el("span", { className: "dim" }, `${done} of ${list.length}`), meter(list));
    })),
    total > 0 && el("h2", {}, "By place"),
    total > 0 && el("div", { className: "controls" }, search("Search everything that’s left")),
    places.map(([area, items]) => section(area, items, item => [item.hint ?? item.group, alsoIn(area)(item)].filter(Boolean).join(". "), all.length > 25 && !query)),
    total > 0 && !all.length && el("p", { className: "dim" }, "Nothing that’s left matches your search."),
  ];
}

function collection(id) {
  const all = inTab(id), wide = options.byPlace[id] ??= id === "journal";
  const shown = all.filter(i => matches(i) && !(options.missing && i.done));
  const main = shown.filter(i => i.counts), extra = shown.filter(i => !i.counts);
  const groups = wide ? byPlace(main) : byKind(main);
  map.pins(pinsFor(main.filter(i => !i.done)), moved);
  return [
    header(id),
    el("div", { className: "controls" }, search("Search name or place"), check("Only missing", "missing"),
      id !== "journal" && el("label", {}, el("input", { type: "checkbox", id: "wide", checked: wide, onchange() { options.byPlace[id] = this.checked; render(); } }), "Group by place")),
    groups.map(([name, items]) => section(name, items, wide ? item => [item.hint, alsoIn(name)(item)].filter(Boolean).join(". ") : undefined)),
    extra.length > 0 && el("details", { className: "area extra" }, el("summary", { className: "head", id: "area/extra" }, el("h3", {}, "Doesn’t count towards completion"), el("span", { className: "count none" }, extra.length)), el("ul", {}, extra.map(i => row(i)))),
    !main.length && nothing(id, all),
  ];
}
const nothing = (id, all) => el("p", { className: "empty" }, query ? "Nothing matches your search." : `All ${all.filter(i => i.counts).length} done. Untick “Only missing” to look through them.`);

function header(id) {
  const all = inTab(id).filter(i => i.counts);
  return el("div", { className: "intro" }, el("h2", {}, title[id]), el("p", { className: "dim" }, `${all.filter(i => i.done).length} of ${all.length}`), meter(all));
}
const pinsFor = items => items.filter(i => i.spots.length).map(i => ({ key: i.key, name: whole(i), ...(i.at ?? i.spots[0]) }));

// ---- Fish: pools first, because one good pool can hold several missing fish

const CLOSE = 0.75; // a pool is good enough for a fish if it has at least this share of the fish's best chance
const GOALS = [[12, "Reeler’s Rite"], [22, "Lava Lure"], [36, "Bedchamber Key"], [60, "Reeler’s Memento"]];
const poolView = key => { const pool = data.pools[key.slice(5)]; return { name: pool.place, spots: pool.spot ? [pool.spot] : [] }; };

function fishing() {
  const lures = readItems.lures, chance = (f, id) => data.pools[id].fish[f.name] ?? 0;
  const missing = f => !f.done && !f.carried;
  const wanted = f => !(options.missing && !missing(f)) && !(options.lures && missing(f) && !f.canCatch);
  const needsLavaLure = (f, id) => id.startsWith("lava") && f.lure === "Standard" && !lures.Lava;
  const poolsFor = f => POOLS[f.name].filter(id => !needsLavaLure(f, id));
  const close = (f, id) => !needsLavaLure(f, id) && chance(f, id) >= CLOSE * chance(f, poolsFor(f)[0]);
  // Chance that one catch in this pool is a species you still need, with the better lure for it:
  // the Lifeblood Lure catches only Lifeblood fish, and the other lures never catch those.
  const fresh = id => Math.min(100, Math.max(...[true, false].map(blood => FISH.reduce((sum, f) => sum + ((f.lure === "Lifeblood") === blood
    && missing(f) && f.canCatch && !needsLavaLure(f, id) ? chance(f, id) : 0), 0))));

  // Pick as few pools as possible: keep taking the one with the best total chance for the fish not placed yet.
  const cards = new Map();
  const place = fish => {
    while (fish.length) {
      const total = id => fish.reduce((sum, f) => sum + (close(f, id) ? chance(f, id) : 0), 0);
      const id = Object.keys(data.pools).map(id => [id, total(id), fresh(id)]).sort((a, b) => b[1] - a[1] || b[2] - a[2])[0][0];
      cards.set(id, fish.filter(f => close(f, id)));
      fish = fish.filter(f => !close(f, id));
    }
  };
  place(FISH.filter(f => wanted(f) && missing(f)));
  place(FISH.filter(f => {
    if (!wanted(f) || missing(f)) return false;
    const card = poolsFor(f).find(id => cards.has(id) && close(f, id));
    if (card) cards.get(card).push(f);
    return !card;
  }));
  const others = (f, id) => poolsFor(f).filter(o => o !== id && chance(f, o) >= 0.4 * chance(f, poolsFor(f)[0]))
    .filter((o, i, all) => all.findIndex(p => data.pools[p].place === data.pools[o].place) === i).slice(0, 2);
  for (const [id, list] of cards) {
    const places = [id, ...list.flatMap(f => others(f, id))].map(o => data.pools[o].place + " " + areaOfPool(o));
    if (!plain(`${list.map(f => f.name).join(" ")} ${places.join(" ")}`).includes(query)) cards.delete(id);
  }

  const toCatch = ids => ids.reduce((sum, id) => sum + cards.get(id).filter(missing).length, 0);
  const groups = [...Map.groupBy(cards.keys(), areaOfPool)].sort((a, b) => toCatch(b[1]) - toCatch(a[1]) || a[0].localeCompare(b[0]));
  const showPool = id => map.show({ key: "pool:" + id, ...poolView("pool:" + id) });
  const drawPool = (id, index, ids) => {
    const pool = data.pools[id], list = cards.get(id), key = "pool:" + id;
    const extra = FISH.filter(f => wanted(f) && missing(f) && !list.includes(f) && chance(f, id) && !needsLavaLure(f, id)).sort((a, b) => chance(b, id) - chance(a, id));
    const node = el("li", { className: "item pool" }, el("button", { type: "button", id: key, ariaExpanded: "false", onclick: () => select(key) },
      el("span", { className: "text" }, el("span", { className: "name" }, pool.place !== areaOfPool(id) ? pool.place : ids.length > 1 ? `Pool ${index + 1}` : "Pool"), el("span", { className: "under" }, pool.text)),
      el("span", { className: list.some(missing) ? "status" : "status got" }, fresh(id) ? `${fresh(id)}% new fish` : list.some(missing) ? "Needs another lure" : "Done")),
    el("ul", { className: "fish" }, list.sort((a, b) => chance(b, id) - chance(a, id)).map(f => el("li", { className: missing(f) ? "" : "done" },
      el("span", { className: "icon" }, picture(f.icon)), el("span", { className: "name" }, f.name),
      el("span", { className: "tag" }, f.done ? "Handed in" : f.carried ? "Carrying" : f.lure !== "Standard" && `${f.lure} Lure`), el("b", {}, `${chance(f, id)}%`),
      others(f, id).length > 0 && el("span", { className: "or dim" }, "Or: ", others(f, id).map(o => el("button", { type: "button", className: "place", title: data.pools[o].text, onclick: () => showPool(o) }, `${data.pools[o].place === pool.place ? "another pool here" : data.pools[o].place} ${chance(f, o)}%`)))))),
    extra.length > 0 && el("p", { className: "dim" }, "Also possible here: " + extra.map(f => `${f.name} ${chance(f, id)}%`).join(", ")));
    rows.set(key, node);
    for (const f of list) rows.set(f.key, node);
    return node;
  };

  map.pins([...cards.keys()].filter(id => data.pools[id].spot).map(id => ({ key: "pool:" + id, name: `${data.pools[id].place}: ${cards.get(id).map(f => f.name).join(", ")}`, ...data.pools[id].spot })), moved);
  const handed = FISH.filter(f => f.done).length, carried = FISH.filter(f => f.carried).length;
  const goal = GOALS.find(([n]) => n > handed), more = goal && goal[0] - handed - carried;
  return [
    header("fish"),
    goal && el("p", { className: "goal" }, carried > 0 && `You’re carrying ${carried} new species to hand in. `, more > 0 ? `${more} more to catch for the ${goal[1]}.` : `That’s enough for the ${goal[1]}: visit Saltservant Scratch.`),
    el("div", { className: "controls" }, search("Search fish or place"), check("Only missing", "missing"), check("Only with lures I have", "lures")),
    groups.map(([area, ids]) => el("section", {}, el("div", { className: "head" }, el("h3", {}, area), el("span", { className: toCatch(ids) ? "count" : "count none" }, toCatch(ids) ? `${toCatch(ids)} to catch` : "Done")),
      el("ul", {}, ids.sort((a, b) => fresh(b) - fresh(a)).map(drawPool)))),
    !cards.size && (handed < 60 && !query ? el("p", { className: "empty" }, "No fish match these filters.") : nothing("fish", FISH)),
    cards.size > 0 && el("p", { className: "dim small" }, "Pools are picked so that you can catch several missing fish in one place, as long as each one’s chance there is close to its best. A chance is for your first cast in a pool, junk included. Lifeblood fish assume the Lifeblood Lure, all others assume another lure."),
  ];
}

// ---- Putting it together

const map = createMap($("map"), data, key => {
  if (rows.has(key)) return select(key, { stay: true, scroll: true });
  open(key.split("/")[0], key);
});

function render(typing) {
  if (!save) return;
  // Everything is built anew, so remember the keyboard focus and which areas are open.
  const list = $("list"), top = list.scrollTop, caret = $("search")?.selectionStart, focused = document.activeElement;
  const held = focused?.id || focused?.closest(".item")?.firstChild.id;
  const folds = new Map(moved || typing ? [] : [...list.querySelectorAll("details")].map(d => [d.firstChild.id, d.open]));
  $("tabs").replaceChildren(...TABS.map(([id, name]) => {
    const n = left(id === "left" ? ITEMS : inTab(id)).length;
    return el("a", { href: "#" + id, id: "tab/" + id, ariaCurrent: id === tab ? "page" : null }, name, el("b", { className: n ? "" : "none", ariaLabel: n ? `${n} left` : "done" }, n || "✓"));
  }));
  rows = new Map();
  for (const item of ITEMS) item.at = null; // the place that byPlace picks
  list.replaceChildren(...(tab === "left" ? overview() : tab === "fish" ? fishing() : collection(tab)).flat(2).filter(Boolean));
  for (const d of list.querySelectorAll("details")) d.open = folds.get(d.firstChild.id) ?? d.open;
  list.scrollTop = top;
  document.title = `${title[tab]} - Silksong companion`;
  if (selected) select(selected, { stay: true }); else map.show(null);
  if (held) $(held)?.focus({ preventScroll: true });
  if (held === "search") $("search")?.setSelectionRange(caret, caret);
}

function open(id, key = null) {
  tab = title[id] ? id : "left";
  selected = key;
  typed = query = "";
  moved = true;
  map.show(null);
  render();
  moved = false;
  $("list").scrollTop = 0;
  if (key) rows.get(key)?.scrollIntoView({ block: "center" });
  else history.replaceState(null, "", "#" + tab);
}
const route = () => { const [id, ...rest] = location.hash.slice(1).split("/"); open(id, rest.length ? decodeURIComponent(rest.join("/")) : null); };
addEventListener("hashchange", route);

// ---- Watching the save

let chosen = null, last = "";
const say = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; }; // screen readers read out every change
$("slot").onchange = () => { chosen = $("slot").value; refresh(); };

async function refresh() {
  try {
    const reply = await fetch("/saves");
    if (!reply.ok) throw new Error(await reply.text());
    const { saves, art } = await reply.json(), current = saves.find(s => s.id === chosen) ?? saves[0], stamp = `${current.id} ${current.modified}`;
    const several = new Set(saves.map(s => s.id.split("/")[0])).size > 1;
    $("slot").hidden = saves.length < 2;
    if ($("slot").options.length !== saves.length) $("slot").replaceChildren(...saves.map(s => el("option", { value: s.id }, `Slot ${s.slot}${several ? ` (${s.id.split("/")[0]})` : ""}`)));
    $("slot").value = current.id;
    if (stamp !== last) {
      const file = await fetch("/save/" + current.id);
      if (!file.ok) throw new Error(await file.text());
      save = readSave(await decodeSave(new Uint8Array(await file.arrayBuffer())));
      readItems();
      if (last) render(); else route();
      last = stamp;
    }
    map.art(art);
    say("saved", `${saves.length < 2 ? `Slot ${current.slot}, saved` : "Saved"} ${new Date(current.modified).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`);
    $("error").hidden = true;
  } catch (error) {
    say("error", error instanceof TypeError && /fetch/i.test(error.message)
      ? "The companion isn’t running. Start it again with “Start Companion.bat”."
      : `Couldn’t read the save, trying again: ${error.message}`);
    $("error").hidden = false;
  }
}
(async function watch() { await refresh(); setTimeout(watch, 3000); })();

// The map panel: one picture per layer, with pins on top. Drag to move, scroll to zoom.
import { el } from "./dom.js";

const UNIT = 100; // picture pixels per map unit
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function createMap(root, data, onPick) {
  const view = { layer: "main", x: 0, y: 0, z: 1 };
  let pins = [], focus = null, animation = 0, untouched = true, drawnZoom = 0;

  const base = el("img", { className: "base", alt: "", draggable: false });
  const lit = el("img", { className: "lit", alt: "", draggable: false, hidden: true });
  const marks = el("div", { className: "marks" });
  const stage = el("div", { className: "stage", tabIndex: 0, role: "application", ariaLabel: "Map. Arrow keys move it, plus and minus zoom." }, base, lit, marks);
  const layers = el("div", { className: "layers" });
  const button = (text, label, run) => el("button", { type: "button", textContent: text, title: label, ariaLabel: label, onclick: run });
  const noArt = el("p", { className: "no-art", hidden: true }, "There are no maps yet. Run “Draw Maps.bat” once to draw them from your own game files.");
  root.replaceChildren(stage, layers, noArt, el("div", { className: "zoom" },
    button("+", "Zoom in", () => zoom(1.5)), button("−", "Zoom out", () => zoom(1 / 1.5)), button("All", "Show the whole map", () => { untouched = true; go(fit()); })));

  const frame = () => data.layers[view.layer].frame;
  const px = ([x, y]) => [(x - frame()[0]) * UNIT, (frame()[1] - y) * UNIT];
  const size = () => [stage.clientWidth || 1, stage.clientHeight || 1];

  function apply() {
    stage.style.setProperty("--x", view.x + "px");
    stage.style.setProperty("--y", view.y + "px");
    stage.style.setProperty("--z", view.z);
    if (drawnZoom !== view.z) { drawnZoom = view.z; spread(); }
  }
  // Hide labels that would cover another one at this zoom.
  function spread() {
    marks.classList.toggle("far", view.z < 0.32);
    const shown = [];
    for (const node of marks.querySelectorAll(".label")) {
      const x = node.style.getPropertyValue("--px") * view.z, y = node.style.getPropertyValue("--py") * view.z, half = node.textContent.length * 3.6 + 4;
      node.hidden = shown.some(s => Math.abs(s.x - x) < s.half + half && Math.abs(s.y - y) < 15);
      if (!node.hidden) shown.push({ x, y, half });
    }
  }
  function fit() {
    const [w, h] = size(), [, , fw, fh] = frame(), z = Math.min(w / (fw * UNIT), h / (fh * UNIT));
    return { z, x: (w - fw * UNIT * z) / 2, y: (h - fh * UNIT * z) / 2 };
  }
  function clamp(next) {
    const [w, h] = size(), [, , fw, fh] = frame(), z = Math.min(2, Math.max(fit().z * 0.8, next.z));
    const keep = 80; // always leave a bit of the map in view
    return { z, x: Math.min(w - keep, Math.max(keep - fw * UNIT * z, next.x)), y: Math.min(h - keep, Math.max(keep - fh * UNIT * z, next.y)) };
  }
  function go(next, instantly) {
    cancelAnimationFrame(animation);
    next = clamp(next);
    if (instantly || calm.matches) { Object.assign(view, next); return apply(); }
    const from = { ...view }, start = performance.now();
    const step = now => {
      const t = Math.min(1, (now - start) / 380), e = 1 - (1 - t) ** 3;
      // Keep the point in the middle of the panel moving in a straight line while the zoom changes.
      const [w, h] = size(), z = from.z * (next.z / from.z) ** e;
      const mid = v => [(w / 2 - v.x) / v.z, (h / 2 - v.y) / v.z], [a, b] = [mid(from), mid(next)];
      Object.assign(view, { z, x: w / 2 - (a[0] + (b[0] - a[0]) * e) * z, y: h / 2 - (a[1] + (b[1] - a[1]) * e) * z });
      apply();
      if (t < 1) animation = requestAnimationFrame(step);
    };
    animation = requestAnimationFrame(step);
  }
  function zoom(factor, cx = size()[0] / 2, cy = size()[1] / 2, instantly) {
    untouched = false;
    const z = clamp({ ...view, z: view.z * factor }).z, f = z / view.z;
    go({ z, x: cx - (cx - view.x) * f, y: cy - (cy - view.y) * f }, instantly);
  }

  const at = (node, point) => { const [x, y] = px(point); node.style.setProperty("--px", x); node.style.setProperty("--py", y); return node; };
  const nearestBench = spot => spot.bench ?? data.benches.filter(b => b[0] === spot.l).map(b => [Math.hypot(b[1] - spot.x, b[2] - spot.y), b]).sort((a, b) => a[0] - b[0])[0]?.[1];

  function draw() {
    const here = focus?.spots.filter(s => s.l === view.layer) ?? [];
    stage.classList.toggle("focused", here.length > 0);
    const nodes = data.labels.filter(l => l[1] === view.layer).map(([text, , x, y]) => at(el("span", { className: "label", textContent: text }), [x, y]));
    for (const b of data.benches) if (b[0] === view.layer) nodes.push(at(el("i", { className: "bench" }), [b[1], b[2]]));
    for (const pin of pins) {
      if (pin.l !== view.layer || pin.key === focus?.key) continue;
      nodes.push(at(el("button", { type: "button", className: "pin", tabIndex: -1, title: pin.name, ariaLabel: pin.name, onclick: () => onPick(pin.key) }), [pin.x, pin.y]));
    }
    here.forEach((spot, i) => {
      if (spot.line) { const line = at(el("i", { className: "water" }), [spot.line[0], spot.y]); line.style.setProperty("--w", (spot.line[1] - spot.line[0]) * UNIT); nodes.push(line); }
      const text = spot.n ?? (spot.e ? "Entrance" : here.length === 1 ? focus.name : "");
      nodes.push(at(el("span", { className: i ? "target" : "target first" }, text && el("b", {}, text)), [spot.x, spot.y]));
    });
    const bench = here.length && nearestBench(here[0]);
    if (bench) nodes.push(at(el("span", { className: "bench near" }, el("b", {}, "Bench")), [bench[1], bench[2]]));
    marks.replaceChildren(...nodes);
    spread();
    // Light up the room itself.
    const room = here[0] && data.rooms[here[0].r];
    lit.hidden = !room;
    if (room) {
      const [, , fw, fh] = frame(), [x, y] = px([room[0], room[1] + room[3]]);
      lit.style.clipPath = `inset(${y}px ${fw * UNIT - x - room[2] * UNIT}px ${fh * UNIT - y - room[3] * UNIT}px ${x}px)`;
    }
    const count = id => pins.filter(p => p.l === id).length;
    const ids = Object.keys(data.layers).filter(id => id === "main" || id === view.layer || count(id) || focus?.spots.some(s => s.l === id));
    const held = layers.contains(document.activeElement);
    layers.replaceChildren(...ids.length < 2 ? [] : ids.map(id => el("button", {
      type: "button", ariaPressed: String(id === view.layer), onclick: () => { setLayer(id); draw(); },
    }, data.layers[id].name, count(id) > 0 && el("b", {}, count(id)))));
    if (held) layers.querySelector("[aria-pressed=true]")?.focus();
  }
  function setLayer(id) {
    if (view.layer === id) return;
    view.layer = id;
    untouched = true;
    [base, lit].forEach(img => { img.src = `/art/maps/${id}.webp`; img.style.width = frame()[2] * UNIT + "px"; img.style.height = frame()[3] * UNIT + "px"; });
    go(fit(), true);
  }
  view.layer = ""; setLayer("main");

  let drag = null;
  stage.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; cancelAnimationFrame(animation); drag = { id: e.pointerId, x: e.clientX - view.x, y: e.clientY - view.y }; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener("pointermove", e => { if (drag?.id === e.pointerId) { untouched = false; go({ z: view.z, x: e.clientX - drag.x, y: e.clientY - drag.y }, true); } });
  for (const type of ["pointerup", "pointercancel"]) stage.addEventListener(type, () => { drag = null; });
  stage.addEventListener("wheel", e => {
    e.preventDefault();
    const box = stage.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX - box.left, e.clientY - box.top, true);
  }, { passive: false });
  stage.addEventListener("keydown", e => {
    const move = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key];
    if (move) go({ z: view.z, x: view.x + move[0], y: view.y + move[1] }, true);
    else if (e.key === "+" || e.key === "=") zoom(1.5);
    else if (e.key === "-") zoom(1 / 1.5);
    else return;
    untouched = false;
    e.preventDefault();
  });
  new ResizeObserver(() => { if (focus) aim(true); else if (untouched) go(fit(), true); else go(view, true); }).observe(stage);

  // Zoom to the chosen place of the selected item, together with the nearest bench.
  function aim(instantly) {
    const spot = focus?.spots[0];
    if (!spot || !data.layers[spot.l]) return;
    setLayer(spot.l);
    draw();
    const bench = nearestBench(spot), points = [[spot.x, spot.y]];
    if (bench && Math.hypot(bench[1] - spot.x, bench[2] - spot.y) < 9) points.push([bench[1], bench[2]]);
    frameOn(points, instantly);
  }
  function frameOn(points, instantly) {
    const xs = points.map(p => px(p)[0]), ys = points.map(p => px(p)[1]), [w, h] = size();
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const z = Math.min(w / Math.max(700, right - left + 360), h / Math.max(420, bottom - top + 280), 1.6);
    go({ z, x: w / 2 - (left + right) / 2 * z, y: h / 2 - (top + bottom) / 2 * z }, instantly);
  }

  return {
    // pins: everything still missing in the current list, as {key, name, l, x, y}
    pins(list, moved) {
      pins = list.filter(p => data.layers[p.l]);
      if (moved && !focus) {
        const count = id => pins.filter(p => p.l === id).length;
        setLayer(count("main") || !pins.length ? "main" : Object.keys(data.layers).sort((a, b) => count(b) - count(a))[0]);
      }
      draw();
    },
    // item: {key, name, spots}, or null to show the whole map again. index: the spot to go to, which then comes first.
    show(item, index) {
      const had = !!focus, chosen = item?.spots[index ?? 0];
      const spots = (item?.spots ?? []).filter(s => data.layers[s.l]).sort((a, b) => (b === chosen) - (a === chosen));
      focus = spots.length ? { ...item, spots } : null;
      if (focus) return aim();
      draw();
      if (had) { untouched = true; go(fit()); }
    },
    // Zoom to a group of places without selecting one.
    area(spots) {
      const layer = spots.find(s => data.layers[s.l])?.l;
      if (!layer || focus) return;
      setLayer(layer);
      draw();
      untouched = false;
      frameOn(spots.filter(s => s.l === layer).map(s => [s.x, s.y]));
    },
    art(ready) {
      if (ready && stage.hidden) { base.src = lit.src = `${base.getAttribute("src").split("?")[0]}?drawn`; stage.hidden = false; draw(); }
      noArt.hidden = ready;
      stage.hidden = layers.hidden = !ready;
    },
  };
}

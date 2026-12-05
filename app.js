/* LoopHR supplementary page. All data comes from data.js (window.SUPP), written by build.py. */
(() => {
"use strict";
const D = window.SUPP;
const $ = (s, el = document) => el.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === "style") el.style.cssText = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function pressed(buttons, active) { buttons.forEach(b => b.setAttribute("aria-pressed", String(b === active))); }
function segment(container, items, onPick, initial = 0) {
  const btns = items.map((it, i) => h("button", { type: "button", on: { click: () => { pressed(btns, btns[i]); onPick(i); } } }, it));
  container.replaceChildren(...btns);
  pressed(btns, btns[initial]);
  return btns;
}
const LOOP_COLORS = ["#efe9f8", "#cbbbe8", "#9d83d4", "#5d3fa3"];  // 1..4 loops, as in the paper

/* =============================================================== zoom viewer */
class Group {
  constructor(init = { z: 1, cx: 0.5, cy: 0.5 }) { this.init = { ...init }; this.s = { ...init }; this.views = new Set(); this.listeners = []; }
  set(p) { Object.assign(this.s, p); this.views.forEach(v => v.render()); this.listeners.forEach(f => f()); }
  reset() { this.set({ ...this.init }); }
  first() { return [...this.views].find(v => v.el.isConnected); }
}
class ZoomView {
  constructor({ iw, ih, group, src, label = "", sub = "", aspect }) {
    this.iw = iw; this.ih = ih; this.g = group;
    this.el = h("div", { class: "zv", style: aspect ? `aspect-ratio:${aspect}` : "" });
    this.loading = h("div", { class: "zv-loading" }, "loading…");
    this.img = h("img", { alt: label, draggable: "false" });
    this.img.addEventListener("load", () => { this.loading.hidden = true; });
    this.stage = h("div", { class: "zv-stage" }, this.img);
    this.el.append(this.loading, h("div", { class: "zv-layer" }, this.stage));
    if (label) this.el.append(h("span", { class: "zv-label" }, label));
    if (sub) this.el.append(h("span", { class: "zv-sub" }, sub));
    this.img.src = src;
    group.views.add(this);
    new ResizeObserver(() => this.render()).observe(this.el);
    this.bind();
  }
  geom() { const W = this.el.clientWidth, H = this.el.clientHeight; return { W, H, fit: Math.min(W / this.iw, H / this.ih) }; }
  maxZ(fit) { return Math.max(1, 2 / fit); }
  clamp({ z, cx, cy }) {
    const { W, H, fit } = this.geom();
    if (!W) return { z, cx, cy };
    z = clamp(z, 1, this.maxZ(fit));
    const s = fit * z, hw = W / (2 * this.iw * s), hh = H / (2 * this.ih * s);
    cx = hw >= 0.5 ? 0.5 : clamp(cx, hw, 1 - hw);
    cy = hh >= 0.5 ? 0.5 : clamp(cy, hh, 1 - hh);
    return { z, cx, cy };
  }
  render() {
    const { W, H, fit } = this.geom();
    if (!W) return;
    const { z, cx, cy } = this.clamp(this.g.s), s = fit * z;
    this.stage.style.width = this.iw + "px"; this.stage.style.height = this.ih + "px";
    this.stage.style.transform = `translate(${W / 2 - cx * this.iw * s}px, ${H / 2 - cy * this.ih * s}px) scale(${s})`;
    this.el.style.touchAction = z > 1.01 ? "none" : "pan-y";
  }
  scaleNow() { return this.geom().fit * this.clamp(this.g.s).z; }
  zoomAt(mx, my, factor) {
    const { W, H, fit } = this.geom(), cur = this.clamp(this.g.s), s = fit * cur.z;
    const px = cur.cx + (mx - W / 2) / (this.iw * s), py = cur.cy + (my - H / 2) / (this.ih * s);
    const z = clamp(cur.z * factor, 1, this.maxZ(fit)), s2 = fit * z;
    this.g.set(this.clamp({ z, cx: px - (mx - W / 2) / (this.iw * s2), cy: py - (my - H / 2) / (this.ih * s2) }));
  }
  bind() {
    const pts = new Map(), el = this.el;
    el.addEventListener("pointerdown", e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.classList.add("dragging"); });
    el.addEventListener("pointermove", e => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId), cur = { x: e.clientX, y: e.clientY };
      if (pts.size === 1) {
        const s = this.scaleNow(), st = this.clamp(this.g.s);
        this.g.set(this.clamp({ z: st.z, cx: st.cx - (cur.x - prev.x) / (this.iw * s), cy: st.cy - (cur.y - prev.y) / (this.ih * s) }));
      } else if (pts.size === 2) {
        const other = [...pts.entries()].find(([id]) => id !== e.pointerId)[1];
        const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(cur.x - other.x, cur.y - other.y);
        const r = el.getBoundingClientRect();
        if (d0 > 0) this.zoomAt((cur.x + other.x) / 2 - r.left, (cur.y + other.y) / 2 - r.top, d1 / d0);
      }
      pts.set(e.pointerId, cur);
    });
    const up = e => { pts.delete(e.pointerId); if (!pts.size) el.classList.remove("dragging"); };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", e => { e.preventDefault(); const r = el.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0018)); }, { passive: false });
    el.addEventListener("dblclick", e => {
      const r = el.getBoundingClientRect(), { fit } = this.geom(), z = this.clamp(this.g.s).z;
      if (z > 1.05) this.g.set({ z: 1, cx: 0.5, cy: 0.5 });
      else this.zoomAt(e.clientX - r.left, e.clientY - r.top, 1 / fit / z);
    });
  }
}
function toolbar(container, group, extra = []) {
  const read = h("span", { class: "zoom-read", "aria-live": "polite" });
  const btn = (txt, fn, title) => h("button", { class: "btn", type: "button", title, on: { click: fn } }, txt);
  const at = f => { const v = group.first(); if (v) { const { W, H, fit } = v.geom(); v.zoomAt(W / 2, H / 2, f(v, fit)); } };
  container.replaceChildren(
    btn("Fit", () => group.set({ z: 1, cx: 0.5, cy: 0.5 }), "Whole image"),
    btn("1:1", () => at((v, fit) => 1 / fit / v.clamp(group.s).z), "Native pixels"),
    btn("−", () => at(() => 1 / 1.6), "Zoom out"),
    btn("+", () => at(() => 1.6), "Zoom in"),
    read, ...extra);
  const upd = () => { const v = group.first(); if (v) read.textContent = `${Math.round(v.scaleNow() * 100)}% of native`; };
  group.listeners.push(upd);
  requestAnimationFrame(upd);
}

/* =============================================================== lightbox */
const LB = { list: [], i: 0, last: null };
const lb = $("#lightbox");
// items: [{src, w, h, info}]; w/h = pixel size the zoom treats as 1:1
function openLB(list, i) {
  LB.list = list; LB.i = (i + list.length) % list.length;
  const it = list[LB.i];
  if (lb.hidden) LB.last = document.activeElement;
  lb.hidden = false;
  document.body.style.overflow = "hidden";
  const g = new Group();
  const v = new ZoomView({ iw: it.w, ih: it.h, group: g, src: it.src });
  $("#lb-view").replaceChildren(v.el);
  $("#lb-info").textContent = it.info || "";
  toolbar($("#lb-tools"), g, [h("button", { class: "btn", type: "button", on: { click: closeLB } }, "Close ✕")]);
  $("#lb-prev").hidden = $("#lb-next").hidden = list.length < 2;
  $("#lb-tools .btn:last-child").focus();
}
function closeLB() { lb.hidden = true; document.body.style.overflow = ""; $("#lb-view").replaceChildren(); if (LB.last) LB.last.focus(); }
$("#lb-prev").addEventListener("click", () => openLB(LB.list, LB.i - 1));
$("#lb-next").addEventListener("click", () => openLB(LB.list, LB.i + 1));
document.addEventListener("keydown", e => {
  if (lb.hidden) return;
  if (e.key === "Escape") closeLB();
  else if (e.key === "ArrowLeft") openLB(LB.list, LB.i - 1);
  else if (e.key === "ArrowRight") openLB(LB.list, LB.i + 1);
});

/* =============================================================== mosaics */
const sizeText = t => t.native ? `${t.native[0]} × ${t.native[1]}` : `${t.w} × ${t.h}`;
function mosaic(container, rows, note) {
  const flat = rows.flat();
  const list = flat.map(t => ({ src: t.src, w: t.w, h: t.h, info: `${sizeText(t)} sample · ${note} (${t.w} × ${t.h})` }));
  let k = 0;
  for (const row of rows) {
    const r = h("div", { class: "mrow" });
    for (const t of row) {
      const idx = k++;
      r.append(h("button", { class: "tile", type: "button", style: `flex:${t.w / t.h} 1 0; aspect-ratio:${t.w}/${t.h}`,
        "aria-label": `Open ${sizeText(t)} sample`, on: { click: () => openLB(list, idx) } },
        h("img", { src: t.thumb, alt: `${sizeText(t)} sample`, loading: "lazy" }), h("span", { class: "tag" }, sizeText(t))));
    }
    container.append(r);
  }
}
mosaic($("#teaser"), D.teaser, "shown at the resolution of the paper's teaser figure");
mosaic($("#gal"), D.gallery, "shown at the resolution of the paper's gallery figure");

/* =============================================================== bars */
(function bars() {
  const rows = D.table.rows;
  const find = (m, b) => rows.find(r => r.cells[0].text.startsWith(m) && r.cells[1].text === b);
  const pairs = [["DemoFusion", "SDXL"], ["HRDiT", "FLUX.1-dev"], ["FLUX.1-Krea-dev, direct", "FLUX.1-Krea"]]
    .map(([m, b]) => ({ base: b, other: find(m, b), ours: find("LoopHR", b), name: m.replace("FLUX.1-Krea-dev, direct", "Direct") }))
    .filter(p => p.other && p.ours);
  const metrics = [
    { name: "P-FID at 4096² ↓", col: 8, fmt: v => v.toFixed(2), delta: (o, u) => `${((u - o) / o * 100).toFixed(1)}%` },
    { name: "Time (s) ↓", col: 11, fmt: v => String(v), delta: (o, u) => `${(o / u).toFixed(2)}× faster` },
    { name: "Memory (GiB) ↓", col: 12, fmt: v => v.toFixed(1), delta: (o, u) => `${(o / u).toFixed(2)}× less` },
  ];
  const box = $("#bars");
  function draw(mi) {
    const m = metrics[mi], max = Math.max(...pairs.flatMap(p => [p.other.cells[m.col].value, p.ours.cells[m.col].value]));
    box.replaceChildren(...pairs.map(p => {
      const o = p.other.cells[m.col].value, u = p.ours.cells[m.col].value;
      const bar = (lab, v, ours) => h("div", { class: "bar" + (ours ? " ours" : "") },
        h("div", { class: "lab" }, h("span", {}, lab), h("b", {}, m.fmt(v))),
        h("div", { class: "track" }, h("div", { class: "fill", style: `transform:scaleX(${reduced ? v / max : 0})`, "data-v": v / max })));
      return h("div", { class: "bar-group" }, h("h4", {}, `Base: ${p.base}`), bar(p.name, o, false), bar("LoopHR", u, true),
        h("span", { class: "delta" }, m.delta(o, u)));
    }));
    requestAnimationFrame(() => requestAnimationFrame(() => box.querySelectorAll(".fill").forEach(f => { f.style.transform = `scaleX(${f.dataset.v})`; })));
  }
  segment($("#bars-metric"), metrics.map(m => m.name), draw);
  draw(0);
})();

/* =============================================================== video */
if (D.video) { $("#video").hidden = false; $("#nav-video").hidden = false; $("#video-el").src = D.video; }

/* =============================================================== method */
(function method() {
  const m = D.method, btn = $("#method-fig");
  btn.append(h("img", { src: m.src, alt: "Overview of LoopHR: reference trajectory, window sampling, loop allocation and low-pass guidance" }));
  btn.addEventListener("click", () => openLB([{ src: m.src, w: Math.round(m.w * 4), h: Math.round(m.h * 4), info: "Method overview (vector figure from the paper)" }], 0));
})();

/* =============================================================== runs: shared helpers */
const RUNS = D.runs || [];
function windowCells(st) {
  // the central stride cell of every window; edge windows extend to the border
  const [H, W] = st.size, t = st.tile, s = st.stride;
  const lastY = Math.max(...st.coords.map(c => c[0])), lastX = Math.max(...st.coords.map(c => c[1]));
  return st.coords.map(([y, x]) => {
    const y0 = y === 0 ? 0 : y + t / 2 - s / 2, x0 = x === 0 ? 0 : x + t / 2 - s / 2;
    const y1 = y === lastY ? H : y + t / 2 + s / 2, x1 = x === lastX ? W : x + t / 2 + s / 2;
    return { x0: x0 / W, y0: y0 / H, x1: x1 / W, y1: y1 / H, wx: x / W, wy: y / H, ww: t / W, wh: t / H };
  });
}
function decisions(st, step) {
  const hard = new Set(st.steps[step].hard), flat = new Set(st.flat);
  return st.coords.map((_, k) => flat.has(k) ? "flat" : hard.has(k) ? "deep" : "shallow");
}
function runChips(container, onPick, initial = 0) {
  const btns = RUNS.map((r, i) => h("button", { class: "chip", type: "button", title: r.prompt, on: { click: () => { pressed(btns, btns[i]); onPick(i); } } }, r.label));
  container.replaceChildren(...btns);
  if (btns[initial]) pressed(btns, btns[initial]);
}
const imgCache = new Map();
function loadImg(src) {
  if (!imgCache.has(src)) imgCache.set(src, new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }));
  return imgCache.get(src);
}

/* =============================================================== loop animation */
(function loopAnim() {
  const cv = $("#anim"), box = cv.parentElement;
  if (!RUNS.length) { $("#loop").hidden = true; return; }
  const col = { bg: "#0d0e13", text: "#d9dde5", dim: "#7d8492", ref: "#5b9be0", win: "#58c088", l2: LOOP_COLORS[1], l4: "#7b5cd6", ring: "#8f73e0" };
  $("#anim-legend").append(
    h("span", {}, h("i", { style: `background:transparent;border:2px solid ${col.ref}` }), "flat: takes the reference"),
    h("span", {}, h("i", { style: `background:${col.l2}` }), "2 loops: converged, exits early"),
    h("span", {}, h("i", { style: `background:${col.l4}` }), "4 loops: not yet converged"));
  let run = RUNS.findIndex(r => r.name === "bookshop"); if (run < 0) run = 0;
  let st, cells, step = 0, dec = [], frame = null, playing = !reduced, speed = 2, t0 = performance.now(), last = t0, clock = 0, batches = [], done = [];
  const B = { fly: 0.35, loop: 0.3, exit: 0.35 };
  const batchDur = B.fly + 4 * B.loop + B.exit;
  const pause = 1.6;
  function setup() {
    const r = RUNS[run]; st = r.stages[r.stages.length - 1]; cells = windowCells(st);
    step = Math.min(6, st.steps.length - 1);
    prepStep();
  }
  function prepStep() {
    dec = decisions(st, step); clock = 0; done = new Array(cells.length).fill(null);
    const rows = [...new Set(st.coords.map(c => c[0]))];
    batches = rows.map(y => st.coords.map((c, k) => c[0] === y ? k : -1).filter(k => k >= 0));
    frame = null;
    const src = RUNS[run].stages[RUNS[run].stages.length - 1].frames[step];
    loadImg(src).then(im => { if (src === RUNS[run].stages[RUNS[run].stages.length - 1].frames[step]) frame = im; });  // ignore a stale load
  }
  runChips($("#anim-runs"), i => { run = i; setup(); }, run);
  $("#anim-play").textContent = playing ? "Pause" : "Play";
  $("#anim-play").addEventListener("click", () => { playing = !playing; $("#anim-play").textContent = playing ? "Pause" : "Play"; });
  $("#anim-speed").addEventListener("click", () => { speed = speed === 4 ? 1 : speed * 2; $("#anim-speed").textContent = `Speed ×${speed}`; });
  $("#anim-speed").textContent = `Speed ×${speed}`;
  setup();

  let W = 0, Hh = 0, L = {};
  function layout() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = box.clientWidth;
    const narrow = W < 680;
    const m = narrow ? 14 : 26;
    let P;
    if (narrow) { P = (W - 3 * m) / 2; Hh = P + 300; L = { inp: [m, 34, P], out: [W - m - P, 34, P], model: { x0: m, x1: W - m, y: P + 34 + 150 } }; }
    else { P = Math.min(W * 0.3, 430); Hh = P + 84; L = { inp: [m, 46, P], out: [W - m - P, 46, P], model: { x0: m + P + 30, x1: W - m - P - 30, y: 46 + P / 2 } }; }
    const mm = L.model, cx = (mm.x0 + mm.x1) / 2, span = mm.x1 - mm.x0;
    L.ring = { x: cx, y: mm.y, r: Math.min(narrow ? 70 : 88, span * 0.2) };
    const gapBox = Math.min(62, Math.max(44, span * 0.5 - L.ring.r - 30));
    L.pre = { x: cx - L.ring.r - gapBox, y: mm.y };
    L.dec = { x: cx + L.ring.r + gapBox, y: mm.y };
    L.tok = Math.max(14, Math.min(26, P / 15));
    L.narrow = narrow;
    cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); cv.style.height = Hh + "px";
    cv.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  new ResizeObserver(layout).observe(box);
  layout();

  const ease = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  const lerp = (a, b, f) => a + (b - a) * f;
  function bez(p0, p1, p2, f) { const u = 1 - f; return [u * u * p0[0] + 2 * u * f * p1[0] + f * f * p2[0], u * u * p0[1] + 2 * u * f * p1[1] + f * f * p2[1]]; }
  function cellCenter(panel, c) { const [x, y, P] = panel; return [x + (c.x0 + c.x1) / 2 * P, y + (c.y0 + c.y1) / 2 * P]; }
  function rr(ctx, x, y, w, hh, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, hh, r) : ctx.rect(x, y, w, hh); }
  function drawPanel(ctx, panel, dimmed) {
    const [x, y, P] = panel;
    ctx.fillStyle = "#1a1c24"; ctx.fillRect(x, y, P, P);
    if (frame) { ctx.globalAlpha = dimmed ? 0.28 : 1; ctx.drawImage(frame, x, y, P, P); ctx.globalAlpha = 1; }
    ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, P - 1, P - 1);
  }
  function token(ctx, k, x, y, size, border, glow) {
    const c = cells[k], [, , P] = L.inp;
    ctx.save();
    if (glow) { ctx.shadowColor = border; ctx.shadowBlur = glow; }
    rr(ctx, x - size / 2, y - size / 2, size, size, 3); ctx.fillStyle = "#222"; ctx.fill();
    ctx.shadowBlur = 0;
    if (frame) {
      ctx.save(); rr(ctx, x - size / 2, y - size / 2, size, size, 3); ctx.clip();
      const fw = frame.naturalWidth, fh = frame.naturalHeight;
      ctx.drawImage(frame, c.wx * fw, c.wy * fh, c.ww * fw, c.wh * fh, x - size / 2, y - size / 2, size, size);
      ctx.restore();
    }
    rr(ctx, x - size / 2, y - size / 2, size, size, 3); ctx.strokeStyle = border; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    void P;
  }
  function text(ctx, s, x, y, colr, size = 12, align = "left", weight = 500) {
    ctx.fillStyle = colr; ctx.font = `${weight} ${size}px ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif`; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillText(s, x, y);
  }
  function frameDraw(now) {
    // schedule the next frame first, so that an error in one frame cannot stop the animation
    requestAnimationFrame(frameDraw);
    // the first rAF timestamp can be earlier than the performance.now() taken at start-up; a negative dt
    // made the clock negative, batches[-1] undefined, and the loop died on the first frame (blank panel)
    const dt = clamp((now - last) / 1000, 0, 0.1); last = Math.max(last, now);
    if (playing) clock += dt * speed;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = col.bg; ctx.fillRect(0, 0, W, Hh);
    const total = batches.length * batchDur;
    if (clock > total + pause) { step = (step + 1) % st.steps.length; prepStep(); }
    const bi = clamp(Math.floor(clock / batchDur), 0, batches.length - 1), bt = clock - bi * batchDur;
    // finished cells
    for (let b = 0; b < batches.length; b++) {
      for (const k of batches[b]) {
        const endT = b * batchDur + (dec[k] === "deep" ? batchDur : dec[k] === "flat" ? B.fly + 2 * B.loop : B.fly + 2 * B.loop + B.exit);
        done[k] = clock >= endT ? dec[k] : null;
      }
    }
    // panels
    drawPanel(ctx, L.inp, false);
    drawPanel(ctx, L.out, true);
    const [ix, iy, P] = L.inp, [ox, oy] = L.out;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k], x = ox + c.x0 * P, y = oy + c.y0 * P, w = (c.x1 - c.x0) * P, hh = (c.y1 - c.y0) * P;
      if (done[k] === "deep") { ctx.fillStyle = "rgba(123,92,214,0.62)"; ctx.fillRect(x, y, w, hh); }
      else if (done[k] === "shallow") { ctx.fillStyle = "rgba(203,187,232,0.42)"; ctx.fillRect(x, y, w, hh); }
      else if (done[k] === "flat") { ctx.strokeStyle = col.ref; ctx.lineWidth = 1.5; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, hh - 3); }
      if (done[k] && frame) { ctx.save(); ctx.globalAlpha = done[k] === "flat" ? 0.55 : 0.4; ctx.beginPath(); ctx.rect(x, y, w, hh); ctx.clip(); ctx.drawImage(frame, ox, oy, P, P); ctx.restore(); }
    }
    // grid on input + current batch highlight
    ctx.strokeStyle = "rgba(255,255,255,0.10)"; ctx.lineWidth = 1;
    for (const c of cells) ctx.strokeRect(ix + c.x0 * P + 0.5, iy + c.y0 * P + 0.5, (c.x1 - c.x0) * P - 1, (c.y1 - c.y0) * P - 1);
    const cur = clock < total ? batches[bi] : [];
    if (cur.length) {
      const c0 = cells[cur[0]], c1 = cells[cur[cur.length - 1]];
      ctx.strokeStyle = col.win; ctx.lineWidth = 2;
      ctx.strokeRect(ix + c0.x0 * P, iy + c0.y0 * P, (c1.x1 - c0.x0) * P, (c0.y1 - c0.y0) * P);
    }
    // model
    const R = L.ring, tok = L.tok;
    const loopNow = cur.length ? (bt < B.fly ? 0 : Math.min(4, Math.floor((bt - B.fly) / B.loop) + 1)) : 0;
    const deepPhase = loopNow > 2;
    ctx.save();
    ctx.lineWidth = 10; ctx.strokeStyle = "rgba(143,115,224,0.14)"; ctx.beginPath(); ctx.arc(R.x, R.y, R.r, 0, 7); ctx.stroke();
    const spin = (clock * 2.2) % (Math.PI * 2);
    ctx.lineWidth = 3; ctx.strokeStyle = deepPhase ? "#a58cf0" : col.ring;
    if (cur.length && loopNow > 0) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = deepPhase ? 18 : 10; }
    ctx.beginPath(); ctx.arc(R.x, R.y, R.r, spin, spin + Math.PI * 1.5); ctx.stroke();
    ctx.shadowBlur = 0;
    const ah = spin + Math.PI * 1.5, axp = R.x + R.r * Math.cos(ah), ayp = R.y + R.r * Math.sin(ah);
    ctx.fillStyle = ctx.strokeStyle; ctx.beginPath();
    ctx.moveTo(axp + 9 * Math.cos(ah + Math.PI / 2), ayp + 9 * Math.sin(ah + Math.PI / 2));
    ctx.lineTo(axp + 7 * Math.cos(ah), ayp + 7 * Math.sin(ah)); ctx.lineTo(axp - 7 * Math.cos(ah), ayp - 7 * Math.sin(ah)); ctx.fill();
    ctx.restore();
    for (const [p, lab] of [[L.pre, "embed"], [L.dec, "decode"]]) {
      rr(ctx, p.x - 26, p.y - 30, 52, 60, 8); ctx.fillStyle = "#1c1f29"; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1; ctx.stroke();
      text(ctx, lab, p.x, p.y, col.dim, 11, "center");
    }
    text(ctx, loopNow ? `loop ${loopNow}` : "shared block", R.x, R.y - 8, col.text, loopNow ? 18 : 13, "center", 650);
    text(ctx, loopNow ? (loopNow <= 2 ? "all windows" : "top-q windows") : "×2 or ×4", R.x, R.y + 14, col.dim, 11, "center");
    text(ctx, "Looped-DiT · frozen · 512² windows", R.x, R.y - R.r - 26, col.text, 12, "center", 600);
    // labels
    const r = RUNS[run], t = st.ts[step];
    text(ctx, `x₀ at t = ${t.toFixed(2)} · ${st.size[1]}²`, ix, iy - 16, col.text, 12, "left", 600);
    text(ctx, `windows sent deep: ${st.steps[step].hard.length} of ${cells.length}`, ox, oy - 16, col.text, 12, "left", 600);
    text(ctx, `step ${step + 1} of ${st.steps.length} · top-q share ${st.steps[step].q.toFixed(2)}`, ox, oy + P + 16, col.dim, 11, "left");
    text(ctx, "512² windows, stride 256", ix, iy + P + 16, col.dim, 11, "left");
    void r;
    // tokens of the current batch
    if (cur.length) {
      const n = cur.length;
      cur.forEach((k, j) => {
        const c = cells[k], from = cellCenter(L.inp, c), to = cellCenter(L.out, c), d = dec[k];
        const ang = (j / n) * Math.PI * 2 + clock * (loopNow > 2 ? 3.2 : 2.2);
        const onRing = [R.x + R.r * Math.cos(ang), R.y + R.r * Math.sin(ang)];
        if (d === "flat") {
          // bypass the block along the reference path
          const f = clamp(bt / (B.fly + 2 * B.loop), 0, 1);
          if (f >= 1) return;
          const ctrl = [R.x, L.narrow ? R.y + R.r + 70 : R.y + R.r + 90];
          const [x, y] = bez(from, ctrl, to, ease(f));
          token(ctx, k, x, y, tok * 0.85, col.ref, 8);
          return;
        }
        if (bt < B.fly) { const f = ease(bt / B.fly); const [x, y] = bez(from, [L.pre.x, L.pre.y - 60], onRing, f); token(ctx, k, x, y, lerp(tok * 0.7, tok, f), col.win, 6); return; }
        const exitAt = d === "deep" ? B.fly + 4 * B.loop : B.fly + 2 * B.loop;
        if (bt < exitAt) { token(ctx, k, onRing[0], onRing[1], tok, loopNow > 2 ? col.l4 : col.l2, loopNow > 2 ? 14 : 8); return; }
        const f = (bt - exitAt) / B.exit;
        if (f >= 1) return;
        const [x, y] = bez(onRing, [L.dec.x, L.dec.y - 70], to, ease(f));
        token(ctx, k, x, y, lerp(tok, tok * 0.7, f), d === "deep" ? col.l4 : col.l2, 6);
      });
    } else if (clock >= total) {
      const deep = dec.filter(d => d === "deep").length, flat = dec.filter(d => d === "flat").length;
      const msg = `t = ${st.ts[step].toFixed(2)}: ${deep} deep · ${dec.length - deep - flat} early exit · ${flat} flat`;
      ctx.fillStyle = "rgba(13,14,19,0.75)"; rr(ctx, R.x - 150, R.y + R.r + 18, 300, 30, 8); ctx.fill();
      text(ctx, msg, R.x, R.y + R.r + 33, col.text, 12, "center", 600);
    }
  }
  requestAnimationFrame(frameDraw);
})();

/* =============================================================== loop depth */
(function loopDepth() {
  const box = $("#depth"), k = $("#depth-k");
  let ci = 0;
  segment($("#depth-case"), D.depth.map(c => c.name), i => { ci = i; depth(); });
  const imgBox = h("div", { class: "ev-img" }, h("img", { alt: "Output" }), h("img", { class: "inset", alt: "Native-pixel inset" }));
  const entBox = h("div", { class: "ev-img" }, h("img", { alt: "Attention entropy" }));
  box.append(imgBox, entBox);
  function depth() {
    const e = D.depth[ci].loops[k.value - 1];
    imgBox.children[0].src = e.image; imgBox.children[1].src = e.inset; entBox.children[0].src = e.entropy;
    $("#depth-k-v").textContent = k.value;
  }
  k.addEventListener("input", depth);
  D.depth.forEach(c => c.loops.forEach(l => [l.image, l.inset, l.entropy].forEach(s => { const im = new Image(); im.src = s; })));
  depth();
})();

/* =============================================================== comparisons */
(function compare() {
  const P = D.compare;
  let pi = 0, other = 1;
  const strip = $("#cmp-prompts");
  const tbtn = P.map((p, i) => h("button", { type: "button", on: { click: () => { pi = i; other = Math.min(other, p.cells.length - 1); draw(); } } },
    h("img", { src: p.cells[0].src, alt: "", loading: "lazy" }), h("span", {}, p.name)));
  strip.append(...tbtn);
  function cellFig(c) {
    const list = P[pi].cells.map(x => ({ src: x.src, w: x.w, h: x.h, info: `${P[pi].name} · ${x.method} (${x.base}) · 4096² sample shown at ${x.w}² as in the paper figure` }));
    return h("figure", {}, h("img", { src: c.src, alt: `${c.method}`, on: { click: () => openLB(list, P[pi].cells.indexOf(c)) } }),
      h("figcaption", {}, h("b", {}, c.method), h("span", {}, c.base)));
  }
  function draw() {
    pressed(tbtn, tbtn[pi]);
    const cells = P[pi].cells;
    $("#cmp-pair").replaceChildren(cellFig(cells[0]), cellFig(cells[other]));
    $("#cmp-grid").replaceChildren(...cells.map((c, i) => h("button", { type: "button", class: i === 0 ? "ours" : "", "aria-pressed": String(i === other),
      on: { click: () => { if (i) { other = i; draw(); } } } }, h("img", { src: c.src, alt: c.method, loading: "lazy" }), h("span", {}, c.method))));
  }
  draw();
})();

/* =============================================================== ablation */
(function ablation() {
  const A = D.ablation, box = $("#abl");
  A.rows.forEach(row => {
    const list = [...row.cells.map(c => ({ src: c.src, w: c.w, h: c.h, info: `${c.label} · 512² crop at native pixels` })),
      { src: row.full.src, w: row.full.w, h: row.full.h, info: "Ours, whole image (downsampled); the box marks the crop" }];
    box.append(h("div", { class: "abl-row" },
      ...row.cells.map((c, i) => h("figure", { class: c.label === "Ours" ? "ours" : "" }, h("img", { src: c.src, alt: c.label, loading: "lazy", on: { click: () => openLB(list, i) } }), c.label)),
      h("figure", {}, h("img", { src: row.full.src, alt: "Whole image", loading: "lazy", on: { click: () => openLB(list, 5) } }), "whole image")));
  });
})();

/* =============================================================== table */
(function table() {
  const T = D.table, tbl = $("#tbl");
  let sortCol = null, asc = true;
  const better = T.header.map(hd => hd.includes("↑") ? "high" : hd.includes("↓") ? "low" : null);
  function render() {
    const thead = h("thead", {},
      h("tr", { class: "grp" }, ...T.groups.map(([l, n]) => h("th", { colspan: n }, l))),
      h("tr", { class: "cols" }, ...T.header.map((hd, i) => {
        const th = h("th", { scope: "col", tabindex: better[i] ? "0" : null, title: better[i] ? "Sort" : null }, hd);
        if (sortCol === i) th.setAttribute("aria-sort", asc ? "ascending" : "descending");
        if (better[i]) {
          const go = () => { if (sortCol === i) asc = !asc; else { sortCol = i; asc = better[i] === "low"; } render(); };
          th.addEventListener("click", go);
          th.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
        }
        return th;
      })));
    let rows = T.rows.slice();
    const body = h("tbody");
    if (sortCol !== null) {
      rows = rows.filter(r => r.cells[sortCol].value != null).sort((a, b) => (a.cells[sortCol].value - b.cells[sortCol].value) * (asc ? 1 : -1))
        .concat(rows.filter(r => r.cells[sortCol].value == null));
    }
    let group = null;
    for (const r of rows) {
      if (sortCol === null && r.group && r.group !== group) { group = r.group; body.append(h("tr", { class: "group" }, h("td", { colspan: T.header.length }, r.group))); }
      const ours = r.cells[0].text.startsWith("LoopHR");
      body.append(h("tr", { class: ours ? "ours" : "" }, ...r.cells.map(c => h("td", { class: c.style || "" }, c.text))));
    }
    const reset = sortCol !== null ? h("caption", { style: "caption-side:bottom;text-align:left;padding:8px 10px" },
      h("button", { class: "btn", type: "button", on: { click: () => { sortCol = null; render(); } } }, "Original order")) : null;
    tbl.replaceChildren(...[reset, thead, body].filter(Boolean));
  }
  render();
})();
})();

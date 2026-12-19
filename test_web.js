#!/usr/bin/env node
/*
 * Tests for the static reader in web/: pages, data source setting, license page, install files and service worker.
 * Runs the real pages in jsdom against hand-made JSON (no export needed, no network), the service worker in a small
 * fake browser, and checks the colour contrast of style.css.
 *
 * Usage, from the package root (once: npm install --no-save jsdom):   node testkit/test_web.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { JSDOM, VirtualConsole } = require("jsdom");

const WEB = path.resolve(__dirname, "..", "web");
const html = fs.readFileSync(path.join(WEB, "index.html"), "utf8");
const read = (f) => fs.readFileSync(path.join(WEB, f), "utf8");
const js = read("app.js");
const css = fs.readFileSync(path.join(WEB, "style.css"), "utf8");
const results = [];
const check = (name, cond) => { results.push(!!cond); console.log((cond ? "PASS " : "FAIL ") + name); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 1500) { for (let t = 0; t < ms; t += 10) { if (fn()) return true; await wait(10); } return false; }

// ---- hand-made data: GEN has 3 chapters, EXO 1 (chapter 2 has no text), MAT 3 (chapters 1-2 have no text) ----
const root = fs.mkdtempSync(path.join(os.tmpdir(), "va-"));
const put = (rel, obj) => { const p = path.join(root, "data/v1", rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(obj)); };
put("manifest.json", { schema: 1, build: "abc1234567", license: "CC BY-NC-SA 4.0", attribution: ["Sumber A.", "Sumber <b>B</b>."], scope: "whole Bible", counts: { verses: 9 } });
put("books.json", [
  { code: "GEN", name: "Kejadian", abbr: "Kej", testament: "OT", chapters: 3, verses: [4, 2, 1] },
  { code: "EXO", name: "Keluaran", abbr: "Kel", testament: "OT", chapters: 2, verses: [1, 0] },
  { code: "MAT", name: "Matius", abbr: "Mat", testament: "NT", chapters: 3, verses: [0, 0, 1] }]);
put("text/GEN/1.json", { book: "GEN", chapter: 1, verses: {
  1: "¶ Pada mula{H7225} Allah{H430} menciptakan{H1254}{H853} langit",
  2: "Bumi belum berbentuk",
  3: "¶ Berbahagialah orang itu{H3068} | yang tidak berjalan | dalam nasihat",
  4: "<img src=x onerror=\"window.__pwned=1\"> ucapan TUHAN" }, gloss: [4] });
put("text/GEN/2.json", { book: "GEN", chapter: 2, verses: { 1: "¶ satu", 2: "dua" }, gloss: [1, 2] });
put("text/GEN/3.json", { book: "GEN", chapter: 3, verses: { 0: "Untuk pemimpin | pujian{H4210}", 1: "¶ Mengapa bangsa-bangsa ribut" } });
put("text/EXO/1.json", { book: "EXO", chapter: 1, verses: { 1: "¶ Inilah nama" } });
put("lex/H4.json", { H430: [
  { d: "H430G", w: "אֱלֹהִים", t: "e.lo.him", e: "God", i: "Allah", m: "<b>gods</b> and <i>plural</i><img src=x onerror=\"window.__pwned=2\"><script>window.__pwned=3</script>" },
  { d: "H430H", w: "אֱלֹהִים", t: "e.lo.him", e: "(LORD)-Elohe" }] });
put("lex/H72.json", { H7225: [{ d: "H7225G", w: "רֵאשִׁית", t: "re.shit", e: "first", i: "permulaan" }, { d: "H7225H", w: "רֵאשִׁית", t: "re.shit", e: "beginning" }] });
put("lex/H90.json", { H9003: [{ d: "H9003", w: "בְּ", t: "be.", e: "in" }] });
put("lex/H12.json", { H1254: [{ d: "H1254A", w: "בָּרָא", t: "ba.ra", e: "to create", i: "menciptakan" }] });
put("lex/H8.json", { H853: [{ d: "H853", w: "אֵת", t: "'et", e: "(object marker)" }] });
put("lex/G7.json", { G746: [{ d: "G746", w: "ἀρχή", t: "arche", e: "beginning", i: "permulaan" }] });
put("morph.json", { HR: "Preposition", HNcfsa: "Noun, Feminine, Singular, Absolute", HVqp3ms: "Verb, Qal, Perfect", "N-DSF": "Noun, Dative, Singular, Feminine" });
put("words/GEN/1.json", { book: "GEN", chapter: 1, fields: ["surface", "translit", "strongs", "morph", "gloss"], verses: { 1: [
  ["בְּ/רֵאשִׁית", "be./re.Shit", ["H9003", "H7225G"], ["HR", "HNcfsa"], "permulaan"], ["בָּרָא", "ba.Ra'", ["H1254A"], ["HVqp3ms"], "menciptakan"]] } });
put("words/MAT/3.json", { book: "MAT", chapter: 3, fields: ["surface", "translit", "strongs", "morph", "gloss"], verses: { 1: [
  ["arch", "arch", ["G746"], ["N-DSF"], "permulaan"], ["en", "en", ["G1722"], ["PREP"], "di"]] } });
put("text/MAT/3.json", { book: "MAT", chapter: 3, verses: { 1: "¶ Pada mulanya{G3056}" } });

const PAGES = { "index.html": ["base.js", "panel.js", "app.js"], "license.html": ["base.js", "license.js"] };
function open({ delay = {}, hash = "", search = "", scroll = [], page = "index.html", meta = "" } = {}) {
  const urls = [], warns = [], opts = [];
  const vc = new VirtualConsole();
  vc.on("warn", (m) => warns.push(String(m)));
  const src = read(page).replace(/<script[^>]*><\/script>/g, "").replace("</head>", meta + "</head>");
  const dom = new JSDOM(src, { url: "http://localhost/" + (page === "index.html" ? "" : page) + search + hash, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  w.fetch = async (url, o) => {
    urls.push(String(url));
    opts.push(o);
    const u = new URL(String(url), "http://localhost/");
    const rel = u.origin === "http://localhost" ? u.pathname.slice(1) : "data/v1/" + u.pathname.replace(/^\/[^/]+\//, "");   // a CDN folder maps to our data
    await wait(delay[rel] || 0);
    const file = path.join(root, rel);
    return fs.existsSync(file) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, "utf8")) } : { ok: false, status: 404 };
  };
  w.HTMLElement.prototype.scrollIntoView = function () { scroll.push(this.id); };
  w.scrollTo = () => {};
  const dlg = w.HTMLDialogElement.prototype;                  // jsdom has no showModal or close
  dlg.showModal = function () { this.setAttribute("open", ""); };
  dlg.close = function () { this.removeAttribute("open"); this.dispatchEvent(new w.Event("close")); };
  for (const s of PAGES[page]) w.eval(read(s));
  return { w, d: w.document, urls, warns, opts, q: (s) => w.document.querySelector(s), qa: (s) => [...w.document.querySelectorAll(s)] };
}
const nav = async (p, hash) => { p.w.location.hash = hash; p.w.dispatchEvent(new p.w.HashChangeEvent("hashchange")); await wait(30); };


/* The service worker in a small fake browser: in-memory caches, a fetch you can switch offline, and events you can fire. */
function loadSW() {
  const stores = new Map(), listeners = {}, net = { online: true, build: "b1", hits: [] };
  const key = (r) => (typeof r === "string" ? r : r.url);
  const bare = (k) => k.split("?")[0];
  const makeCache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      async match(r, o = {}) {
        const k = key(r);
        if (m.has(k)) return m.get(k).clone();
        if (o.ignoreSearch) for (const [kk, v] of m) if (bare(kk) === bare(k)) return v.clone();
      },
      async put(r, res) { m.set(key(r), res); },
      async keys() { return [...m.keys()].map((url) => ({ url })); },
      async delete(r) { return m.delete(key(r)); },
      async addAll(list) { for (const u of list) m.set(u, new Response("x")); },
    };
  };
  const ctx = {
    caches: { open: async (n) => makeCache(n) }, Response, URL,
    fetch: async (r) => {
      const u = key(r);
      net.hits.push(u);
      if (!net.online) throw new TypeError("offline");
      return new Response(u.endsWith("/manifest.json") ? JSON.stringify({ build: net.build }) : "body of " + u);
    },
    self: { location: { origin: "https://x.test" }, clients: { claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (type, fn) => { listeners[type] = fn; } },
  };
  vm.runInContext(read("sw.js"), vm.createContext(ctx));
  const call = async (type, extra) => {
    let p;
    listeners[type]({ waitUntil: (x) => { p = x; }, respondWith: (x) => { p = x; }, ...extra });
    return { handled: p !== undefined, res: p && (await p) };
  };
  return { net, stores, call, req: (url, o = {}) => ({ url, method: "GET", mode: "cors", ...o }) };
}

(async () => {
  // ---- first load ----
  const p = open();
  await until(() => p.q("#text p"));
  check("loads GEN 1 by default: title, document title, address", p.q("#title").textContent === "Kejadian 1" && p.d.title === "Kejadian 1 · Vox Veritatis" && p.w.location.hash === "#GEN.1");
  check("book list has Old and New Testament groups; the chapter list follows the book",
    p.qa("#book optgroup").map((g) => g.label).join() === "Perjanjian Lama,Perjanjian Baru" && p.q("#book").value === "GEN"
    && p.qa("#chapter option").length === 3 && p.q("#chapter").value === "1");
  check("data URLs carry ?v=build, the manifest does not",
    p.urls[0] === "http://localhost/data/v1/manifest.json" && p.opts[0].cache === "no-cache" && p.urls.slice(1).every((u) => u.endsWith("?v=abc1234567")));
  const ps = p.qa("#text p");
  check("paragraphs: a ¶ starts one, verses 1-2 share the first, tags and the ¶ are not shown",
    ps.length === 3 && ps[0].textContent.replace(/\s+/g, " ").trim() === "1 Pada mula Allah menciptakan langit 2 Bumi belum berbentuk"
    && !p.q("#text").textContent.includes("{") && !p.q("#text").textContent.includes("¶"));
  check("verse numbers are <sup> with an id and a button that says 'ayat N, kata demi kata'",
    p.q("#v1").tagName === "SUP" && p.q("#v1 button").getAttribute("aria-label") === "ayat 1, kata demi kata" && p.q("#v1 button").dataset.v === "1" && p.q("#v1 button").type === "button");
  check("poetry: lines split at ' | ' with <br>, class poetry", ps[1].classList.contains("poetry") && ps[1].querySelectorAll("br").length === 2 && ps[1].textContent.includes("yang tidak berjalan"));
  check("a verse without translation stands alone (class gl) and a note names it",
    ps[2].classList.contains("gl") && !p.q("#note").hidden && p.q("#note").textContent === "Ayat 4 belum diterjemahkan; ditampilkan sebagai glos kata demi kata.");
  check("HTML in the data is shown as text, never run", !p.q("#text img") && p.w.__pwned === undefined && ps[2].textContent.includes("<img src=x"));
  check("first chapter: no previous link; next skips nothing", p.q("#prev").hidden && p.q("#next").getAttribute("href") === "#GEN.2" && p.q("#next").textContent === "Kejadian 2 ›");
  check("the footer is only a link to the license page; no license text on the reading page",
    p.qa("footer a").length === 1 && p.q("footer a").getAttribute("href") === "license.html" && !p.d.body.textContent.includes("CC BY"));

  // ---- navigation ----
  await nav(p, "#GEN.3");
  check("hashchange loads the chapter, moves focus to the heading, a title verse (0) is an italic paragraph without a number",
    p.q("#title").textContent === "Kejadian 3" && p.d.activeElement === p.q("#title") && p.q("#text p.st").id === "v0"
    && !p.q("#text p.st sup") && p.q("#chapter").value === "3" && p.q("#note").hidden);
  check("neighbours cross books and skip chapters with no text: GEN 3 -> EXO 1 -> MAT 3 and back",
    p.q("#next").getAttribute("href") === "#EXO.1" && (await nav(p, "#EXO.1"), p.q("#next").getAttribute("href")) === "#MAT.3"
    && p.q("#prev").getAttribute("href") === "#GEN.3" && (await nav(p, "#MAT.3"), p.q("#prev").getAttribute("href")) === "#EXO.1" && p.q("#next").hidden);
  p.q("#book").value = "GEN"; p.q("#book").dispatchEvent(new p.w.Event("change"));
  check("choosing a book goes to its chapter 1; choosing a chapter goes there", p.w.location.hash === "#GEN.1"
    && (p.q("#chapter").value = "2", p.q("#chapter").dispatchEvent(new p.w.Event("change")), p.w.location.hash === "#GEN.2"));

  // ---- errors and races ----
  await nav(p, "#ZZZ.9");
  check("an unknown book gives a message in the alert region and an empty text", !p.q("#error").hidden && p.q("#error").getAttribute("role") === "alert" && p.q("#text").children.length === 0 && p.q("#title").textContent === "Pasal tidak ditemukan");
  await nav(p, "#EXO.2");
  check("a chapter with no text is not requested and says so", !p.q("#error").hidden && !p.urls.some((u) => u.includes("EXO/2")));
  await nav(p, "#GEN.1");
  check("the error clears when a good chapter loads", p.q("#error").hidden && p.q("#title").textContent === "Kejadian 1");

  const slow = open({ delay: { "data/v1/text/GEN/2.json": 120 } });
  await until(() => slow.q("#text p"));
  await nav(slow, "#GEN.2"); await nav(slow, "#GEN.3"); await wait(200);
  check("a slow answer for a page already left is ignored", slow.q("#title").textContent === "Kejadian 3");

  const missing = open({ hash: "#GEN.1" });
  fs.renameSync(path.join(root, "data/v1/text/GEN/2.json"), path.join(root, "data/v1/text/GEN/2.off"));
  await until(() => missing.q("#text p")); await nav(missing, "#GEN.2");
  fs.renameSync(path.join(root, "data/v1/text/GEN/2.off"), path.join(root, "data/v1/text/GEN/2.json"));
  check("a failed download shows an error, not a blank page", !missing.q("#error").hidden && missing.q("#error").textContent.startsWith("Gagal memuat"));

  const scroll = [];
  const v = open({ hash: "#GEN.1.3", scroll });
  await until(() => v.q("#text p"));
  check("#GEN.1.3 scrolls to verse 3", scroll.join() === "v3");

  fs.renameSync(path.join(root, "data/v1/manifest.json"), path.join(root, "data/v1/manifest.off"));
  const nodata = open();
  await until(() => !nodata.q("#error").hidden);
  fs.renameSync(path.join(root, "data/v1/manifest.off"), path.join(root, "data/v1/manifest.json"));
  check("without data the page explains what to run", /export_json\.py/.test(nodata.q("#error").textContent) && nodata.q("#title").textContent === "Data tidak ditemukan");

  // ---- tappable words and the word panel ----
  const t = open();
  await until(() => t.q("#text p"));
  check("a word followed by tags is a span with the numbers in data-s (several tags: one span); the hint shows only when there are tags",
    t.qa("#text .w").length === 4 && t.q('.w[data-s="H430"]').textContent === "Allah" && t.q('.w[data-s="H1254 H853"]').textContent === "menciptakan"
    && t.q('.w[data-s="H3068"]').textContent === "itu" && !t.q("#hint").hidden && t.q("#hint").textContent.includes("Ketuk"));
  t.q('.w[data-s="H430"]').click();
  await until(() => t.qa("#panel-body section").length);
  const dlg = t.q("#panel"), orig = t.q("#panel-body .orig");
  check("tapping a word opens the dialog with its entries: original word (lang he, rtl), Indonesian gloss first and English in brackets, transliteration",
    dlg.hasAttribute("open") && dlg.getAttribute("aria-labelledby") === "panel-title" && t.q("#panel-title").textContent === "H430" && t.qa("#panel-body section").length === 2
    && orig.lang === "he" && orig.dir === "rtl" && orig.textContent === "אֱלֹהִים" && t.q("#panel-body .gl").textContent === "Allah (God)" && t.q("#panel-body .tr").textContent === "e.lo.him");
  check("the definition keeps <b> and <i> only: an <img onerror> and a <script> in the data do nothing; the first definition is open",
    t.q(".def b").textContent === "gods" && t.q(".def i").textContent === "plural" && !t.q("#panel-body img") && !t.q("#panel-body script") && t.w.__pwned === undefined && t.q("details").open);
  t.q("#panel-close").click();
  t.q('.w[data-s="H430"]').click();
  await until(() => t.qa("#panel-body section").length);
  check("the close button closes the dialog; a second tap reuses the lexicon file (fetched once, with ?v=build)",
    t.urls.filter((u) => u.includes("lex/H4.json")).length === 1 && t.urls.find((u) => u.includes("lex/H4.json")).endsWith("?v=abc1234567"));
  dlg.click();
  check("a click on the backdrop closes it", !dlg.hasAttribute("open"));
  t.q('.w[data-s="H1254 H853"]').click();
  await until(() => t.qa("#panel-body section").length === 2);
  check("a word with two tags shows both entries in order", t.q("#panel-title").textContent === "H1254, H853" && t.qa("#panel-body .orig").map((e) => e.textContent).join() === "בָּרָא,אֵת");
  t.w.VoxPanel.word(["H9004"]);
  await until(() => /Tidak ada entri/.test(t.q("#panel-body").textContent));
  check("a number with no entry says so", t.q("#panel-body").textContent === "Tidak ada entri untuk H9004.");
  fs.renameSync(path.join(root, "data/v1/lex/G7.json"), path.join(root, "data/v1/lex/G7.off"));    // a file this page has not loaded yet
  t.w.VoxPanel.word(["G746"]);
  await until(() => /tidak dapat dimuat/.test(t.q("#panel-body").textContent));
  fs.renameSync(path.join(root, "data/v1/lex/G7.off"), path.join(root, "data/v1/lex/G7.json"));
  check("a failed download shows a message in the panel", /tidak dapat dimuat/.test(t.q("#panel-body").textContent) && dlg.hasAttribute("open"));
  t.q("#panel-close").click();

  t.q("#v1 button").click();
  await until(() => t.qa("#panel-body li.iw").length);
  const rows = t.qa("#panel-body li.iw");
  check("a verse number shows the verse word by word: original (he, rtl, '/' as a dot), transliteration, gloss, Strong's buttons, morphology in words",
    t.q("#panel-title").textContent === "Kejadian 1:1" && t.q("#panel-back").hidden && rows.length === 2
    && rows[0].querySelector(".orig").textContent === "בְּ·רֵאשִׁית" && rows[0].querySelector(".orig").dir === "rtl" && rows[0].querySelector("i").textContent === "be./re.Shit"
    && rows[0].querySelector(".gl").textContent === "permulaan" && [...rows[0].querySelectorAll(".sbtn")].map((b) => b.textContent).join() === "H9003,H7225G"
    && rows[0].querySelector(".mo").textContent === "Preposition + Noun, Feminine, Singular, Absolute");
  rows[0].querySelectorAll(".sbtn")[1].click();
  await until(() => t.q("#panel-title").textContent === "H7225G" && t.qa("#panel-body section").length);
  const senses = t.qa("#panel-body section h3 .num").map((n) => n.textContent.trim());
  check("a Strong's button opens that sense first (then the others), shows 'Kembali', and moves focus to the panel title",
    senses.join() === "H7225G,H7225H" && !t.q("#panel-back").hidden && t.q("#panel-body .gl").textContent === "permulaan (first)" && t.d.activeElement === t.q("#panel-title"));
  t.q("#panel-back").click();
  await until(() => t.qa("#panel-body li.iw").length);
  check("'Kembali' returns to the verse", t.q("#panel-title").textContent === "Kejadian 1:1" && t.q("#panel-back").hidden && t.qa("#panel-body li.iw").length === 2);
  t.q("#panel-close").click();
  t.q("#v2 button").click();
  await until(() => /Belum ada data kata/.test(t.q("#panel-body").textContent));
  check("a verse with no word data says so", t.q("#panel-body").textContent === "Belum ada data kata untuk ayat ini." && t.q("#panel-title").textContent === "Kejadian 1:2");
  t.q("#panel-close").click();
  await nav(t, "#GEN.2");
  check("the hint is hidden on a chapter without tags", t.q("#hint").hidden);

  const g = open({ hash: "#MAT.3" });
  await until(() => g.q("#text p"));
  g.q("#v1 button").click();
  await until(() => g.qa("#panel-body li.iw").length);
  const gr = g.qa("#panel-body li.iw");
  check("Greek words: transliteration shown once, language grc, morphology decoded, a code with no description is shown as it is",
    gr[0].querySelector(".orig").textContent === "arch" && gr[0].querySelector(".orig").lang === "grc" && !gr[0].querySelector("i")
    && gr[0].querySelector(".mo").textContent === "Noun, Dative, Singular, Feminine" && gr[1].querySelector(".mo").textContent === "PREP");

  // ---- license page ----
  const lic = open({ page: "license.html" });
  await until(() => !lic.q("#info").hidden);
  check("license page: license, sources and where the data came from, all read from manifest.json",
    lic.q("#license").textContent === "CC BY-NC-SA 4.0" && lic.qa("#sources li").length === 2
    && lic.q("#data").textContent === "Dimuat dari http://localhost/data/v1/. Versi data abc1234567, 9 ayat (whole Bible).");
  check("license page: sources are shown as text, one h1, and two ways back to the reading page",
    !lic.q("#sources b") && lic.q("#sources li:nth-child(2)").textContent === "Sumber <b>B</b>." && lic.qa("h1").length === 1 && lic.qa('a[href="index.html"]').length === 2);
  fs.renameSync(path.join(root, "data/v1/manifest.json"), path.join(root, "data/v1/manifest.off"));
  const licOff = open({ page: "license.html" });
  await until(() => !licOff.q("#error").hidden);
  fs.renameSync(path.join(root, "data/v1/manifest.off"), path.join(root, "data/v1/manifest.json"));
  check("license page without data shows an error and no half-filled content", /tidak dapat dimuat/.test(licOff.q("#error").textContent) && licOff.q("#info").hidden);

  // ---- data source: local by default, or a URL such as jsDelivr ----
  const cdn = '<meta name="vox-data" content="https://cdn.example.com/va/">';
  const c1 = open({ meta: cdn });
  await until(() => c1.q("#text p"));
  check("<meta name=vox-data> sends every request to that URL and the page works as before",
    c1.w.VoxData.base.href === "https://cdn.example.com/va/" && c1.urls.every((u) => u.startsWith("https://cdn.example.com/va/")) && c1.q("#title").textContent === "Kejadian 1");
  check("on a CDN the manifest has no ?v and every other file has ?v=build",
    c1.urls[0] === "https://cdn.example.com/va/manifest.json" && c1.urls.slice(1).every((u) => u.endsWith("?v=abc1234567")));
  const c2 = open({ meta: cdn, search: "?data=https://cdn.example.org/other" });
  check("?data=URL beats the meta tag, and a missing trailing slash is added", c2.w.VoxData.base.href === "https://cdn.example.org/other/");
  const c3 = open({ search: "?data=javascript:alert(1)" });
  const c4 = open({ search: "?data=http://evil.example/x/" });
  const c5 = open({ meta: '<meta name="vox-data" content="https://cdn.example.com/va/?x=1#y">' });
  check("javascript: and plain http to another site are ignored with a warning; a query or hash on the URL is cut",
    c3.w.VoxData.base.href === "http://localhost/data/v1/" && c4.w.VoxData.base.href === "http://localhost/data/v1/"
    && c3.warns.length === 1 && c4.warns.length === 1 && c5.w.VoxData.base.href === "https://cdn.example.com/va/");
  check("the CSP names the CDN host that is allowed (connect-src), and only that one", /connect-src 'self' https:\/\/cdn\.jsdelivr\.net;/.test(read("index.html")) && /connect-src 'self' https:\/\/cdn\.jsdelivr\.net;/.test(read("license.html")));

  // ---- the files themselves ----
  check("index.html: lang id, viewport, a CSP without inline script or style, every select has a label, one h1",
    /<html lang="id">/.test(html) && /name="viewport"/.test(html) && /Content-Security-Policy[^>]*script-src 'self'; style-src 'self'/.test(html)
    && !/<style|\son\w+=|style=/.test(html) && /for="book"/.test(html) && /for="chapter"/.test(html) && (html.match(/<h1/g) || []).length === 1);
  check("no script builds HTML from data or evaluates strings", ["app.js", "base.js", "panel.js", "license.js", "sw.js"].every((f) => !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(read(f))));

  // ---- colour contrast (WCAG): text 7:1 (AAA), controls and footer 4.5:1, borders and focus 3:1 ----
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255); };
  const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const vars = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  const themes = { light: vars(css.match(/:root\s*{([^}]*)}/)[1]), dark: vars(css.match(/prefers-color-scheme:\s*dark\)\s*{\s*:root\s*{([^}]*)}/)[1]) };
  const pairs = [["fg", "bg", 7], ["fg", "panel", 7], ["muted", "bg", 7], ["muted", "panel", 4.5], ["link", "bg", 7], ["link", "panel", 4.5],
                 ["border", "bg", 3], ["border", "panel", 3], ["focus", "bg", 3], ["focus", "panel", 3]];
  for (const [name, t] of Object.entries(themes)) {
    const rows = pairs.map(([a, b, min]) => ({ a, b, min, r: ratio(t[a], t[b]) }));
    console.log("    " + name + ": " + rows.map((x) => `${x.a}/${x.b} ${x.r.toFixed(1)}`).join(", "));
    check(`contrast (${name}): every pair meets its minimum`, rows.every((x) => x.r >= x.min));
  }
  check("css: text in rem, line-height at least 1.5, paragraph gap at least 1.5 lines, measure at most 80 characters, no justified text",
    /font:\s*1\.125rem\/var\(--lh\)/.test(css) && +css.match(/--lh:\s*([\d.]+)/)[1] >= 1.5 && /margin:\s*0 0 calc\(var\(--lh\) \* 1\.5em\)/.test(css)
    && /max-width:\s*34rem/.test(css) && !/text-align:\s*justify/.test(css));
  check("css: controls are at least 44 px tall and focus is visible", /min-height:\s*2\.75rem/.test(css) && /:focus-visible[^}]*outline:\s*3px solid/.test(css));

  // ---- name, install files, service worker ----
  const webFiles = fs.readdirSync(WEB).filter((f) => /\.(html|js|css|webmanifest)$/.test(f));
  check("the app is called Vox Veritatis in every file of web/", webFiles.every((f) => !/Antiqua/i.test(read(f))) && /<title>Vox Veritatis<\/title>/.test(html) && /Vox Veritatis/.test(read("license.html")));
  const man = JSON.parse(read("manifest.webmanifest"));
  const png = (f) => { const b = fs.readFileSync(path.join(WEB, f)); return b.subarray(1, 4).toString() === "PNG" ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };
  check("install manifest: name, start_url, standalone, colours that match the page, PNG icons of the declared size (192, 512, maskable)",
    man.name === "Vox Veritatis" && man.start_url === "./" && man.display === "standalone" && man.lang === "id"
    && man.theme_color === themes.light.panel && man.background_color === themes.light.bg
    && man.icons.every((i) => { const d = png(i.src); return d && `${d[0]}x${d[1]}` === i.sizes; })
    && man.icons.some((i) => i.sizes === "192x192") && man.icons.some((i) => i.sizes === "512x512" && i.purpose === "any") && man.icons.some((i) => i.purpose === "maskable"));
  check("both pages link the manifest and icons, set a theme colour for light and dark, and the CSP allows manifest and worker",
    ["index.html", "license.html"].every((f) => {
      const h = read(f);
      return /rel="manifest" href="manifest\.webmanifest"/.test(h) && /rel="icon" href="icons\/icon\.svg"/.test(h) && /apple-touch-icon/.test(h)
        && /theme-color" content="#f0f0f0" media="\(prefers-color-scheme: light\)"/.test(h) && /theme-color" content="#1f1f1f" media="\(prefers-color-scheme: dark\)"/.test(h)
        && /manifest-src 'self'/.test(h) && /worker-src 'self'/.test(h);
    }) && themes.dark.panel === "#1f1f1f" && fs.existsSync(path.join(WEB, "icons/icon.svg")));

  const sw = loadSW();
  const S = "https://x.test/", CDN = "https://cdn.example.com/va/";
  await sw.call("install");
  const pre = [...sw.stores.get("vv-shell").keys()];
  check("service worker install: every precached file exists in web/", pre.length >= 8 && pre.every((f) => f === "./" || fs.existsSync(path.join(WEB, f))));
  const d1 = CDN + "text/GEN/1.json?v=b1";
  const first = await sw.call("fetch", { request: sw.req(d1) });
  sw.net.online = false;
  const again = await sw.call("fetch", { request: sw.req(d1) });
  check("data file (?v=, also on a CDN): fetched once, then served from the cache, offline too, without touching the network",
    (await first.res.text()) === "body of " + d1 && (await again.res.text()) === "body of " + d1 && sw.net.hits.length === 1);
  sw.net.online = true;
  const mf = CDN + "manifest.json";
  await sw.call("fetch", { request: sw.req(mf) });
  sw.net.online = false;
  const offline = await sw.call("fetch", { request: sw.req(mf) });
  check("manifest.json: network first, the cached copy when offline", (await offline.res.json()).build === "b1");
  sw.net.online = true;
  sw.net.build = "b2";
  const fresh = await sw.call("fetch", { request: sw.req(mf) });
  const kept = [...sw.stores.get("vv-data").keys()];
  check("a new build id empties the data cache and keeps only the new manifest", (await fresh.res.json()).build === "b2" && kept.length === 1 && kept[0] === mf);
  const app = S + "app.js";
  sw.net.online = true;
  await sw.call("fetch", { request: sw.req(app) });
  sw.net.online = false;
  const cached = await sw.call("fetch", { request: sw.req(app) });
  const navig = await sw.call("fetch", { request: sw.req(S + "?x=1", { mode: "navigate" }) });
  const unknown = await sw.call("fetch", { request: sw.req(S + "other.js") });
  check("page files: network first, the cached copy offline; an uncached page falls back to index.html; an unknown file fails",
    (await cached.res.text()) === "body of " + app && (await navig.res.text()) === "x" && unknown.res.type === "error");
  const post = await sw.call("fetch", { request: sw.req(app, { method: "POST" }) });
  const foreign = await sw.call("fetch", { request: sw.req("https://other.test/lib.js") });
  check("non-GET requests and other sites' files without ?v= are left to the browser", !post.handled && !foreign.handled);

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();

/* Vox Veritatis reader: loads the static JSON (see base.js for where it comes from) and shows one chapter at a time.
   Routes: #GEN.1 (a chapter) and #GEN.1.5 (a chapter, scrolled to verse 5). Plain JS, no framework.
   All text goes into the page with textContent or text nodes, never as HTML. M3 adds the word panel, M4 search. */
(() => {
  "use strict";
  const data = window.VoxData;
  const { el } = data;
  const TAG = /\{[HG]\d+\}/g;                      // a Strong's tag after a translated word, e.g. mula{H7225}
  const WORD = /([\p{L}\p{M}\p{N}'’-]+)((?:\{[HG]\d+\})+)/gu;   // a word with its tag(s): it becomes tappable
  const $ = (id) => document.getElementById(id);
  const state = { books: [], by: {}, shown: null, ch: 0, token: 0, first: true };

  /* Verses of one chapter -> paragraphs. A leading ¶ starts a paragraph, " | " splits poetry lines, verse 0 is a
     Psalm title, and a verse listed in "gloss" (no translation yet) stands alone. */
  function paragraphs(verses, gloss) {
    const out = [];
    let cur = null;
    for (const [n, raw] of Object.entries(verses)) {
      const text = raw.trim();
      const lines = text.replace(/^¶\s*/, "").replace(/[ \t]+/g, " ").split("|").map((s) => s.trim()).filter((s) => s.replace(TAG, "").trim());
      if (!lines.length) continue;
      const alone = n === "0" || gloss.includes(+n);
      if (alone || text.startsWith("¶") || !cur) {
        cur = { cls: n === "0" ? "st" : alone ? "gl" : "", items: [] };
        out.push(cur);
      }
      cur.items.push({ n, lines });
      if (alone) cur = null;
    }
    return out;
  }

  /* One line of text: each word followed by tags becomes <span class="w" data-s="H430 H853">; stray tags are dropped. */
  function appendLine(parent, line) {
    let pos = 0;
    const text = (s) => { if (s) parent.append(s.replace(TAG, "")); };
    for (const m of line.matchAll(WORD)) {
      text(line.slice(pos, m.index));
      const w = el("span", "w", m[1]);
      w.dataset.s = m[2].match(/[HG]\d+/g).join(" ");
      parent.append(w);
      pos = m.index + m[0].length;
    }
    text(line.slice(pos));
  }

  function toNode(par) {
    const p = el("p", par.cls);
    const poetry = par.items.some((i) => i.lines.length > 1);
    if (poetry) p.classList.add("poetry");
    par.items.forEach((item, k) => {
      if (k) p.append(poetry ? el("br") : " ");
      if (item.n === "0") p.id = "v0";
      else {
        const sup = el("sup", "vn");
        const button = el("button", "vb", item.n);          // opens the verse word by word
        sup.id = "v" + item.n;
        button.type = "button";
        button.dataset.v = item.n;
        button.setAttribute("aria-label", `ayat ${item.n}, kata demi kata`);
        sup.append(button);
        p.append(sup, " ");
      }
      item.lines.forEach((line, j) => {
        if (j) p.append(el("br"));
        appendLine(p, line);
      });
    });
    return p;
  }

  function noteFor(gloss, total) {
    if (!gloss.length) return "";
    const what = gloss.length === total ? "Pasal ini" : "Ayat " + gloss.slice(0, 8).join(", ") + (gloss.length > 8 ? ` dan ${gloss.length - 8} ayat lain` : "");
    return `${what} belum diterjemahkan; ditampilkan sebagai glos kata demi kata.`;
  }

  /* The nearest chapter with text before (dir -1) or after (dir 1), across books; null at the ends. */
  function neighbor(book, ch, dir) {
    let i = state.books.indexOf(book);
    let c = ch + dir;
    for (;;) {
      if (c < 1 || c > state.books[i].chapters) {
        i += dir;
        if (i < 0 || i >= state.books.length) return null;
        c = dir > 0 ? 1 : state.books[i].chapters;
      }
      if (state.books[i].verses[c - 1]) return [state.books[i], c];
      c += dir;
    }
  }

  function setLink(a, target, arrow) {
    a.hidden = !target;
    if (!target) return;
    a.href = `#${target[0].code}.${target[1]}`;
    a.textContent = arrow === "<" ? `‹ ${target[0].name} ${target[1]}` : `${target[0].name} ${target[1]} ›`;
  }

  function fillChapters(book) {
    $("chapter").replaceChildren(...Array.from({ length: book.chapters }, (_, i) => {
      const o = el("option", "", String(i + 1));
      o.value = i + 1;
      return o;
    }));
  }

  function fail(message) {
    $("error").textContent = message;
    $("error").hidden = false;
    $("note").hidden = true;
    $("hint").hidden = true;
    $("text").replaceChildren();
  }

  function render(book, ch, doc, verse) {
    const title = `${book.name} ${ch}`;
    document.title = `${title} · Vox Veritatis`;
    $("title").textContent = title;
    if (state.shown !== book) fillChapters(book);
    state.shown = book;
    state.ch = ch;
    $("book").value = book.code;
    $("chapter").value = ch;
    $("error").hidden = true;
    const gloss = doc.gloss || [];
    $("note").textContent = noteFor(gloss, Object.keys(doc.verses).length);
    $("note").hidden = !gloss.length;
    $("hint").hidden = !Object.values(doc.verses).some((v) => /\{[HG]\d+\}/.test(v));
    $("text").replaceChildren(...paragraphs(doc.verses, gloss).map(toNode));
    setLink($("prev"), neighbor(book, ch, -1), "<");
    setLink($("next"), neighbor(book, ch, 1), ">");
    const target = verse && $("v" + verse);
    if (target) target.scrollIntoView({ block: "center" });
    else if (!state.first) {
      window.scrollTo(0, 0);
      $("title").focus({ preventScroll: true });             // tells screen readers the chapter changed
    }
    state.first = false;
  }

  async function route() {
    if (!location.hash || location.hash === "#") history.replaceState(null, "", "#" + state.books[0].code + ".1");
    const m = /^#([1-3]?[A-Za-z]{2,3})\.(\d+)(?:\.(\d+))?$/.exec(location.hash);
    const book = m && state.by[m[1].toUpperCase()];
    const ch = m && +m[2];
    const token = ++state.token;
    if (!book || ch < 1 || ch > book.chapters || !book.verses[ch - 1]) {
      $("title").textContent = "Pasal tidak ditemukan";
      return fail("Pasal ini tidak ada. Pilih kitab dan pasal di atas.");
    }
    try {
      const doc = await data.json(`text/${book.code}/${ch}.json`);
      if (token === state.token) render(book, ch, doc, m[3]);   // ignore a slow answer for a page we already left
    } catch (e) {
      console.error(e);
      if (token === state.token) fail("Gagal memuat pasal ini. Periksa koneksi, lalu muat ulang halaman.");
    }
  }

  function fillBooks() {
    const names = { OT: "Perjanjian Lama", NT: "Perjanjian Baru" };
    for (const t of ["OT", "NT"]) {
      const rows = state.books.filter((b) => b.testament === t);
      if (!rows.length) continue;
      const group = el("optgroup");
      group.label = names[t];
      for (const b of rows) {
        const o = el("option", "", b.name);
        o.value = b.code;
        group.append(o);
      }
      $("book").append(group);
    }
  }

  async function init() {
    try {
      data.build = (await data.json("manifest.json", true)).build;
      state.books = await data.json("books.json");
      state.by = Object.fromEntries(state.books.map((b) => [b.code, b]));
      fillBooks();
    } catch (e) {
      console.error(e);
      $("title").textContent = "Data tidak ditemukan";
      return fail("Data belum ada. Jalankan scripts/export_json.py, lalu buka halaman ini lewat server (bukan file://).");
    }
    $("book").addEventListener("change", () => { location.hash = `${$("book").value}.1`; });
    $("chapter").addEventListener("change", () => { location.hash = `${$("book").value}.${$("chapter").value}`; });
    $("text").addEventListener("click", (e) => {            // one listener for every word and verse number
      const word = e.target.closest(".w");
      const verse = e.target.closest(".vb");
      if (word) window.VoxPanel.word(word.dataset.s.split(" "));
      else if (verse) window.VoxPanel.verse(state.shown, state.ch, verse.dataset.v);
    });
    $("skip").addEventListener("click", (e) => { e.preventDefault(); $("title").focus(); });
    window.addEventListener("hashchange", route);
    route();
  }

  init();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);   // offline reading and install
})();

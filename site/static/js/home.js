/* JBrowser home page: the glass J that turns towards the pointer, the working model of the browser, and the pictures.
   No libraries. Without this script the page still shows everything, with the model's cards in a row. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var all = function (selector, from) { return Array.prototype.slice.call((from || document).querySelectorAll(selector)); };
  var root = document.body.getAttribute("data-root") || "";
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // =========================================================== the J
  // 16 pictures of it, 4 degrees apart, on one sheet. The nearest one is drawn; CSS turns it the last degree or two.
  (function () {
    var box = $("j"), FIRST = -44, STEP = 4, N = 16, SIZE = 600, REST = -16;
    if (!box || still) return;
    var sheet = new Image(), canvas = el("canvas"), g = canvas.getContext("2d");
    canvas.width = canvas.height = SIZE;
    var yaw = 14, pitch = 0, toYaw = REST, toPitch = 0, frame = 0, drawn = -1;

    function draw() {
      frame = 0;
      yaw += (toYaw - yaw) * 0.09;
      pitch += (toPitch - pitch) * 0.09;
      var i = clamp(Math.round((yaw - FIRST) / STEP), 0, N - 1);
      if (i !== drawn) {
        drawn = i;
        g.clearRect(0, 0, SIZE, SIZE);
        g.drawImage(sheet, (i % 4) * SIZE, Math.floor(i / 4) * SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
      }
      canvas.style.transform = "rotateX(" + pitch.toFixed(2) + "deg) rotateY(" + (yaw - FIRST - i * STEP).toFixed(2) + "deg)";
      if (Math.abs(toYaw - yaw) > 0.05 || Math.abs(toPitch - pitch) > 0.05) ask();
    }
    function ask() { if (!frame) frame = requestAnimationFrame(draw); }

    function start() {
      box.appendChild(canvas);
      yaw = REST;
      draw();
      box.classList.add("turning");
      addEventListener("pointermove", function (e) {
        if (e.pointerType === "touch") return;
        var r = box.getBoundingClientRect();
        toYaw = clamp(REST - (e.clientX - r.left - r.width / 2) / innerWidth * 46, FIRST, FIRST + STEP * (N - 1));
        toPitch = clamp(-(e.clientY - r.top - r.height / 2) / innerHeight * 12, -8, 8);
        ask();
      }, { passive: true });
      addEventListener("scroll", function () {          // on a phone it turns as you scroll
        if (matchMedia("(hover: none)").matches && scrollY < innerHeight * 1.5) { toYaw = clamp(REST + scrollY / 16, FIRST, 16); ask(); }
      }, { passive: true });
    }
    // The sheet loads once everything else has: until then it's a still picture.
    function load() { sheet.onload = function () { sheet.decode ? sheet.decode().then(start, start) : start(); }; sheet.src = root + "static/img/turn.webp"; }
    if (document.readyState === "complete") load(); else addEventListener("load", load);
  })();

  // =========================================================== the model
  var win = $("win"), canvas = $("win-canvas"), track = $("win-track"), strip = $("win-strip");
  var GAP = 8, MIN = 20, SNAPS = [20, 25, 33.33, 40, 50, 60, 66.67, 75, 80, 100];
  var ORDER = ["home", "work", "incognito"];
  var spaces = {};                 // name -> { cols: [{ w, cards: [card] }], on: card }
  var cards = [], space = "home";

  all(".card", track).forEach(function (node) {
    var card = { node: node, space: node.getAttribute("data-space"), title: node.getAttribute("data-title"),
                 url: node.getAttribute("data-url"), share: 1 };
    var head = el("div", "card-head");
    card.size = el("span");
    head.append(el("b", "", card.title), card.size);
    node.prepend(head);
    var edge = el("div", "edge"), sill = el("div", "sill");
    node.append(edge, sill);
    var s = spaces[card.space] || (spaces[card.space] = { cols: [], on: card });
    s.cols.push({ w: +node.getAttribute("data-w"), cards: [card] });
    cards.push(card);
    node.addEventListener("pointerdown", function () { select(card); });
    node.addEventListener("focusin", function () { select(card); });
    head.addEventListener("pointerdown", function (e) { lift(e, card, head); });
    head.addEventListener("dblclick", function () { var c = colOf(card); setWidth(card, c.w > 99 ? c.before || 50 : 100); });
    edge.addEventListener("pointerdown", function (e) { pull(e, card, edge); });
    sill.addEventListener("pointerdown", function (e) { share(e, card, sill); });
  });
  if (!cards.length) return;
  track.classList.add("live", "still");

  function now() { return spaces[space]; }
  function colOf(card) { return spaces[card.space].cols.filter(function (c) { return c.cards.indexOf(card) >= 0; })[0]; }

  function boxes() {
    var W = canvas.clientWidth, H = canvas.clientHeight - 6, x = 1, out = [];
    now().cols.forEach(function (col, i) {
      var w = Math.max(Math.min(150, W), Math.round((W - 2 + GAP) * col.w / 100 - GAP));
      var total = col.cards.reduce(function (a, c) { return a + c.share; }, 0), y = 0;
      col.cards.forEach(function (card, j) {
        var h = (H - GAP * (col.cards.length - 1)) * card.share / total;
        out.push({ card: card, col: i, row: j, x: x, y: y, w: w, h: h });
        y += h + GAP;
      });
      x += w + GAP;
    });
    out.total = x - GAP + 1;
    return out;
  }

  function layout(quiet) {
    track.classList.toggle("still", !!quiet || still);
    var b = boxes();
    cards.forEach(function (c) { c.node.hidden = c.space !== space; });
    b.forEach(function (r) {
      var s = r.card.node.style, col = now().cols[r.col];
      s.transform = "translate(" + r.x + "px," + r.y + "px)";
      s.width = r.w + "px";
      s.height = r.h + "px";
      r.card.node.classList.toggle("over", r.row < col.cards.length - 1);
      r.card.node.classList.toggle("on", r.card === now().on);
      r.card.size.textContent = Math.round(col.w) + "%";
    });
    track.style.width = b.total + "px";
    var on = now().on;
    $("win-url").textContent = on.url;
    $("win-width").textContent = Math.round(colOf(on).w) + "%";
    drawStrip(b);
    drawList();
  }

  function select(card, look) {
    if (card.space !== space) go(card.space);
    now().on = card;
    layout(track.classList.contains("still"));
    if (look) show(card);
  }
  function show(card) {
    var r = boxes().filter(function (b) { return b.card === card; })[0];
    var to = canvas.scrollLeft;
    if (r.x + r.w > to + canvas.clientWidth) to = r.x + r.w - canvas.clientWidth + 2;
    if (r.x < to) to = r.x - 1;
    canvas.scrollTo({ left: to, behavior: still ? "auto" : "smooth" });
  }

  function drawList() {
    var list = $("win-list");
    list.replaceChildren.apply(list, [].concat.apply([], now().cols.map(function (c) { return c.cards; })).map(function (card) {
      var li = el("li"), b = el("button", "", card.title);
      b.type = "button";
      if (card === now().on) b.setAttribute("aria-current", "true");
      b.addEventListener("click", function () { gallery(false); select(card, true); });
      li.append(b);
      return li;
    }));
  }

  // ----------------------------------------------------------- the overview under the canvas
  function drawStrip(b) {
    var total = Math.max(b.total, canvas.clientWidth), H = canvas.clientHeight;
    strip.classList.toggle("none", b.total <= canvas.clientWidth + 2);
    var blocks = strip.firstElementChild;
    while (blocks.children.length < b.length) blocks.append(el("b"));
    while (blocks.children.length > b.length) blocks.lastChild.remove();
    b.forEach(function (r, i) {
      var s = blocks.children[i];
      s.style.cssText = "left:" + 100 * r.x / total + "%;width:calc(" + 100 * r.w / total + "% - 2px);top:" + 100 * r.y / H + "%;height:calc(" + 100 * r.h / H + "%)";
      s.className = r.card === now().on ? "on" : "";
    });
    view();
  }
  function view() {
    var total = Math.max(track.offsetWidth, canvas.clientWidth), i = strip.lastElementChild.style;
    i.left = 100 * canvas.scrollLeft / total + "%";
    i.width = 100 * canvas.clientWidth / total + "%";
  }
  canvas.addEventListener("scroll", view, { passive: true });
  strip.addEventListener("pointerdown", function (e) {
    var to = function (ev, smooth) {
      var r = strip.getBoundingClientRect();
      canvas.scrollTo({ left: (ev.clientX - r.left) / r.width * track.offsetWidth - canvas.clientWidth / 2, behavior: smooth && !still ? "smooth" : "auto" });
    };
    to(e, true);
    follow(e, strip, function (ev) { to(ev); });
  });
  // Shift and the wheel, as in JBrowser.
  canvas.addEventListener("wheel", function (e) {
    if (e.shiftKey && !e.deltaX) { e.preventDefault(); canvas.scrollLeft += e.deltaY; }
  }, { passive: false });

  // ----------------------------------------------------------- pulling edges
  function follow(e, node, move, end) {
    if (e.button) return;
    e.preventDefault();
    node.setPointerCapture(e.pointerId);
    var done = function (ev) {
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", done);
      node.removeEventListener("pointercancel", done);
      if (end) end(ev);
    };
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", done);
    node.addEventListener("pointercancel", done);
  }
  function pull(e, card, node) {
    var col = colOf(card), x = e.clientX, from = card.node.offsetWidth, W = canvas.clientWidth;
    win.classList.add("resizing");
    win.classList.remove("hint");
    follow(e, node, function (ev) {
      var w = (from + ev.clientX - x + GAP) / (W - 2 + GAP) * 100;
      var snap = ev.shiftKey ? null : SNAPS.filter(function (s) { return Math.abs(s - w) < 1.5; })[0];
      col.w = clamp(snap || w, MIN, 100);
      layout(true);
    }, function () { win.classList.remove("resizing"); layout(); });
  }
  function share(e, card, node) {
    var col = colOf(card), next = col.cards[col.cards.indexOf(card) + 1], y = e.clientY;
    var a = card.node.offsetHeight, b = next.node.offsetHeight, sum = card.share + next.share;
    win.classList.add("resizing");
    follow(e, node, function (ev) {
      var h = clamp(a + ev.clientY - y, 90, a + b - 90);
      if (!ev.shiftKey && Math.abs(h - (a + b) / 2) < 8) h = (a + b) / 2;
      card.share = sum * h / (a + b);
      next.share = sum - card.share;
      layout(true);
    }, function () { win.classList.remove("resizing"); layout(); });
  }

  // ----------------------------------------------------------- dragging a card by its title
  function lift(e, card, head) {
    if (e.button) return;
    var x0 = e.clientX, y0 = e.clientY, ghost = null, mark = null, target = null, x = x0, y = y0, timer = 0;
    var place = function () {
      ghost.style.transform = "translate(" + (x + 14) + "px," + (y + 12) + "px)";
      target = dropAt(card, x, y);
      mark.hidden = !target;
      if (target) mark.style.cssText = "transform:translate(" + target.x + "px," + target.y + "px);width:" + target.w + "px;height:" + target.h + "px";
    };
    follow(e, head, function (ev) {
      x = ev.clientX; y = ev.clientY;
      if (!ghost) {
        if (Math.hypot(x - x0, y - y0) < 6) return;
        ghost = el("div", "ghost", card.title);
        mark = el("div", "mark");
        document.body.append(ghost);
        track.append(mark);
        card.node.classList.add("lifted");
        win.classList.add("dragging");
        win.classList.remove("hint");
        timer = setInterval(function () {                // near an end the canvas moves along
          var r = canvas.getBoundingClientRect(), d = x < r.left + 50 ? x - r.left - 50 : x > r.right - 50 ? x - r.right + 50 : 0;
          if (d && y > r.top && y < r.bottom) { canvas.scrollLeft += clamp(d, -50, 50) / 4; place(); }
        }, 16);
      }
      place();
    }, function (ev) {
      if (!ghost) return;
      clearInterval(timer);
      ghost.remove();
      mark.remove();
      card.node.classList.remove("lifted");
      win.classList.remove("dragging");
      if (target && ev.type === "pointerup") drop(card, target);
    });
  }
  function dropAt(card, px, py) {
    var r = canvas.getBoundingClientRect(), x = px - r.left + canvas.scrollLeft, y = py - r.top, H = canvas.clientHeight - 6;
    if (px < r.left - 30 || px > r.right + 30 || y < -40 || y > H + 40) return null;
    var b = boxes(), hit = b.filter(function (c) { return x < c.x + c.w + GAP / 2 && (y < c.y + c.h + GAP / 2 || c.row === now().cols[c.col].cards.length - 1); })[0] || b[b.length - 1];
    var own = colOf(card), alone = own.cards.length === 1, at = now().cols.indexOf(own), part = (x - hit.x) / hit.w;
    if (part < 0.25 || part > 0.75) {
      var i = hit.col + (part > 0.75 ? 1 : 0);
      if (alone && (i === at || i === at + 1)) return null;
      return { col: i, x: part > 0.75 ? hit.x + hit.w + GAP / 2 - 2 : Math.max(0, hit.x - GAP / 2 - 2), y: 0, w: 4, h: H };
    }
    if (hit.card === card || (hit.col !== at && now().cols[hit.col].cards.length >= 3)) return null;
    var below = y > hit.y + hit.h / 2;
    return { with: hit.card, below: below, x: hit.x, y: hit.y + (below ? hit.h / 2 : 0), w: hit.w, h: hit.h / 2 };
  }
  function drop(card, t) {
    var cols = now().cols, own = colOf(card), goal = t.with && colOf(t.with);
    own.cards.splice(own.cards.indexOf(card), 1);
    card.share = 1;
    if (goal) {
      goal.cards.splice(goal.cards.indexOf(t.with) + (t.below ? 1 : 0), 0, card);
    } else {
      cols.splice(t.col, 0, { w: own.w, cards: [card] });
    }
    spaces[space].cols = cols.filter(function (c) { return c.cards.length; });
    now().on = card;
    layout();
    show(card);
  }

  // ----------------------------------------------------------- commands
  function setWidth(card, w) { var c = colOf(card); c.before = c.w; c.w = clamp(w, MIN, 100); layout(); setTimeout(function () { show(card); }, 60); }
  function split(n) { now().cols.forEach(function (c) { c.w = 100 / n; }); layout(); canvas.scrollTo({ left: 0, behavior: still ? "auto" : "smooth" }); }
  function stack() {
    var card = now().on, cols = now().cols, col = colOf(card), i = cols.indexOf(col);
    if (col.cards.length > 1) {                          // out of the stack
      col.cards.splice(col.cards.indexOf(card), 1);
      card.share = 1;
      cols.splice(i + 1, 0, { w: col.w, cards: [card] });
    } else if (cols.length > 1) {
      var goal = cols[i ? i - 1 : 1];
      cols.splice(i, 1);
      goal.cards.push(card);
    }
    layout();
    show(card);
  }
  function theme() { var t = document.querySelector(".theme-toggle"); if (t) t.click(); }
  var actions = { halves: function () { split(2); }, thirds: function () { split(3); }, stack: stack, gallery: function () { gallery(true); } };
  all("[data-do]").forEach(function (b) { b.addEventListener("click", function () { actions[b.getAttribute("data-do")](); }); });

  // ----------------------------------------------------------- spaces
  function go(name) {
    if (name === space || !spaces[name]) return;
    var forward = ORDER.indexOf(name) > ORDER.indexOf(space);
    if (space === "incognito") $("diary").value = "";     // as promised
    space = name;
    all(".win-spaces button").forEach(function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-go") === name)); b.tabIndex = b.getAttribute("data-go") === name ? 0 : -1; });
    document.querySelector(".win-plate").style.setProperty("--at", ORDER.indexOf(name));
    win.classList.toggle("black", name === "incognito");
    canvas.scrollLeft = 0;
    layout(true);
    if (!still) track.animate([{ transform: "translateX(" + (forward ? 90 : -90) + "px)", opacity: 0 }, { transform: "none", opacity: 1 }],
                              { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
  all(".win-spaces button").forEach(function (b, i, list) {
    b.tabIndex = i ? -1 : 0;
    b.addEventListener("click", function () { gallery(false); go(b.getAttribute("data-go")); });
    b.addEventListener("keydown", function (e) {
      var d = /^Arrow(Down|Right)$/.test(e.key) ? 1 : /^Arrow(Up|Left)$/.test(e.key) ? -1 : 0;
      if (d) { e.preventDefault(); var n = list[(i + d + list.length) % list.length]; n.click(); n.focus(); }
    });
  });

  // ----------------------------------------------------------- width menu
  var menu = $("win-menu"), widthButton = $("win-width");
  [[20, 2], [40, 4], [50, 5], [60, 6], [80, 8], [100, 0]].forEach(function (p) {
    var b = el("button", "", p[0] === 100 ? "Full width" : p[0] + "%");
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.append(el("kbd", "", "Alt " + p[1]));
    b.addEventListener("click", function () { openMenu(false); setWidth(now().on, p[0]); });
    menu.append(b);
  });
  function openMenu(open) {
    menu.hidden = !open;
    widthButton.setAttribute("aria-expanded", String(open));
    if (open) menu.firstChild.focus();
  }
  widthButton.addEventListener("click", function () { openMenu(menu.hidden); });
  menu.addEventListener("keydown", function (e) {
    var items = all("button", menu), i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); }
    if (e.key === "Escape") { openMenu(false); widthButton.focus(); }
  });
  document.addEventListener("pointerdown", function (e) { if (!menu.hidden && !menu.contains(e.target) && e.target !== widthButton) openMenu(false); });

  // ----------------------------------------------------------- the Gallery
  var sheet = $("gallery");
  function gallery(open) {
    if (open === !sheet.hidden) return;
    $("win-gallery").setAttribute("aria-pressed", String(open));
    win.classList.toggle("showing-gallery", open);
    if (!open) { sheet.hidden = true; sheet.replaceChildren(); return; }
    var from = new Map();
    cards.forEach(function (c) { if (!c.node.hidden) from.set(c, c.node.getBoundingClientRect()); });
    sheet.hidden = false;
    var tiles = cards.map(function (card) {
      var tile = el("button", "tile"), name = el("span", "", card.title), picture = el("div"), page = card.node.querySelector(".page").cloneNode(true);
      tile.type = "button";
      name.append(el("i", "", card.space[0].toUpperCase() + card.space.slice(1)));
      all("[id]", page).concat(page).forEach(function (n) { n.removeAttribute("id"); });
      page.inert = true;
      page.setAttribute("aria-hidden", "true");
      picture.append(page);
      tile.append(name, picture);
      tile.addEventListener("click", function () { gallery(false); select(card, true); });
      sheet.append(tile);
      return [card, tile, page];
    });
    tiles.forEach(function (t, i) {
      t[2].style.transform = "scale(" + t[2].parentNode.clientWidth / 520 + ")";
      if (still) return;
      var r = t[1].getBoundingClientRect(), f = from.get(t[0]);
      t[1].animate(f ? [{ transform: "translate(" + (f.left - r.left) + "px," + (f.top - r.top) + "px) scale(" + f.width / r.width + "," + f.height / r.height + ")", transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }]
                     : [{ transform: "scale(.86)", opacity: 0 }, { transform: "none", opacity: 1 }],
                   { duration: 420, delay: f ? 0 : 40 * i, easing: "cubic-bezier(.2,.9,.25,1)", fill: "backwards" });
    });
    tiles[0][1].focus({ preventScroll: true });
  }
  $("win-gallery").addEventListener("click", function () { gallery(sheet.hidden); });

  // ----------------------------------------------------------- the Lazy Toolbar: this site's search
  var lazy = $("lazy"), input = $("lazy-input"), list = $("lazy-list"), found = [], at = 0, docs = null;
  function openLazy() {
    var r = win.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight + 120) $("try").scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    lazy.hidden = false;
    input.value = "";
    search();
    input.focus({ preventScroll: true });
    if (!docs) {
      docs = [];
      fetch(root + "docs/latest/search.json").then(function (x) { return x.json(); }).then(function (d) { docs = d; if (!lazy.hidden && input.value) search(); }).catch(function () {});
    }
  }
  function closeLazy() { lazy.hidden = true; $("win-address").focus({ preventScroll: true }); }
  function link(url) { return function () { location.href = url; }; }
  function search() {
    var q = input.value.trim().toLowerCase(), has = function (s) { return s.toLowerCase().indexOf(q) >= 0; };
    var commands = [
      ["Cards side by side", "", actions.halves], ["Fit all cards", "Alt+Shift+F", actions.thirds], ["Stack this card", "Alt+Shift+S", stack],
      ["Show every card", "Ctrl+Shift+G", actions.gallery], ["Full width", "Alt+0", function () { setWidth(now().on, 100); }],
      ["Switch between light and dark", "", theme], ["Download JBrowser", "", function () { document.querySelector(".hero [data-latest-exe]").click(); }]];
    var pages = [["Changelog", "changelog/index.html"], ["Documentation", "docs/latest/index.html"], ["Privacy", "privacy/index.html"], ["Download", "download/index.html"],
                 ["Code signing policy", "code-signing/index.html"]];
    found = cards.filter(function (c) { return !q || has(c.title) || has(c.url); }).slice(0, q ? 6 : 3)
      .map(function (c) { return ["Open cards", c.title, c.url, function () { gallery(false); select(c, true); }]; });
    found = found.concat(commands.filter(function (c) { return !q || has(c[0]); }).slice(0, q ? 5 : 4).map(function (c) { return ["Commands", c[0], c[1], c[2]]; }));
    found = found.concat(pages.filter(function (p) { return !q || has(p[0]); }).slice(0, q ? 5 : 2).map(function (p) { return ["Pages", p[0], "", link(root + p[1])]; }));
    if (q.length > 1 && docs) {
      found = found.concat(docs.map(function (d) {
        var t = d.t.toLowerCase();
        return [t.indexOf(q) === 0 ? 0 : t.indexOf(q) > 0 ? 1 : (d.h || []).join(" ").toLowerCase().indexOf(q) >= 0 ? 2 : 9, d];
      }).filter(function (d) { return d[0] < 9; }).sort(function (a, b) { return a[0] - b[0]; }).slice(0, 6)
        .map(function (d) { return ["Documentation", d[1].t, d[1].s || "", link(root + "docs/latest/" + d[1].u)]; }));
    }
    at = 0;
    var group = null, nodes = [];
    found.forEach(function (f, i) {
      if (f[0] !== group) nodes.push(el("p", "", group = f[0]));
      var b = el("button");
      b.type = "button"; b.tabIndex = -1; b.id = "lazy-" + i;
      b.setAttribute("role", "option");
      b.append(el("span", "", f[1]), el("i", "", f[2]));
      b.addEventListener("pointermove", function () { if (at !== i) { at = i; mark(); } });
      b.addEventListener("click", function () { choose(i); });
      nodes.push(b);
    });
    list.replaceChildren.apply(list, nodes.length ? nodes : [el("p", "", "Nothing here by that name")]);
    mark();
    list.scrollTop = 0;
  }
  function mark(look) {
    all("button", list).forEach(function (b, i) { b.setAttribute("aria-selected", String(i === at)); if (i === at && look) b.scrollIntoView({ block: "nearest" }); });
    input.setAttribute("aria-activedescendant", "lazy-" + at);
  }
  function choose(i) { var f = found[i]; if (f) { closeLazy(); f[3](); } }
  input.addEventListener("input", search);
  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length; mark(true); }
    else if (e.key === "Enter") { e.preventDefault(); choose(at); }
    else if (e.key === "Tab") { e.preventDefault(); }
  });
  lazy.addEventListener("pointerdown", function (e) { if (e.target === lazy) closeLazy(); });
  $("win-address").addEventListener("click", openLazy);

  // ----------------------------------------------------------- keys
  document.addEventListener("keydown", function (e) {
    var typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName), key = e.key.toLowerCase();
    if (e.ctrlKey && e.shiftKey && !e.altKey && key === "g") { e.preventDefault(); gallery(sheet.hidden); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === "k") { e.preventDefault(); lazy.hidden ? openLazy() : closeLazy(); return; }
    if (e.key === "Escape" && !lazy.hidden) { closeLazy(); return; }
    if (e.key === "Escape" && !sheet.hidden) { gallery(false); $("win-gallery").focus(); return; }
    var r = win.getBoundingClientRect();
    if (typing || r.bottom < 120 || r.top > innerHeight - 120) return;
    if (e.altKey && !e.ctrlKey && !e.shiftKey && /^Digit\d$/.test(e.code)) { e.preventDefault(); setWidth(now().on, (+e.code[5] || 10) * 10); }
    else if (e.altKey && e.shiftKey && !e.ctrlKey && /^Key[FS]$/.test(e.code)) { e.preventDefault(); actions[e.code === "KeyF" ? "thirds" : "stack"](); }
    else if (e.key === "F9") { e.preventDefault(); $("reader").click(); }
  });

  // ----------------------------------------------------------- the pages in it
  $("reader").addEventListener("click", function () {
    var on = $("bread").classList.toggle("reading");
    this.setAttribute("aria-pressed", String(on));
    this.firstElementChild.textContent = on ? "Leave reading mode" : "Reading mode";
  });
  $("open-link").addEventListener("click", function () {
    var clean = $("link").classList.toggle("clean");
    this.textContent = clean ? "Send it again" : "Open it";
    $("link-say").textContent = clean ? "JBrowser opened the shop, and dropped the rest." : "Everything after the question mark is there to follow you around.";
  });

  // ----------------------------------------------------------- the glass's colour, the clock
  [["No colour", ""], ["Rose", "#e8577a"], ["Coral", "#ff7a59"], ["Amber", "#f0a830"], ["Lime", "#98c950"], ["Mint", "#3ecf9b"], ["Teal", "#23b0ad"],
   ["Sky", "#3fa7f5"], ["Indigo", "#6c72ff"], ["Violet", "#a063ff"], ["Slate", "#7d8594"]].forEach(function (t, i) {
    var b = el("button");
    b.type = "button"; b.title = t[0]; b.tabIndex = i ? -1 : 0;
    b.setAttribute("role", "radio"); b.setAttribute("aria-label", t[0]); b.setAttribute("aria-checked", String(!i));
    b.style.setProperty("--c", t[1] || "var(--surface-2)");
    b.addEventListener("click", function () {
      all("button", $("win-tints")).forEach(function (o) { o.setAttribute("aria-checked", String(o === b)); o.tabIndex = o === b ? 0 : -1; });
      win.style.setProperty("--tint", t[1] || "transparent");
      win.style.setProperty("--tint-share", t[1] ? "34%" : "0%");
    });
    $("win-tints").append(b);
  });
  $("win-tints").addEventListener("keydown", function (e) {
    var b = all("button", this), i = b.indexOf(document.activeElement), d = /^Arrow(Right|Down)$/.test(e.key) ? 1 : /^Arrow(Left|Up)$/.test(e.key) ? -1 : 0;
    if (d && i >= 0) { e.preventDefault(); var n = b[(i + d + b.length) % b.length]; n.click(); n.focus(); }
  });
  function tick() { $("win-clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  tick();
  setInterval(tick, 10000);

  if (canvas.clientWidth < 560) ORDER.forEach(function (name) { spaces[name].cols.forEach(function (c) { c.w = 88; }); });   // a phone: one at a time
  layout(true);
  new ResizeObserver(function () { layout(true); }).observe(canvas);
  requestAnimationFrame(function () { track.classList.remove("still"); });
  // The first time you see it, its edges light up.
  new IntersectionObserver(function (seen, io) { if (seen[0].isIntersecting) { io.disconnect(); win.classList.add("hint"); } }, { threshold: 0.6 }).observe(win);

  // =========================================================== the pictures
  var deck = $("deck"), panes = all(".pane", deck), keys = $("deck-keys"), front = 0;
  function picture(i) {
    front = (i + panes.length) % panes.length;
    panes.forEach(function (p, j) {
      var d = (j - front + panes.length) % panes.length, img = p.querySelector("img");
      var gone = d === panes.length - 1;                 // the one that was in front last
      p.style.setProperty("--i", gone ? 0 : Math.min(d, 3));
      p.style.zIndex = gone ? panes.length + 1 : panes.length - d;
      p.className = "pane" + (gone ? " gone" : d ? " behind" : "") + (d > 2 && !gone ? " far" : "");
      p.tabIndex = -1;
      p.setAttribute("aria-hidden", String(!!d));
      if ((d < 3 || gone) && img.dataset.srcset) { img.srcset = img.dataset.srcset; img.src = img.dataset.src; delete img.dataset.srcset; }
    });
    all("button", keys).forEach(function (b, j) { b.setAttribute("aria-selected", String(j === front)); b.tabIndex = j === front ? 0 : -1; });
    $("deck-say").textContent = panes[front].querySelector("img").alt;
  }
  panes.forEach(function (p, i) {
    var b = el("button", "", p.getAttribute("data-name"));
    b.type = "button";
    b.setAttribute("role", "tab");
    b.addEventListener("click", function () { picture(i); });
    keys.append(b);
  });
  function arrows(e) {
    var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    picture(front + d);
    if (keys.contains(e.target)) keys.children[front].focus();
  }
  deck.addEventListener("keydown", function (e) { if (e.key === "Enter") zoom(); else arrows(e); });
  keys.addEventListener("keydown", arrows);
  var box = $("lightbox"), big = $("lightbox-img");
  function zoom() {
    var img = panes[front].querySelector("img");
    big.src = img.dataset.full;
    big.alt = img.alt;
    box.showModal();
  }
  box.addEventListener("click", function (e) { if (e.target !== box.querySelector("button")) box.close(); });
  var downX = null;
  deck.addEventListener("pointerdown", function (e) { downX = e.clientX; });
  deck.addEventListener("click", function (e) {           // a swipe turns the page, a click enlarges it
    var d = downX === null ? 0 : e.clientX - downX;
    downX = null;
    if (Math.abs(d) > 40) picture(front + (d < 0 ? 1 : -1)); else zoom();
  });
  if (panes.length) picture(0);
})();

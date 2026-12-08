/* QR Studio: build a QR code from a form and draw it as canvas, PNG or SVG. */
(() => {
  "use strict";

  // Encode text as UTF-8 so accents and emoji scan correctly
  qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];

  const $ = (id) => document.getElementById(id);
  const canvas = $("qr");
  const card = $("qr-card");
  const empty = $("empty");
  const encodedEl = $("encoded");
  const warn = $("contrast-warn");
  const actionBtns = [$("dl-png"), $("dl-svg"), $("copy")];

  const state = {
    type: "url",
    style: "rounded",
    fg: "#4338ca",
    bg: "#ffffff",
    ecc: "M",
    margin: 2,
  };

  /* ---------- What goes inside the code ---------- */
  const escapeWifi = (s) => s.replace(/([\\;,:"])/g, "\\$1");

  const payloads = {
    url() {
      let v = $("url").value.trim();
      if (!v) return "";
      if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && /\.[a-z]{2,}/i.test(v)) v = "https://" + v;
      return v;
    },
    text() {
      return $("text").value;
    },
    wifi() {
      const ssid = $("wifi-ssid").value;
      if (!ssid) return "";
      const enc = $("wifi-enc").value;
      const pass = $("wifi-pass").value;
      let s = `WIFI:T:${enc};S:${escapeWifi(ssid)};`;
      if (enc !== "nopass" && pass) s += `P:${escapeWifi(pass)};`;
      if ($("wifi-hidden").checked) s += "H:true;";
      return s + ";";
    },
    email() {
      const to = $("email-to").value.trim();
      if (!to) return "";
      const params = [];
      const subject = $("email-subject").value.trim();
      const body = $("email-body").value.trim();
      if (subject) params.push("subject=" + encodeURIComponent(subject));
      if (body) params.push("body=" + encodeURIComponent(body));
      return "mailto:" + to + (params.length ? "?" + params.join("&") : "");
    },
    phone() {
      // Keep digits and a leading +; need at least 3 digits to be a real number
      const cleaned = $("phone").value.trim().replace(/[^\d+]/g, "");
      return /^\+?\d{3,}$/.test(cleaned) ? "tel:" + cleaned : "";
    },
  };

  const describe = (type, data) => {
    if (type === "wifi") return "Wi-Fi: " + $("wifi-ssid").value;
    if (type === "email") return "Email " + $("email-to").value.trim();
    if (type === "phone") return "Call " + $("phone").value.trim();
    if (type === "text") return data.replace(/\s+/g, " ");
    return data;
  };

  /* ---------- Geometry: one SVG path per layer ---------- */
  const n3 = (v) => +v.toFixed(3);

  // Rectangle with its own radius per corner [top-left, top-right, bottom-right, bottom-left]
  function rectPath(x, y, w, h, [tl, tr, br, bl]) {
    let d = `M${n3(x + tl)} ${n3(y)}H${n3(x + w - tr)}`;
    if (tr) d += `A${n3(tr)} ${n3(tr)} 0 0 1 ${n3(x + w)} ${n3(y + tr)}`;
    d += `V${n3(y + h - br)}`;
    if (br) d += `A${n3(br)} ${n3(br)} 0 0 1 ${n3(x + w - br)} ${n3(y + h)}`;
    d += `H${n3(x + bl)}`;
    if (bl) d += `A${n3(bl)} ${n3(bl)} 0 0 1 ${n3(x)} ${n3(y + h - bl)}`;
    d += `V${n3(y + tl)}`;
    if (tl) d += `A${n3(tl)} ${n3(tl)} 0 0 1 ${n3(x + tl)} ${n3(y)}`;
    return d + "Z";
  }

  function circlePath(cx, cy, r) {
    return `M${n3(cx - r)} ${n3(cy)}a${n3(r)} ${n3(r)} 0 1 0 ${n3(2 * r)} 0a${n3(r)} ${n3(r)} 0 1 0 ${n3(-2 * r)} 0Z`;
  }

  // Centres of the small alignment squares for QR versions 1-40 (from the QR spec)
  const ALIGN = [
    [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
    [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90], [6, 28, 50, 72, 94], [6, 26, 50, 74, 98],
    [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
    [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134],
    [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150],
    [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162],
    [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170],
  ];

  function build(data) {
    const qr = qrcode(0, state.ecc);
    qr.addData(data, "Byte");
    qr.make();
    const n = qr.getModuleCount();
    const m = state.margin;
    const total = n + m * 2;
    const dark = (r, c) => r >= 0 && c >= 0 && r < n && c < n && qr.isDark(r, c);
    const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

    // Alignment squares: scanners look for their square shape, so in the rounded and dots
    // styles they are drawn as solid shapes instead of separate dots.
    const aligns = [];
    const alignCells = new Set();
    if (state.style !== "square") {
      const pos = ALIGN[(n - 17) / 4 - 1] || [];
      for (const r of pos) {
        for (const c of pos) {
          if (inFinder(r, c)) continue;
          // Confirm the real pattern is there: dark centre, light ring, dark border
          let ok = true;
          for (let dr = -2; dr <= 2 && ok; dr++) {
            for (let dc = -2; dc <= 2 && ok; dc++) {
              const ring = Math.max(Math.abs(dr), Math.abs(dc));
              if (dark(r + dr, c + dc) !== (ring !== 1)) ok = false;
            }
          }
          if (!ok) continue;
          aligns.push([r, c]);
          for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) alignCells.add((r + dr) * n + (c + dc));
        }
      }
    }
    const isAlign = (r, c) => alignCells.has(r * n + c);
    const isSpecial = (r, c) => inFinder(r, c) || isAlign(r, c);

    let modules = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!dark(r, c) || isSpecial(r, c)) continue;
        const x = c + m;
        const y = r + m;
        if (state.style === "dots") {
          modules += circlePath(x + 0.5, y + 0.5, 0.45);
        } else if (state.style === "rounded") {
          // Round only the corners that have no dark neighbour, so modules flow together
          const up = dark(r - 1, c) && !isSpecial(r - 1, c);
          const down = dark(r + 1, c) && !isSpecial(r + 1, c);
          const left = dark(r, c - 1) && !isSpecial(r, c - 1);
          const right = dark(r, c + 1) && !isSpecial(r, c + 1);
          const k = 0.5;
          modules += rectPath(x, y, 1, 1, [
            !up && !left ? k : 0,
            !up && !right ? k : 0,
            !down && !right ? k : 0,
            !down && !left ? k : 0,
          ]);
        } else {
          modules += rectPath(x, y, 1, 1, [0, 0, 0, 0]);
        }
      }
    }

    // The three big corner squares. Scanners find the code by these, so they keep a
    // square-ish outline in every style (fully round ones fail on some readers).
    const radii = { square: [0, 0, 0], rounded: [2, 1.4, 1], dots: [2.2, 1.5, 1.5] }[state.style];
    let outer = "";
    let hole = "";
    let inner = "";
    [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([r, c]) => {
      const x = c + m;
      const y = r + m;
      const [ro, rh, ri] = radii;
      outer += rectPath(x, y, 7, 7, [ro, ro, ro, ro]);
      hole += rectPath(x + 1, y + 1, 5, 5, [rh, rh, rh, rh]);
      inner += rectPath(x + 2, y + 2, 3, 3, [ri, ri, ri, ri]);
    });

    // Alignment squares: 5x5 border, 3x3 light ring, dark centre
    const [ao, ah] = state.style === "dots" ? [1.6, 1.1] : [1.4, 0.9];
    aligns.forEach(([r, c]) => {
      const x = c - 2 + m;
      const y = r - 2 + m;
      outer += rectPath(x, y, 5, 5, [ao, ao, ao, ao]);
      hole += rectPath(x + 1, y + 1, 3, 3, [ah, ah, ah, ah]);
      inner += state.style === "dots" ? circlePath(x + 2.5, y + 2.5, 0.5) : rectPath(x + 2, y + 2, 1, 1, [0.3, 0.3, 0.3, 0.3]);
    });

    return { total, layers: [[outer, "fg"], [hole, "bg"], [inner, "fg"], [modules, "fg"]] };
  }

  /* ---------- Output ---------- */
  function paint(ctx, size, model) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = state.bg;
    ctx.fillRect(0, 0, size, size);
    const s = size / model.total;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    for (const [d, color] of model.layers) {
      if (!d) continue;
      ctx.fillStyle = color === "fg" ? state.fg : state.bg;
      ctx.fill(new Path2D(d));
    }
  }

  function toSVG(model, size) {
    const t = model.total;
    const paths = model.layers
      .filter(([d]) => d)
      .map(([d, color]) => `<path fill="${color === "fg" ? state.fg : state.bg}" d="${d}"/>`)
      .join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${size}" height="${size}" shape-rendering="geometricPrecision"><rect width="${t}" height="${t}" fill="${state.bg}"/>${paths}</svg>`;
  }

  /* ---------- Colour contrast check ---------- */
  function luminance(hex) {
    const v = hex.replace("#", "");
    const ch = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
    const lin = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }
  function checkContrast() {
    const a = luminance(state.fg);
    const b = luminance(state.bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 3.5) {
      warn.textContent = "Low contrast: some phones may not be able to scan this. Try a darker code color or a lighter background.";
      warn.hidden = false;
    } else if (a > b) {
      warn.textContent = "Light code on a dark background: most phone cameras scan it, but some older scanner apps can't.";
      warn.hidden = false;
    } else {
      warn.hidden = true;
    }
  }

  /* ---------- Render ---------- */
  let model = null;
  let data = "";

  function render() {
    data = payloads[state.type]();
    card.style.background = state.bg;
    checkContrast();
    model = null;

    if (data) {
      try {
        model = build(data);
      } catch (e) {
        model = null;
        empty.querySelector("p").textContent = "That's too much for one QR code. Try shortening it.";
      }
    } else {
      empty.querySelector("p").textContent = "Fill in the form to see your QR code";
    }

    const ok = !!model;
    card.classList.toggle("is-empty", !ok);
    empty.hidden = ok;
    actionBtns.forEach((b) => (b.disabled = !ok));
    encodedEl.textContent = ok ? describe(state.type, data) : "";
    encodedEl.title = ok ? data : "";
    canvas.setAttribute("aria-label", ok ? "QR code for " + describe(state.type, data) : "No QR code yet");
    if (ok) paint(canvas.getContext("2d"), canvas.width, model);
  }

  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(render, 60);
  };

  /* ---------- Tabs ---------- */
  const tabs = [...document.querySelectorAll(".tab")];
  function selectTab(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    });
    state.type = tab.dataset.type;
    if (focus) tab.focus();
    render();
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (step) {
        e.preventDefault();
        selectTab(tabs[(i + step + tabs.length) % tabs.length], true);
      }
    });
  });

  /* ---------- Inputs ---------- */
  document.querySelectorAll(".form input, .form textarea, .form select").forEach((el) => {
    el.addEventListener("input", schedule);
    el.addEventListener("change", schedule);
  });
  $("text").addEventListener("input", () => ($("text-count").textContent = $("text").value.length));

  document.querySelectorAll('input[name="style"]').forEach((r) =>
    r.addEventListener("change", () => {
      state.style = r.value;
      render();
    })
  );

  const swatches = [...document.querySelectorAll(".swatch")];
  const markSwatch = () =>
    swatches.forEach((s) =>
      s.setAttribute("aria-checked", String(s.dataset.fg === state.fg && s.dataset.bg === state.bg))
    );
  swatches.forEach((s) =>
    s.addEventListener("click", () => {
      state.fg = s.dataset.fg;
      state.bg = s.dataset.bg;
      $("fg").value = state.fg;
      $("bg").value = state.bg;
      markSwatch();
      render();
    })
  );
  $("fg").addEventListener("input", (e) => {
    state.fg = e.target.value;
    markSwatch();
    schedule();
  });
  $("bg").addEventListener("input", (e) => {
    state.bg = e.target.value;
    markSwatch();
    schedule();
  });

  $("ecc").addEventListener("change", (e) => {
    state.ecc = e.target.value;
    render();
  });
  $("margin").addEventListener("input", (e) => {
    state.margin = Number(e.target.value);
    $("margin-out").textContent = state.margin;
    schedule();
  });

  /* ---------- Download / copy ---------- */
  const toastEl = $("toast");
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  const fileName = (ext) => `qr-${state.type === "url" ? "link" : state.type}.${ext}`;

  function pngBlob() {
    const size = Number($("size").value);
    const c = document.createElement("canvas");
    c.width = c.height = size;
    paint(c.getContext("2d"), size, model);
    return new Promise((resolve) => c.toBlob(resolve, "image/png"));
  }

  function save(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  $("dl-png").addEventListener("click", async () => {
    if (!model) return;
    save(await pngBlob(), fileName("png"));
    toast("PNG downloaded");
  });

  $("dl-svg").addEventListener("click", () => {
    if (!model) return;
    const svg = toSVG(model, Number($("size").value));
    save(new Blob([svg], { type: "image/svg+xml" }), fileName("svg"));
    toast("SVG downloaded");
  });

  $("copy").addEventListener("click", async () => {
    if (!model) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]);
      toast("Image copied to clipboard");
    } catch {
      toast("Copying isn't supported here. Use Download instead.");
    }
  });

  render();
})();

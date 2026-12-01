/* ==========================================================================
   Linus Liu — interactions
   No dependencies. Everything degrades gracefully without JS / WebGL and
   respects prefers-reduced-motion.
   ========================================================================== */

(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => motionQuery.matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ── theme ─────────────────────────────────────────────────────────── */

  const lightQuery = matchMedia("(prefers-color-scheme: light)");
  const currentTheme = () => root.dataset.theme || (lightQuery.matches ? "light" : "dark");
  const themeListeners = [];

  function syncThemeColor() {
    const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
    $$('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", bg));
    themeListeners.forEach((fn) => fn(currentTheme()));
  }

  function setTheme(next, origin) {
    const apply = () => {
      root.dataset.theme = next;
      try {
        localStorage.setItem("theme", next);
      } catch (e) {}
      syncThemeColor();
    };

    if (!document.startViewTransition || reduced()) return apply();

    const x = origin ? origin.x : innerWidth / 2;
    const y = origin ? origin.y : innerHeight / 2;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = document.startViewTransition(apply);
    vt.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 750, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" }
        );
      })
      .catch(() => {});
  }

  const toggleTheme = (origin) => setTheme(currentTheme() === "dark" ? "light" : "dark", origin);

  $(".theme-toggle").addEventListener("click", (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    toggleTheme({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
  });
  lightQuery.addEventListener("change", syncThemeColor);
  syncThemeColor();

  /* ── toast ─────────────────────────────────────────────────────────── */

  const toastEl = $(".toast");
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 2200);
  }

  async function copyEmail() {
    const email = "yl328@rice.edu";
    try {
      await navigator.clipboard.writeText(email);
      toast("Email copied to clipboard");
    } catch (e) {
      location.href = "mailto:" + email;
    }
  }

  $$("[data-copy]").forEach((b) =>
    b.addEventListener("click", () => {
      copyEmail();
      const hint = $(".copy-hint", b);
      if (hint) {
        hint.textContent = "Copied";
        setTimeout(() => (hint.textContent = "Copy"), 1800);
      }
    })
  );

  /* ── hero title: split into characters ─────────────────────────────── */

  $$(".split").forEach((el) => {
    const text = el.textContent;
    el.setAttribute("aria-label", text);
    el.textContent = "";
    [...text].forEach((ch, i) => {
      const s = document.createElement("span");
      s.className = "char";
      s.setAttribute("aria-hidden", "true");
      s.textContent = ch;
      el.appendChild(s);
    });
  });
  // global stagger index across both lines
  $$(".hero-title .char").forEach((c, i) => c.style.setProperty("--i", i));

  const heroTitle = $(".hero-title");
  const startIntro = () => heroTitle.classList.add("is-loaded");
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]).then(() =>
    requestAnimationFrame(startIntro)
  );

  /* ── clock ─────────────────────────────────────────────────────────── */

  const clockEl = $("[data-clock]");
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const tick = () => (clockEl.textContent = fmt.format(new Date()));
  tick();
  setInterval(tick, 1000);
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

  /* ── WebGL hero: domain-warped noise, ordered-dithered ─────────────── */

  (function heroShader() {
    const canvas = $(".hero-canvas");
    const hero = $(".hero");
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) return;

    const vert = `
      attribute vec2 p;
      void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

    const frag = `
      precision mediump float;
      uniform vec2 uRes;
      uniform float uTime;
      uniform vec2 uMouse;
      uniform float uMouseAmt;
      uniform vec3 uBg;
      uniform vec3 uFg;
      uniform vec3 uAcc;

      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
        for (int i = 0; i < 5; i++){ v += a * noise(p); p = m * p; a *= 0.5; }
        return v;
      }
      float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
      #define bayer4(a) (bayer2(0.5 * (a)) * 0.25 + bayer2(a))
      #define bayer8(a) (bayer4(0.5 * (a)) * 0.25 + bayer2(a))

      void main(){
        float aspect = uRes.x / uRes.y;
        vec2 uv = gl_FragCoord.xy / uRes.y;
        vec2 m = uMouse * vec2(aspect, 1.0);
        float t = uTime * 0.035;

        vec2 dm = uv - m;
        float md = length(dm);
        float hole = exp(-md * md * 9.0) * uMouseAmt;

        vec2 p = uv * 1.7 + dm * hole * 0.9;
        vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t));
        vec2 r = vec2(fbm(p + 3.6 * q + vec2(1.7, 9.2) + 0.7 * t),
                      fbm(p + 3.6 * q + vec2(8.3, 2.8) - 0.5 * t));
        float f = fbm(p + 3.6 * r);

        // denser toward the upper right, calmer where the copy sits
        float bias = smoothstep(0.0, 1.0, (uv.x / aspect) * 0.75 + (gl_FragCoord.y / uRes.y) * 0.55);
        float v = f * f * 2.1 * (0.25 + 0.95 * bias) + hole * 0.28;

        float th = bayer8(gl_FragCoord.xy);
        vec3 col = uBg;
        col = mix(col, mix(uBg, uFg, 0.2), step(th, v * 0.95));
        col = mix(col, uAcc, step(th, (v - 0.68) * 2.3));
        gl_FragColor = vec4(col, 1.0);
      }`;

    function compile(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn(gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }
    const vs = compile(gl.VERTEX_SHADER, vert);
    const fs = compile(gl.FRAGMENT_SHADER, frag);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = {};
    ["uRes", "uTime", "uMouse", "uMouseAmt", "uBg", "uFg", "uAcc"].forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));

    const hex = (h) => {
      h = h.replace("#", "");
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    };
    const palettes = {
      dark: { bg: "#0a0a0b", fg: "#ededed", acc: "#c8ff2e" },
      light: { bg: "#f3f2ee", fg: "#111112", acc: "#8fcc00" },
    };
    function setColors(theme) {
      const p = palettes[theme] || palettes.dark;
      gl.uniform3fv(U.uBg, hex(p.bg));
      gl.uniform3fv(U.uFg, hex(p.fg));
      gl.uniform3fv(U.uAcc, hex(p.acc));
      if (!running) draw(performance.now());
    }

    // render at low resolution, upscale with crisp pixels (cheap + the look we want)
    const CELL = 3;
    function resize() {
      const w = Math.max(1, Math.ceil(canvas.clientWidth / CELL));
      const h = Math.max(1, Math.ceil(canvas.clientHeight / CELL));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(U.uRes, w, h);
      }
    }

    const mouse = { x: 0.72, y: 0.62, tx: 0.72, ty: 0.62, amt: 0, tamt: 0 };
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      mouse.tx = (e.clientX - r.left) / r.width;
      mouse.ty = 1 - (e.clientY - r.top) / r.height;
      mouse.tamt = 1;
    });
    hero.addEventListener("pointerleave", () => (mouse.tamt = 0));

    const t0 = performance.now();
    let running = false;
    let visible = true;
    let raf = 0;

    function draw(now) {
      resize();
      mouse.x = lerp(mouse.x, mouse.tx, 0.06);
      mouse.y = lerp(mouse.y, mouse.ty, 0.06);
      mouse.amt = lerp(mouse.amt, mouse.tamt, 0.04);
      gl.uniform1f(U.uTime, reduced() ? 12 : (now - t0) / 1000 + 12);
      gl.uniform2f(U.uMouse, mouse.x, mouse.y);
      gl.uniform1f(U.uMouseAmt, mouse.amt);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function loop(now) {
      draw(now);
      raf = requestAnimationFrame(loop);
    }

    function update() {
      const should = visible && !document.hidden && !reduced();
      if (should && !running) {
        running = true;
        raf = requestAnimationFrame(loop);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    }

    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      update();
    }).observe(hero);
    document.addEventListener("visibilitychange", update);
    motionQuery.addEventListener("change", update);
    addEventListener("resize", () => !running && draw(performance.now()));

    setColors(currentTheme());
    themeListeners.push(setColors);
    draw(performance.now());
    update();
    requestAnimationFrame(() => canvas.classList.add("is-ready"));
  })();

  /* ── reveal on scroll ──────────────────────────────────────────────── */

  // hero copy follows the title intro
  const heroLede = $(".hero-lede");
  const heroCta = $(".hero-cta");
  heroLede.style.setProperty("--delay", "0.55s");
  heroCta.style.setProperty("--delay", "0.7s");
  // the hero copy is above the fold, so it is revealed with the intro rather than on scroll

  const revealIO = new IntersectionObserver(
    (entries) => {
      const batch = entries.filter((e) => e.isIntersecting);
      batch.forEach((e, i) => {
        const el = e.target;
        if (!el.style.getPropertyValue("--delay")) el.style.setProperty("--delay", `${i * 0.08}s`);
        el.classList.add("is-in");
        revealIO.unobserve(el);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
  );
  $$(".reveal").forEach((el) => {
    if (el === heroLede || el === heroCta) return;
    revealIO.observe(el);
  });
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]).then(() =>
    requestAnimationFrame(() => [heroLede, heroCta].forEach((el) => el.classList.add("is-in")))
  );

  /* ── about: word-by-word illumination tied to scroll ───────────────── */

  const statement = $("[data-words]");
  const words = [];
  if (statement) {
    const text = statement.textContent.trim().replace(/\s+/g, " ");
    statement.setAttribute("aria-label", text);
    statement.textContent = "";
    text.split(" ").forEach((w, i, arr) => {
      const s = document.createElement("span");
      s.className = "w";
      s.setAttribute("aria-hidden", "true");
      s.textContent = w;
      statement.appendChild(s);
      if (i < arr.length - 1) statement.appendChild(document.createTextNode(" "));
      words.push(s);
    });
  }

  /* ── counters ──────────────────────────────────────────────────────── */

  const countIO = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const el = e.target;
        countIO.unobserve(el);
        const end = parseFloat(el.dataset.count);
        const dec = parseInt(el.dataset.decimals || "0", 10);
        if (reduced()) return;
        const dur = 1600;
        const t0 = performance.now();
        const step = (now) => {
          const k = clamp((now - t0) / dur, 0, 1);
          const eased = 1 - Math.pow(2, -10 * k);
          el.textContent = (end * (k === 1 ? 1 : eased)).toFixed(dec);
          if (k < 1) requestAnimationFrame(step);
        };
        el.textContent = (0).toFixed(dec);
        requestAnimationFrame(step);
      });
    },
    { threshold: 0.6 }
  );
  $$("[data-count]").forEach((el) => countIO.observe(el));

  /* ── project visuals ───────────────────────────────────────────────── */

  // EfficientDM: 28-step shifted sigma schedule, low-res early steps, switch to full res
  (function steps() {
    const box = $(".visual-steps");
    if (!box) return;
    const N = 28;
    const K = 11; // switch point
    const shift = 3;
    const wrap = document.createElement("div");
    wrap.className = "steps";
    for (let i = 0; i < N; i++) {
      const t = 1 - i / N;
      const sigma = (shift * t) / (1 + (shift - 1) * t);
      const b = document.createElement("span");
      b.className = "bar " + (i < K ? "lo" : "hi");
      b.style.setProperty("--h", (8 + sigma * 92).toFixed(1));
      b.style.setProperty("--i", i);
      wrap.appendChild(b);
    }
    const sw = document.createElement("span");
    sw.className = "switch";
    sw.style.left = `${(K / N) * 100}%`;
    sw.innerHTML = '<span class="mono lbl lbl-lo">512 px</span><span class="mono lbl lbl-hi">→ 1024 px</span>';
    wrap.appendChild(sw);
    const ph = document.createElement("span");
    ph.className = "playhead";
    wrap.appendChild(ph);
    box.appendChild(wrap);
    const cap = document.createElement("span");
    cap.className = "vg-label mono";
    cap.textContent = "sigma schedule · resolution switch";
    box.appendChild(cap);
  })();

  // Rice Quant Fund: a live limit order book (fixed-point ticks)
  (function book() {
    const box = $(".visual-book");
    if (!box) return;
    const LEVELS = 4;
    const TICK = 25; // price in hundredths
    let mid = 10125;
    const el = document.createElement("div");
    el.className = "book";
    const rows = [];
    const mk = (cls) => {
      const r = document.createElement("div");
      r.className = "lvl " + cls;
      r.innerHTML = '<span class="px"></span><span class="bar-w"><span class="fill"></span></span><span class="qty"></span>';
      el.appendChild(r);
      rows.push(r);
      return r;
    };
    for (let i = 0; i < LEVELS; i++) mk("ask");
    const spread = document.createElement("div");
    spread.className = "spread mono";
    el.appendChild(spread);
    for (let i = 0; i < LEVELS; i++) mk("bid");
    box.appendChild(el);

    const qty = rows.map(() => 200 + Math.random() * 800);
    const fmt = (c) => (c / 100).toFixed(2);

    function update() {
      if (Math.random() < 0.25) mid += Math.random() < 0.5 ? -TICK : TICK;
      rows.forEach((r, i) => {
        qty[i] = clamp(qty[i] + (Math.random() - 0.5) * 260, 60, 1000);
        const isAsk = i < LEVELS;
        const depth = isAsk ? LEVELS - i : i - LEVELS + 1;
        const price = isAsk ? mid + depth * TICK : mid - (depth - 1) * TICK;
        $(".px", r).textContent = fmt(price);
        $(".qty", r).textContent = Math.round(qty[i]);
        $(".fill", r).style.width = `${(qty[i] / 10).toFixed(1)}%`;
      });
      spread.textContent = `spread ${fmt(TICK)} · mid ${fmt(mid + TICK / 2)}`;
    }
    update();

    let iv = 0;
    new IntersectionObserver(([e]) => {
      const should = e.isIntersecting && !reduced();
      if (should && !iv) iv = setInterval(update, 650);
      else if (!should && iv) {
        clearInterval(iv);
        iv = 0;
      }
    }).observe(box);
  })();

  // FEAT: a test suite collapsing to a greedy set cover
  const grid = $(".visual-grid");
  if (grid) {
    const cols = 10;
    const rows = 4;
    const tiles = document.createElement("div");
    tiles.className = "tiles";
    tiles.style.setProperty("--cols", cols);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const t = document.createElement("span");
        t.className = "tile" + ((x + y * 3) % 7 === 0 ? " doc" : "");
        t.style.setProperty("--d", (x + y) * 90);
        tiles.appendChild(t);
      }
    }
    grid.appendChild(tiles);
    const label = document.createElement("span");
    label.className = "vg-label mono";
    label.textContent = "test suite → greedy cover";
    grid.appendChild(label);
  }

  /* ── cards: 3D tilt + spotlight ────────────────────────────────────── */

  $$("[data-tilt]").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      card.style.setProperty("--mx", `${px * 100}%`);
      card.style.setProperty("--my", `${py * 100}%`);
      if (!finePointer || reduced()) return;
      card.classList.add("is-tilting");
      const max = card.classList.contains("card-lg") ? 2.5 : 5;
      card.style.setProperty("--ry", `${(px - 0.5) * max}deg`);
      card.style.setProperty("--rx", `${(0.5 - py) * max}deg`);
    });
    card.addEventListener("pointerleave", () => {
      card.classList.remove("is-tilting");
      card.style.setProperty("--rx", "0deg");
      card.style.setProperty("--ry", "0deg");
    });
  });

  /* ── magnetic elements ─────────────────────────────────────────────── */

  if (finePointer) {
    $$("[data-magnetic]").forEach((el) => {
      const strength = el.classList.contains("contact-big") ? 0.12 : 0.3;
      el.addEventListener("pointermove", (e) => {
        if (reduced()) return;
        const r = el.getBoundingClientRect();
        const x = e.clientX - (r.left + r.width / 2);
        const y = e.clientY - (r.top + r.height / 2);
        el.style.translate = `${x * strength}px ${y * strength}px`;
      });
      el.addEventListener("pointerleave", () => (el.style.translate = "0px 0px"));
    });
  }

  /* ── custom cursor ─────────────────────────────────────────────────── */

  (function cursor() {
    if (!finePointer || reduced()) return;
    const wrap = $(".cursor");
    const dot = $(".cursor-dot");
    const ring = $(".cursor-ring");
    root.classList.add("has-cursor");
    document.body.classList.add("has-cursor");

    let x = -100, y = -100, rx = -100, ry = -100;
    let started = false;

    addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType !== "mouse") return;
        x = e.clientX;
        y = e.clientY;
        if (!started) {
          rx = x;
          ry = y;
          started = true;
        }
        dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        wrap.classList.remove("is-hidden");
      },
      { passive: true }
    );
    document.addEventListener("pointerleave", () => wrap.classList.add("is-hidden"));
    addEventListener("pointerdown", () => wrap.classList.add("is-down"));
    addEventListener("pointerup", () => wrap.classList.remove("is-down"));
    document.addEventListener("pointerover", (e) => {
      const hit = e.target.closest("a, button, [data-tilt], input, .palette-item");
      wrap.classList.toggle("is-hover", !!hit && !hit.matches("input"));
    });

    (function loop() {
      rx = lerp(rx, x, 0.18);
      ry = lerp(ry, y, 0.18);
      ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      requestAnimationFrame(loop);
    })();
  })();

  /* ── nav: scrolled state, active section, sliding indicator ────────── */

  const nav = $(".nav");
  const indicator = $(".nav-indicator");
  const navLinks = $$(".nav-pill a");

  function moveIndicator(link) {
    if (!link) {
      indicator.style.opacity = "0";
      return;
    }
    indicator.style.opacity = "1";
    indicator.style.width = `${link.offsetWidth}px`;
    indicator.style.transform = `translateX(${link.offsetLeft}px)`;
  }

  let activeLink = null;
  const sectionIO = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const id = e.target.id;
        activeLink = navLinks.find((a) => a.getAttribute("href") === `#${id}`) || null;
        navLinks.forEach((a) => a.classList.toggle("is-active", a === activeLink));
        if (activeLink) activeLink.setAttribute("aria-current", "true");
        navLinks.filter((a) => a !== activeLink).forEach((a) => a.removeAttribute("aria-current"));
        moveIndicator(activeLink);
      });
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  $$("main > section").forEach((s) => sectionIO.observe(s));
  addEventListener("resize", () => moveIndicator(activeLink));

  // text scramble on hover — a nod to the previous version of this site
  const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*<>/\\";
  $$("[data-scramble]").forEach((el) => {
    const orig = el.textContent;
    let iv;
    el.addEventListener("pointerenter", () => {
      if (reduced()) return;
      let frame = 0;
      clearInterval(iv);
      iv = setInterval(() => {
        el.textContent = [...orig]
          .map((c, i) => (i < frame / 2 ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0]))
          .join("");
        if (++frame > orig.length * 2) {
          clearInterval(iv);
          el.textContent = orig;
        }
      }, 28);
    });
  });

  /* ── scroll-linked updates (one rAF-throttled handler) ─────────────── */

  const progressBar = $(".progress span");
  const supportsScrollTimeline = CSS.supports("animation-timeline: scroll()");
  const timeline = $(".timeline");
  const tlItems = $$(".tl-item");
  let ticking = false;

  function onScroll() {
    ticking = false;
    const y = scrollY;
    const vh = innerHeight;

    nav.classList.toggle("is-scrolled", y > 40);

    if (!supportsScrollTimeline) {
      const max = document.documentElement.scrollHeight - vh;
      progressBar.style.setProperty("--p", max > 0 ? y / max : 0);
    }

    if (words.length) {
      const r = statement.getBoundingClientRect();
      const prog = clamp((vh * 0.85 - r.top) / (r.height + vh * 0.3), 0, 1);
      const n = reduced() ? words.length : Math.round(prog * words.length * 1.15);
      words.forEach((w, i) => w.classList.toggle("on", i < n));
    }

    if (timeline) {
      const r = timeline.getBoundingClientRect();
      const line = vh * 0.62;
      timeline.style.setProperty("--fill", clamp((line - r.top) / r.height, 0, 1).toFixed(4));
      tlItems.forEach((it) => {
        const d = $(".tl-dot", it).getBoundingClientRect();
        it.classList.toggle("is-lit", d.top < line);
      });
    }
  }

  addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(onScroll);
      }
    },
    { passive: true }
  );
  addEventListener("resize", onScroll);
  onScroll();

  /* ── command palette ───────────────────────────────────────────────── */

  const dialog = $(".palette");
  const input = $("input", dialog);
  const list = $(".palette-list", dialog);

  const go = (id) => () => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: reduced() ? "auto" : "smooth" });
  };
  const open = (url) => () => window.open(url, "_blank", "noopener");

  const commands = [
    { group: "Navigate", label: "About", icon: "01", run: go("about"), k: "bio intro" },
    { group: "Navigate", label: "Selected projects", icon: "02", run: go("work"), k: "projects efficientdm diffusion quant order book feat testing" },
    { group: "Navigate", label: "Experience", icon: "03", run: go("experience"), k: "research wishee md anderson pathology lenovo jobs internship" },
    { group: "Navigate", label: "Education", icon: "04", run: go("education"), k: "rice school gpa honors awards coursework" },
    { group: "Navigate", label: "Contact", icon: "05", run: go("contact"), k: "email reach" },
    { group: "Actions", label: "Copy email address", icon: "@", hint: "yl328@rice.edu", run: copyEmail, k: "mail" },
    { group: "Actions", label: "Toggle light / dark theme", icon: "◐", run: () => toggleTheme(), k: "dark light mode colour color" },
    { group: "Actions", label: "Download CV", icon: "↓", hint: "PDF", run: () => (location.href = "LinusLiu-CV.pdf"), k: "resume pdf" },
    { group: "Links", label: "GitHub", icon: "↗", hint: "user309dec", run: open("https://github.com/user309dec"), k: "code" },
    { group: "Links", label: "LinkedIn", icon: "↗", run: open("https://www.linkedin.com/in/linus-liu-10293a324"), k: "profile" },
    { group: "Links", label: "Send an email", icon: "✉", run: () => (location.href = "mailto:yl328@rice.edu"), k: "mail contact" },
  ];

  let filtered = commands;
  let sel = 0;

  function render() {
    const q = input.value.trim().toLowerCase();
    filtered = commands.filter((c) => !q || (c.label + " " + c.group + " " + (c.k || "")).toLowerCase().includes(q));
    sel = clamp(sel, 0, Math.max(0, filtered.length - 1));
    list.innerHTML = "";
    if (!filtered.length) {
      const li = document.createElement("li");
      li.className = "palette-empty";
      li.textContent = "No results";
      list.appendChild(li);
      return;
    }
    let group = "";
    filtered.forEach((c, i) => {
      if (c.group !== group) {
        group = c.group;
        const g = document.createElement("li");
        g.className = "palette-group";
        g.setAttribute("role", "presentation");
        g.textContent = group;
        list.appendChild(g);
      }
      const li = document.createElement("li");
      li.className = "palette-item";
      li.id = `pi-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", i === sel ? "true" : "false");
      li.innerHTML = `<span class="pi-icon" aria-hidden="true"></span><span class="pi-label"></span>${
        c.hint ? '<span class="pi-hint"></span>' : ""
      }`;
      $(".pi-icon", li).textContent = c.icon;
      $(".pi-label", li).textContent = c.label;
      if (c.hint) $(".pi-hint", li).textContent = c.hint;
      li.addEventListener("pointermove", () => {
        if (sel !== i) {
          sel = i;
          updateSel();
        }
      });
      li.addEventListener("click", () => runCmd(i));
      list.appendChild(li);
    });
    input.setAttribute("aria-activedescendant", `pi-${sel}`);
  }

  function updateSel() {
    $$(".palette-item", list).forEach((li, i) => li.setAttribute("aria-selected", i === sel ? "true" : "false"));
    const cur = $(`#pi-${sel}`, list);
    if (cur) cur.scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", `pi-${sel}`);
  }

  function runCmd(i) {
    const c = filtered[i];
    if (!c) return;
    closePalette();
    // let the dialog close before scrolling / theme transition
    requestAnimationFrame(() => c.run());
  }

  function openPalette() {
    if (dialog.open) return;
    input.value = "";
    sel = 0;
    render();
    dialog.showModal();
    input.focus();
  }

  function closePalette() {
    if (dialog.open) dialog.close();
  }

  input.setAttribute("role", "combobox");
  input.setAttribute("aria-controls", "palette-list");
  input.setAttribute("aria-expanded", "true");
  list.id = "palette-list";

  input.addEventListener("input", () => {
    sel = 0;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      sel = (sel + 1) % Math.max(1, filtered.length);
      updateSel();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      sel = (sel - 1 + filtered.length) % Math.max(1, filtered.length);
      updateSel();
    } else if (e.key === "Enter") {
      e.preventDefault();
      runCmd(sel);
    }
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) closePalette();
  });

  $$("[data-open-palette]").forEach((b) => b.addEventListener("click", openPalette));

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  if (!isMac) $$(".kbd-mod").forEach((k) => (k.textContent = "Ctrl "));

  addEventListener("keydown", (e) => {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      dialog.open ? closePalette() : openPalette();
    } else if (e.key === "/" && !typing && !dialog.open) {
      e.preventDefault();
      openPalette();
    }
  });
})();

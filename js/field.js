/* The picture: one cell per delivery. The PNG in index.html shows first;
   this canvas replaces it once the data has arrived. */

const Field = (() => {
  const HALF = 134, MIDDLE = 3, SEASON_GAP = 2;          // same numbers as tools/build_data.py
  const HEIGHT = HALF * 2 + MIDDLE;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  // empty, no run, 1 or extra, 2 or 3, four, six, wicket
  const PALETTE = ["#0c3529", "#154635", "#246650", "#86c9ad", "#f2c94c", "#ffffff", "#ff4a5c"].map(rgb);
  const LIT = ["#0c3529", "#47826a", "#6aa98b", "#a9dcc4", "#f2c94c", "#ffffff", "#ff4a5c"].map(rgb);
  const DIM = rgb("#123f31");

  const stage = document.getElementById("stage");
  const canvas = document.getElementById("canvas");
  const cursor = document.getElementById("cursor");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const small = document.createElement("canvas");        // one pixel per ball
  const large = document.createElement("canvas");        // whole multiples of that, still sharp

  let data, width, cellOf, ballAt, outcome, matchOf, halfOf;
  let shown, target, pixels, frame = 0;
  let mask = null, only = 0, current = -1, onPoint = () => {};

  function prepare(loaded) {
    data = loaded;
    const year = (m) => Number(data.matches[m][2].slice(0, 4));
    const first = year(0);
    const last = data.matches.length - 1;
    width = data.matches.length + SEASON_GAP * (year(last) - first);
    cellOf = new Uint32Array(data.rows);
    matchOf = new Uint16Array(data.rows);
    halfOf = new Uint8Array(data.rows);
    outcome = new Uint8Array(data.rows);
    ballAt = new Int32Array(width * HEIGHT).fill(-1);
    let i = 0;
    data.innings.forEach((shape, m) => {
      const x = m + SEASON_GAP * (year(m) - first);
      for (let half = 0; half < 2; half++) {
        for (let step = 0; step < shape[half * 3]; step++, i++) {
          const y = half ? HALF + MIDDLE + step : HALF - 1 - step;
          cellOf[i] = y * width + x;
          ballAt[cellOf[i]] = i;
          matchOf[i] = m;
          halfOf[i] = half;
          const runs = data.runs[i];
          outcome[i] = data.kind[i] ? 6 : runs >= 6 ? 5 : runs >= 4 ? 4 : runs >= 2 ? 3 : runs || data.extra[i] ? 2 : 1;
        }
      }
    });
    small.width = width;
    small.height = HEIGHT;
    pixels = small.getContext("2d").createImageData(width, HEIGHT);
    shown = new Uint8ClampedArray(width * HEIGHT * 4);
    target = new Uint8ClampedArray(width * HEIGHT * 4);
    colour();
    shown.set(target);
    pixels.data.set(target);
    canvas.hidden = false;
    resize();
    new ResizeObserver(resize).observe(stage);
    stage.querySelector("img").style.visibility = "hidden";
  }

  function colour() {
    for (let c = 0; c < target.length; c += 4) {
      target[c] = PALETTE[0][0]; target[c + 1] = PALETTE[0][1]; target[c + 2] = PALETTE[0][2]; target[c + 3] = 255;
    }
    const palette = mask || only ? LIT : PALETTE;
    for (let i = 0; i < data.rows; i++) {
      const on = (!mask || mask[i]) && (!only || outcome[i] === only);
      const shade = on ? palette[outcome[i]] : DIM;
      const c = cellOf[i] * 4;
      target[c] = shade[0]; target[c + 1] = shade[1]; target[c + 2] = shade[2];
    }
    if (mask) {
      // One player is a few hundred balls out of 193,468: let each spill over the dimmed balls above and below it.
      for (let i = 0; i < data.rows; i++) {
        if (!mask[i] || (only && outcome[i] !== only)) continue;
        for (const next of [cellOf[i] - width, cellOf[i] + width]) {
          const other = ballAt[next];
          if (other === undefined || other < 0 || (mask[other] && (!only || outcome[other] === only))) continue;
          target.copyWithin(next * 4, cellOf[i] * 4, cellOf[i] * 4 + 3);
        }
      }
    }
  }

  function paint() {
    small.getContext("2d").putImageData(pixels, 0, 0);
    const context = canvas.getContext("2d");
    const times = Math.max(1, Math.ceil(canvas.width / width), Math.ceil(canvas.height / HEIGHT));
    let source = small;
    if (times > 1) {
      large.width = width * times;
      large.height = HEIGHT * times;
      const step = large.getContext("2d");
      step.imageSmoothingEnabled = false;
      step.drawImage(small, 0, 0, large.width, large.height);
      source = large;
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
  }

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 3);
    canvas.width = Math.round(stage.clientWidth * ratio);
    canvas.height = Math.round(stage.clientHeight * ratio);
    paint();
    if (current >= 0) place();
  }

  function change() {
    if (!data) return;
    colour();
    cancelAnimationFrame(frame);
    shown.set(pixels.data);
    if (calm.matches) { pixels.data.set(target); paint(); return; }
    const start = performance.now();
    (function tick(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 260));
      const ease = 1 - (1 - t) ** 3;
      for (let c = 0; c < target.length; c++) pixels.data[c] = shown[c] + (target[c] - shown[c]) * ease;
      paint();
      if (t < 1) frame = requestAnimationFrame(tick);
    })(start);
  }

  /* Squeezing the pinned picture while the page scrolls past it */

  const pin = document.getElementById("pin");
  let queued = false;
  function squeeze() {
    queued = false;
    const full = pin.offsetHeight;
    const strip = Math.min(full, Math.max(110, Math.min(190, innerHeight * 0.2)));
    const past = Math.max(0, -pin.parentElement.getBoundingClientRect().top);
    const k = 1 - (1 - strip / full) * Math.min(1, past / full);
    pin.classList.toggle("pinned", past > 0);
    stage.style.setProperty("--k", k.toFixed(4));
  }
  const squeezeSoon = () => { if (!queued) { queued = true; requestAnimationFrame(squeeze); } };
  addEventListener("scroll", squeezeSoon, { passive: true });
  addEventListener("resize", squeezeSoon);
  squeeze();

  /* Pointing at a ball */

  function place() {
    const cell = cellOf[current];
    cursor.hidden = false;
    cursor.style.left = ((cell % width) + 0.5) / width * 100 + "%";
    cursor.style.top = (Math.floor(cell / width) + 0.5) / HEIGHT * 100 + "%";
  }

  function point(ball) {
    if (ball === current) return;
    current = ball;
    if (ball < 0) cursor.hidden = true; else place();
    onPoint(ball < 0 ? null : describe(ball));
  }

  function nearest(x, y) {
    for (let r = 0; r <= 4; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const px = x + dx, py = y + dy;
          if (px < 0 || py < 0 || px >= width || py >= HEIGHT) continue;
          const ball = ballAt[py * width + px];
          if (ball >= 0 && (!mask || mask[ball]) && (!only || outcome[ball] === only)) return ball;
        }
      }
    }
    return -1;
  }

  function describe(i) {
    const match = data.matches[matchOf[i]];
    const shape = data.innings[matchOf[i]];
    return {
      date: match[2],
      batting: data.teams[shape[halfOf[i] * 3 + 1]],
      bowling: data.teams[shape[halfOf[i] * 3 + 2]],
      over: `${data.overs[i]}.${data.ball[i]}`,
      batsman: data.players[data.batsman[i]],
      bowler: data.players[data.bowler[i]],
      dismissed: [null, data.players[data.batsman[i]], data.players[data.non_striker[i]]][data.out[i]],
      kind: data.kinds[data.kind[i]],
      runs: data.runs[i],
      extra: data.extra[i],
      extraType: data.extras[data.extra_type[i]],
    };
  }

  function fromEvent(event) {
    const box = canvas.getBoundingClientRect();
    point(nearest(
      Math.floor((event.clientX - box.left) / box.width * width),
      Math.floor((event.clientY - box.top) / box.height * HEIGHT)));
  }
  canvas.addEventListener("pointermove", fromEvent);
  canvas.addEventListener("pointerdown", fromEvent);
  canvas.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") point(-1); });
  canvas.addEventListener("blur", () => point(-1));
  canvas.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!move) return;
    event.preventDefault();
    let cell = current >= 0 ? cellOf[current] : (HALF - 1) * width;
    let x = cell % width, y = Math.floor(cell / width);
    do {
      x += move[0]; y += move[1];
      if (x < 0 || y < 0 || x >= width || y >= HEIGHT) return;
      cell = y * width + x;
    } while (ballAt[cell] < 0);
    point(ballAt[cell]);
  });

  return {
    start: async () => prepare(await unpackIpl()),
    get ready() { return Boolean(data); },
    set onPoint(handler) { onPoint = handler; },
    only(value) { only = value; change(); },
    get shown() { let n = 0; for (let i = 0; i < data.rows; i++) if ((!mask || mask[i]) && (!only || outcome[i] === only)) n++; return n; },

    /* Lights the balls these players faced, bowled, or both. Returns the two counts. */
    light(names, role) {
      if (!data) return null;
      const wanted = new Uint8Array(data.players.length);
      let found = false;
      data.players.forEach((name, p) => { if (names.includes(name)) { wanted[p] = 1; found = true; } });
      if (!found) return null;
      const next = new Uint8Array(data.rows);
      const wide = data.extras.indexOf("wides"), noBall = data.extras.indexOf("noballs");
      let faced = 0, bowled = 0;
      for (let i = 0; i < data.rows; i++) {
        // same counting as the queries: a wide is not faced, wides and no-balls are not bowled
        const extra = data.extra_type[i];
        if (role !== "bowler" && wanted[data.batsman[i]] && extra !== wide) { next[i] = 1; faced++; }
        if (role !== "batsman" && wanted[data.bowler[i]] && extra !== wide && extra !== noBall) { next[i] = 1; bowled++; }
      }
      mask = next;
      change();
      return { faced, bowled };
    },
    clear() { if (mask) { mask = null; change(); } },
  };
})();

/* Language switch, the six lists, the SQL editor and the copy button. */

const $ = (id) => document.getElementById(id);

/* ---------- Language ---------- */

const ENGLISH = { title: document.title };
for (const [attribute, read] of [["t", (e) => e.innerHTML], ["tLabel", (e) => e.getAttribute("aria-label")], ["tAlt", (e) => e.alt]]) {
  document.querySelectorAll(`[data-${attribute.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}]`)
    .forEach((element) => { ENGLISH[element.dataset[attribute]] = read(element); });
}

const store = {
  get() { try { return localStorage.getItem("lang"); } catch { return null; } },
  set(value) { try { localStorage.setItem("lang", value); } catch { /* private window */ } },
};

let lang = "en";
let text = SCRIPT_TEXT.en;
const fixed = new Set();                       // data-t keys the scripts have taken over

function setLanguage(next) {
  lang = next;
  text = SCRIPT_TEXT[lang];
  const page = lang === "de" ? GERMAN : ENGLISH;
  document.documentElement.lang = lang;
  document.title = page.title;
  document.querySelectorAll("[data-t]").forEach((e) => { if (!fixed.has(e.dataset.t) && page[e.dataset.t] !== undefined) e.innerHTML = page[e.dataset.t]; });
  document.querySelectorAll("[data-t-label]").forEach((e) => e.setAttribute("aria-label", page[e.dataset.tLabel]));
  document.querySelectorAll("[data-t-alt]").forEach((e) => { e.alt = page[e.dataset.tAlt]; });
  document.querySelectorAll("time[data-month]").forEach((e) => {
    const date = new Date(e.dateTime + "-15T12:00");
    const month = date.toLocaleString(lang === "de" ? "de-DE" : "en-US", { month: "short" }).replace(".", "");
    e.textContent = e.dataset.month === "long" ? `${month} ${date.getFullYear()}` : month;
  });
  document.querySelectorAll("[data-n]").forEach((e) => { e.textContent = Number(e.dataset.n).toLocaleString(lang); });
  const link = $("lang");
  link.textContent = text.other.label;
  link.lang = link.hreflang = text.other.code;
  link.href = `?lang=${text.other.code}`;
  drawRule();
  drawStatus();
  drawReadout();
}

$("lang").addEventListener("click", (event) => {
  event.preventDefault();
  const next = text.other.code;
  store.set(next);
  setLanguage(next);
  try { history.replaceState(null, "", `?lang=${next}${location.hash}`); } catch { /* opened from disk */ }
});

/* ---------- The six lists ---------- */

/* lower: a smaller number is better, so bars would point the wrong way. */
const QUERIES = {
  scorers: { role: "batsman", sql: $("sql").value },
  anchors: { role: "batsman", sql: `WITH outs AS (
  SELECT player_dismissed AS batsman,
         COUNT(*) AS dismissals
  FROM ipl_ball
  WHERE dismissal_kind NOT IN ('NA', 'retired hurt')
  GROUP BY player_dismissed
)
SELECT b.batsman,
       SUM(b.batsman_runs) AS runs,
       o.dismissals,
       ROUND(SUM(b.batsman_runs) * 1.0
             / o.dismissals, 1) AS average
FROM ipl_ball b
JOIN ipl_matches m USING (match_id)
JOIN outs o ON o.batsman = b.batsman
GROUP BY b.batsman, o.dismissals
HAVING COUNT(DISTINCT b.match_id) > 28
   AND MAX(m.date) >= '2020-01-01'  -- still active
ORDER BY SUM(b.batsman_runs) * 1.0 / o.dismissals DESC,
         b.batsman
LIMIT 10;` },
  boundary: { role: "batsman", sql: `WITH batting AS (
  SELECT b.batsman,
         SUM(b.batsman_runs) AS runs,
         SUM(CASE WHEN b.batsman_runs IN (4, 6)
                  THEN b.batsman_runs ELSE 0 END) AS in_boundaries
  FROM ipl_ball b
  JOIN ipl_matches m USING (match_id)
  GROUP BY b.batsman
  HAVING COUNT(DISTINCT b.match_id) > 28
     AND MAX(m.date) >= '2020-01-01'  -- still active
)
SELECT batsman, runs, in_boundaries,
       ROUND(in_boundaries * 100.0 / runs, 1) AS boundary_pct
FROM batting
ORDER BY in_boundaries * 1.0 / runs DESC, batsman
LIMIT 10;` },
  economy: { role: "bowler", lower: true, sql: `WITH bowling AS (
  SELECT b.bowler,
         SUM(CASE WHEN b.extra_type IN ('wides', 'noballs')
                  THEN 0 ELSE 1 END) AS balls,
         -- byes and leg byes are not the bowler's fault
         SUM(CASE WHEN b.extra_type IN
                       ('byes', 'legbyes', 'penalty')
                  THEN b.batsman_runs
                  ELSE b.total_runs END) AS conceded
  FROM ipl_ball b
  JOIN ipl_matches m USING (match_id)
  GROUP BY b.bowler
  HAVING MAX(m.date) >= '2020-01-01'  -- still active
)
SELECT bowler, balls, conceded,
       ROUND(conceded * 6.0 / balls, 2) AS economy
FROM bowling
WHERE balls >= 500
ORDER BY conceded * 1.0 / balls, bowler
LIMIT 10;` },
  wickets: { role: "bowler", lower: true, sql: `WITH bowling AS (
  SELECT b.bowler,
         SUM(CASE WHEN b.extra_type IN ('wides', 'noballs')
                  THEN 0 ELSE 1 END) AS balls,
         SUM(CASE WHEN b.dismissal_kind IN
                       ('caught', 'bowled', 'lbw', 'stumped',
                        'caught and bowled', 'hit wicket')
                  THEN 1 ELSE 0 END) AS wickets
  FROM ipl_ball b
  JOIN ipl_matches m USING (match_id)
  GROUP BY b.bowler
  HAVING MAX(m.date) >= '2020-01-01'  -- still active
)
SELECT bowler, balls, wickets,
       ROUND(balls * 1.0 / wickets, 1) AS balls_per_wicket
FROM bowling
WHERE balls >= 500
ORDER BY balls * 1.0 / wickets, bowler
LIMIT 10;` },
  allround: { role: "both", lower: true, sql: `WITH batting AS (
  SELECT b.batsman AS player,
         SUM(b.batsman_runs) * 100.0 / COUNT(*) AS strike_rate,
         MAX(m.date) AS last_batted
  FROM ipl_ball b
  JOIN ipl_matches m USING (match_id)
  WHERE b.extra_type <> 'wides'
  GROUP BY b.batsman
  HAVING COUNT(*) > 500
), bowling AS (
  SELECT b.bowler AS player,
         MAX(m.date) AS last_bowled,
         SUM(CASE WHEN b.extra_type IN ('wides', 'noballs')
                  THEN 0 ELSE 1 END) AS balls,
         SUM(CASE WHEN b.dismissal_kind IN
                       ('caught', 'bowled', 'lbw', 'stumped',
                        'caught and bowled', 'hit wicket')
                  THEN 1 ELSE 0 END) AS wickets
  FROM ipl_ball b
  JOIN ipl_matches m USING (match_id)
  GROUP BY b.bowler
), ranked AS (
  SELECT player, strike_rate,
         balls * 1.0 / wickets AS balls_per_wicket,
         RANK() OVER (ORDER BY strike_rate DESC) AS bat_rank,
         RANK() OVER (ORDER BY balls * 1.0 / wickets) AS bowl_rank
  FROM batting
  JOIN bowling USING (player)
  WHERE balls > 300
    AND (last_batted >= '2020-01-01'     -- still active
         OR last_bowled >= '2020-01-01')
)
SELECT player,
       ROUND(strike_rate, 1) AS strike_rate,
       ROUND(balls_per_wicket, 1) AS balls_per_wicket,
       bat_rank + bowl_rank AS rank_sum
FROM ranked
ORDER BY bat_rank + bowl_rank, bat_rank, player
LIMIT 10;` },
};

let list = "scorers";
let status = () => text.pick;
let resting = null;                            // who is lit while the mouse is elsewhere
let only = null;                               // the legend button that is on
let everyone = null;                           // all players of the list, lit after it has run
let light = null;                              // counts for whoever is lit right now
let ball = null;

function drawRule() { fixed.add("r1"); $("rule").textContent = text.rules[list]; }
function drawStatus() { fixed.add("status_idle"); $("status").textContent = status(); }

function drawReadout() {
  const page = lang === "de" ? GERMAN : ENGLISH;
  const number = (n) => n.toLocaleString(lang);
  const showing = only ? text.showing(only.textContent.trim(), number(Field.shown)) : "";
  let line = showing || page.readout_idle;
  if (ball) {
    const { what } = text;
    const extra = ball.extraType === "NA" ? "" : what.extra[ball.extraType] + (ball.extra > 1 ? ` (${ball.extra})` : "");
    const runs = extra && !ball.runs ? extra : what.runs(ball.runs) + (extra ? `, ${extra}` : "");
    line = text.ball({
      ...ball,
      date: new Date(ball.date + "T12:00").toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "long", year: "numeric" }),
      what: ball.kind === "NA" ? runs : what.out(ball.kind, ball.dismissed),
    });
  } else if (light) {
    const who = light.names.length > 1 ? text.everyone(light.names.length) : light.names[0];
    line = light.role === "both" ? text.both(who, number(light.faced), number(light.bowled))
      : light.role === "bowler" ? text.bowled(who, number(light.bowled))
      : text.faced(who, number(light.faced));
    if (showing) line += `. ${showing}`;
  }
  fixed.add("readout_idle");
  $("readout").textContent = line;
  $("caption").textContent = line;
  $("caption-bar").hidden = !(ball || light || only);
  document.querySelectorAll(".show-all").forEach((button) => { button.hidden = !(light || only); });
}

/* player = { names: [...], role: "batsman" | "bowler" | "both" } */
function lightUp(player) {
  const counts = player && Field.light(player.names, player.role);
  if (!counts) Field.clear();
  light = counts ? { ...player, ...counts } : null;
  drawReadout();
}

function drawTable({ columns, rows }, role, lower) {
  const table = $("table");
  const nameColumn = columns.findIndex((c) => ["batsman", "bowler", "player", "non_striker", "player_dismissed", "player_of_match"].includes(c));
  const last = columns.length - 1;
  const numeric = columns.map((_, c) => rows.length > 0 && rows.every((row) => row[c] === null || typeof row[c] === "number"));
  const decimals = columns.map((_, c) => numeric[c] ? Math.min(2, Math.max(0, ...rows.map((row) => (String(row[c]).split(".")[1] || "").length))) : 0);
  const bars = !lower && last > 0 && numeric[last] && rows.length > 1 && rows.every((row) => row[last] >= 0);
  const top = bars ? Math.max(...rows.map((row) => row[last])) || 1 : 1;

  const head = document.createElement("tr");
  columns.forEach((name, c) => {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = name;
    if (!numeric[c]) cell.className = "word";
    head.append(cell);
  });
  const roleOf = (c) => role || (columns[c] === "bowler" ? "bowler" : columns[c] === "player" ? "both" : "batsman");
  everyone = nameColumn >= 0 && rows.length && rows.length <= 50
    ? { names: [...new Set(rows.map((row) => row[nameColumn]))], role: roleOf(nameColumn) } : null;
  const body = rows.map((row) => {
    const line = document.createElement("tr");
    row.forEach((value, c) => {
      const cell = document.createElement(c === nameColumn ? "th" : "td");
      if (c === nameColumn) {
        cell.scope = "row";
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = value;
        button.setAttribute("aria-pressed", "false");
        const player = { names: [value], role: roleOf(c) };
        button.addEventListener("click", () => {
          const off = button.getAttribute("aria-pressed") === "true";
          pressPlayer(off ? null : value);
          resting = off ? everyone : player;
          lightUp(resting);
        });
        line.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") lightUp(player); });
        cell.append(button);
      } else {
        cell.textContent = value === null ? "NULL" : numeric[c] ? value.toFixed(decimals[c]) : value;
        if (!numeric[c]) cell.className = "word";
      }
      if (bars && c === last) { cell.className = "metric"; cell.style.setProperty("--w", (value / top * 100).toFixed(1)); }
      line.append(cell);
    });
    return line;
  });
  table.tHead.replaceChildren(head);
  table.tBodies[0].replaceChildren(...body);
  $("table-box").scrollTop = 0;
}
$("table").addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse" && light !== resting) lightUp(resting); });

function pressPlayer(name) {
  $("table").querySelectorAll("tbody button").forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === name)));
}

document.querySelectorAll(".show-all").forEach((button) => button.addEventListener("click", () => {
  pressPlayer(null);
  pressOutcome(null);
  resting = null;
  lightUp(null);
}));

/* ---------- SQLite ---------- */

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(src));
    document.head.append(script);
  });
}

/* One query runs at a time and at most one waits. A query that is still running
   after 15 seconds is stopped, or after one second once another one is waiting. */
const Database = {
  opening: null, live: false, worker: null, current: null, next: null,

  open() {
    if (!this.opening) {
      this.opening = location.protocol === "file:" ? this.openInPage() : this.openWorker();
      this.opening.then(() => { this.live = true; }, () => { this.opening = null; });
    }
    return this.opening;
  },

  openWorker() {
    return new Promise((resolve, reject) => {
      this.worker = new Worker("js/database.js");
      this.worker.onerror = reject;
      this.worker.onmessage = ({ data }) => {
        if (data.ready) return resolve((sql) => this.ask(sql));
        if (data.broken) return reject(new Error(data.broken));
        const { done, timer } = this.current;
        clearTimeout(timer);
        this.current = null;
        done(data);
        if (this.next) this.send();
      };
    });
  },

  ask(sql) {
    return new Promise((done) => {
      if (this.next) this.next.done({});
      this.next = { sql, done };
      if (!this.current) return this.send();
      clearTimeout(this.current.timer);
      this.current.timer = setTimeout(() => this.stop(), 1000);
    });
  },

  send() {
    this.current = this.next;
    this.next = null;
    this.current.timer = setTimeout(() => this.stop(), 15000);
    this.worker.postMessage(this.current.sql);
  },

  stop() {
    const { current, next } = this;
    this.worker.terminate();
    this.opening = this.current = this.next = null;
    this.live = false;
    current.done({ slow: true });
    if (next) this.open().then((query) => query(next.sql)).then(next.done, () => next.done({ failed: true }));
  },

  async openInPage() {
    await fieldData;
    await loadScript("js/sqlite.js");
    await loadScript("js/database.js");
    const query = await openIpl();
    return async (sql) => { try { return { result: query(sql) }; } catch (error) { return { error: error.message }; } };
  },
};

let turn = 0;
async function run(sql, role, lower) {
  const mine = ++turn;
  const say = (line, failed) => {
    status = line;
    $("status").classList.toggle("failed", Boolean(failed));
    drawStatus();
  };
  $("bench").setAttribute("aria-busy", "true");
  say(() => (Database.live ? text.running : text.loading));
  let answer;
  try {
    const query = await Database.open();
    if (mine === turn) say(() => text.running);
    answer = await query(sql);
  } catch {
    answer = { failed: true };
  }
  if (mine !== turn) return;
  $("bench").removeAttribute("aria-busy");
  const problem = answer.failed ? () => text.failed : answer.slow ? () => text.slow : answer.error ? () => text.error(answer.error) : null;
  const result = answer.result || { columns: [], rows: [] };
  drawTable(result, role, lower);
  $("result").classList.toggle("blank", !result.rows.length);     // never leave the previous answer standing
  resting = everyone;
  lightUp(resting);
  if (problem) return say(problem, true);
  if (!result.rows.length) return say(() => text.empty);
  const pick = Boolean($("table").querySelector("tbody button"));
  say(() => (result.capped ? text.capped(result.ms) : text.done(result.rows.length, result.ms)) + (pick ? " " + text.pick : ""));
}

$("questions").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  list = button.dataset.q;
  $("questions").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  $("sql").value = QUERIES[list].sql;
  paintSql();
  drawRule();
  run(QUERIES[list].sql, QUERIES[list].role, QUERIES[list].lower);
});

$("editor").addEventListener("submit", (event) => {
  event.preventDefault();
  const sql = $("sql").value;
  const known = Object.keys(QUERIES).find((key) => QUERIES[key].sql === sql);
  list = known || "own";
  $("questions").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.q === known)));
  drawRule();
  const { role, lower } = QUERIES[known] || {};
  run(sql, role, lower).then(() => {
    // On a narrow screen the result sits above the editor and out of sight.
    if (matchMedia("(max-width: 1000px)").matches) $("result").scrollIntoView();
  });
});

/* ---------- SQL colouring: a painted copy sits behind the text area ---------- */

const WORDS = /('(?:[^']|'')*'?)|(--[^\n]*)|\b(SELECT|FROM|WHERE|GROUP|ORDER|BY|HAVING|LIMIT|OFFSET|AS|AND|OR|NOT|IN|IS|NULL|LIKE|BETWEEN|CASE|WHEN|THEN|ELSE|END|WITH|JOIN|LEFT|RIGHT|INNER|OUTER|ON|USING|UNION|ALL|DISTINCT|DESC|ASC|OVER|PARTITION|SUM|COUNT|AVG|MIN|MAX|ROUND)\b|([&<>])/gi;
const SAFE = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const escape = (s) => s.replace(/[&<>]/g, (c) => SAFE[c]);

function paintSql() {
  $("paint").innerHTML = $("sql").value.replace(WORDS, (all, string, comment, word) =>
    string ? `<i>${escape(all)}</i>` : comment ? `<s>${escape(all)}</s>` : word ? `<b>${all}</b>` : SAFE[all]) + "\n";
  $("paint").scrollTop = $("sql").scrollTop;
  $("paint").scrollLeft = $("sql").scrollLeft;
}
$("sql").addEventListener("input", paintSql);
$("sql").addEventListener("scroll", paintSql);
$("sql").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); $("editor").requestSubmit(); }
});

/* ---------- Legend and copy button ---------- */

function pressOutcome(button) {
  only = button;
  $("legend").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  Field.only(button ? Number(button.dataset.outcome) : 0);
}

$("legend").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || !Field.ready) return;
  pressOutcome(button === only ? null : button);
  drawReadout();
});

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("mail").textContent);
    fixed.add("copy");
    $("copy").textContent = text.copied;
    setTimeout(() => { fixed.delete("copy"); $("copy").textContent = (lang === "de" ? GERMAN : ENGLISH).copy; }, 2000);
  } catch {
    getSelection().selectAllChildren($("mail"));
  }
});

/* ---------- Start ---------- */

const wanted = new URLSearchParams(location.search).get("lang") || store.get() || (navigator.language || "en").slice(0, 2);
setLanguage(wanted === "de" ? "de" : "en");
paintSql();

Field.onPoint = (next) => { ball = next; drawReadout(); };
/* The data is fetched when the project comes near, or when a query needs it. */
const fieldData = new Promise((resolve) => {
  new IntersectionObserver((entries, observer) => {
    if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); resolve(); }
  }, { rootMargin: "1200px" }).observe($("ipl"));
}).then(() => loadScript("data/ipl.js")).then(() => Field.start());

/* Swap the printed first list for one with buttons, so its players can be lit too. */
fieldData.then(() => {
  if (turn) return;
  const cells = (row) => [...row.cells].map((cell, i) => (i ? Number(cell.textContent) : cell.textContent));
  drawTable({
    columns: cells($("table").tHead.rows[0]).map((_, i) => $("table").tHead.rows[0].cells[i].textContent),
    rows: [...$("table").tBodies[0].rows].map(cells),
  }, "batsman");
}, () => { /* the PNG stays and the table stays readable */ });

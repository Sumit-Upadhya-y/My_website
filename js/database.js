/* Builds the two project tables in SQLite and answers queries.
   Runs as a web worker. When the page is opened straight from disk, where
   browsers refuse workers, app.js loads it into the page instead. */

const MAX_ROWS = 200;

async function openIpl() {
  const [SQL, data] = await Promise.all([initSqlJs(), unpackIpl()]);
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE ipl_matches (
      match_id INT PRIMARY KEY, city TEXT, date TEXT, player_of_match TEXT, venue TEXT, neutral_venue INT,
      team1 TEXT, team2 TEXT, toss_winner TEXT, toss_decision TEXT, winner TEXT, results TEXT,
      result_margin INT, eliminator TEXT, methods TEXT, umpire1 TEXT, umpire2 TEXT);
    CREATE TABLE ipl_ball (
      match_id INT, inning INT, overs INT, ball INT, batsman TEXT, non_striker TEXT, bowler TEXT,
      batsman_runs INT, extra_runs INT, total_runs INT, is_wicket INT, dismissal_kind TEXT,
      player_dismissed TEXT, fielder TEXT, extra_type TEXT, batting_team TEXT, bowling_team TEXT);
    BEGIN;`);

  const match = db.prepare(`INSERT INTO ipl_matches VALUES (${Array(17).fill("?").join()})`);
  // The CSV writes a missing value as NA or leaves it blank.
  for (const row of data.matches) match.run(row.map((value) => (value === "NA" || value === "" ? null : value)));
  match.free();

  const { players, teams, fielders, extras, kinds } = data;
  const insert = db.prepare(`INSERT INTO ipl_ball VALUES (${Array(17).fill("?").join()})`);
  let i = 0;
  data.innings.forEach((shape, m) => {
    const id = data.matches[m][0];
    for (let half = 0; half < 2; half++) {
      const [length, batting, bowling] = shape.slice(half * 3, half * 3 + 3);
      for (const end = i + length; i < end; i++) {
        const batsman = players[data.batsman[i]];
        const partner = players[data.non_striker[i]];
        insert.run([
          id, half + 1, data.overs[i], data.ball[i], batsman, partner, players[data.bowler[i]],
          data.runs[i], data.extra[i], data.runs[i] + data.extra[i], data.kind[i] ? 1 : 0, kinds[data.kind[i]],
          ["NA", batsman, partner][data.out[i]], fielders[data.fielder[i]], extras[data.extra_type[i]],
          teams[batting], teams[bowling],
        ]);
      }
    }
  });
  insert.free();
  db.run("COMMIT; PRAGMA query_only = ON;");

  return function query(sql) {
    const start = performance.now();
    let columns = [];
    const rows = [];
    let capped = false;
    for (const statement of db.iterateStatements(sql)) {
      while (statement.step()) {
        if (!columns.length) columns = statement.getColumnNames();
        if (rows.length === MAX_ROWS) { capped = true; break; }
        rows.push(statement.get());
      }
      if (!columns.length) columns = statement.getColumnNames();
      if (rows.length) break;
    }
    return { columns, rows, capped, ms: Math.max(1, Math.round(performance.now() - start)) };
  };
}

if (typeof importScripts === "function") {
  importScripts("sqlite.js", "../data/ipl.js", "pack.js");
  const ready = openIpl();
  ready.then(() => postMessage({ ready: true }), (error) => postMessage({ broken: String(error) }));
  onmessage = async ({ data: sql }) => {
    const query = await ready;
    try {
      postMessage({ result: query(sql) });
    } catch (error) {
      postMessage({ error: error.message });
    }
  };
}

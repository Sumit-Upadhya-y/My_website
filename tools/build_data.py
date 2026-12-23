#!/usr/bin/env python3
"""Pack the two IPL CSV files into the two files the website loads.

    python3 tools/build_data.py IPL_matches.csv IPL_Ball.csv

Writes
    data/ipl.js        every delivery, column by column, gzipped and base64 encoded
    assets/field.png   one pixel per delivery, shown until the canvas takes over

Needs Pillow for the picture. Everything else is the standard library.
The CSV files are in https://github.com/Sumit-Upadhya-y/SQL_PROJECT
"""
import base64
import csv
import gzip
import json
import struct
import sys
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

HALF = 134        # rows per innings: the longest one in the data is 134 balls
MIDDLE = 3        # empty rows between first and second innings
SEASON_GAP = 2    # empty columns between seasons

# Colours of the picture: outfield, dot ball, 1, 2 or 3, four, six, wicket.
# Keep in step with PALETTE in js/field.js.
PALETTE = ["0c3529", "154635", "246650", "86c9ad", "f2c94c", "ffffff", "ff4a5c"]


def read(path):
    with open(path, newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def outcome(ball):
    """1 dot, 2 single or extra, 3 two or three, 4 four, 5 six, 6 wicket."""
    runs, extra = int(ball["batsman_runs"]), int(ball["extra_runs"])
    if ball["is_wicket"] == "1":
        return 6
    if runs >= 6:
        return 5
    if runs >= 4:
        return 4
    if runs >= 2:
        return 3
    return 2 if runs or extra else 1


class Names:
    """Hands out a number for every distinct string."""

    def __init__(self, *first):
        self.index = {}
        for name in first:
            self(name)

    def __call__(self, name):
        return self.index.setdefault(name, len(self.index))

    def list(self):
        return list(self.index)


def main(matches_csv, balls_csv):
    matches = sorted(read(matches_csv), key=lambda m: (m["date"], int(m["match_id"])))
    by_match = {m["match_id"]: ([], []) for m in matches}
    for ball in read(balls_csv):
        by_match[ball["match_id"]][int(ball["inning"]) - 1].append(ball)

    players, teams = Names(), Names()
    fielders, extras, kinds = Names("NA"), Names("NA"), Names("NA")
    columns = {name: array("B") for name in ("overs", "ball", "runs", "extra", "extra_type", "kind", "out")}
    columns.update({name: array("H") for name in ("batsman", "non_striker", "bowler", "fielder")})
    innings, picture = [], []

    first_year = int(matches[0]["date"][:4])
    width = len(matches) + SEASON_GAP * (int(matches[-1]["date"][:4]) - first_year)

    for number, match in enumerate(matches):
        x = number + SEASON_GAP * (int(match["date"][:4]) - first_year)
        shape = []
        for half, balls in enumerate(by_match[match["match_id"]]):
            balls.sort(key=lambda b: (int(b["overs"]), int(b["ball"])))
            shape += [len(balls)]
            shape += [teams(balls[0]["batting_team"]), teams(balls[0]["bowling_team"])] if balls else [0, 0]
            for step, b in enumerate(balls):
                assert (b["dismissal_kind"] != "NA") == (b["is_wicket"] == "1")
                assert int(b["total_runs"]) == int(b["batsman_runs"]) + int(b["extra_runs"])
                out = 0
                if b["player_dismissed"] != "NA":
                    out = 1 if b["player_dismissed"] == b["batsman"] else 2
                    assert out == 1 or b["player_dismissed"] == b["non_striker"]
                columns["overs"].append(int(b["overs"]))
                columns["ball"].append(int(b["ball"]))
                columns["runs"].append(int(b["batsman_runs"]))
                columns["extra"].append(int(b["extra_runs"]))
                columns["extra_type"].append(extras(b.get("extras_type", b.get("extra_type"))))
                columns["kind"].append(kinds(b["dismissal_kind"]))
                columns["out"].append(out)
                columns["batsman"].append(players(b["batsman"]))
                columns["non_striker"].append(players(b["non_striker"]))
                columns["bowler"].append(players(b["bowler"]))
                columns["fielder"].append(fielders(b["fielder"]))
                y = HALF - 1 - step if half == 0 else HALF + MIDDLE + step
                picture.append((x, y, outcome(b)))
        innings.append(shape)

    if sys.byteorder == "big":
        for column in columns.values():
            column.byteswap()

    order = ["batsman", "non_striker", "bowler", "fielder", "overs", "ball", "runs", "extra", "extra_type", "kind", "out"]
    header = json.dumps({
        "rows": len(columns["ball"]),
        "columns": [[name, columns[name].itemsize] for name in order],
        "matchFields": list(matches[0]),
        "matches": [[int(v) if k in ("match_id", "neutral_venue") else v for k, v in m.items()] for m in matches],
        "innings": innings,
        "players": players.list(), "teams": teams.list(), "fielders": fielders.list(),
        "extras": extras.list(), "kinds": kinds.list(),
    }, separators=(",", ":"), ensure_ascii=False).encode()
    header += b" " * (-len(header) % 4)
    raw = struct.pack("<I", len(header)) + header + b"".join(columns[name].tobytes() for name in order)
    packed = base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "ipl.js").write_text(
        "/* 193,468 IPL deliveries, 2008 to 2020. Built by tools/build_data.py. */\n"
        f'self.IPL_PACK="{packed}";\n', encoding="ascii")

    from PIL import Image
    image = Image.new("P", (width, HALF * 2 + MIDDLE), 0)
    image.putpalette([int(c[i:i + 2], 16) for c in PALETTE for i in (0, 2, 4)])
    pixels = image.load()
    for x, y, colour in picture:
        pixels[x, y] = colour
    image.save(ROOT / "assets" / "field.png", bits=4, optimize=True)
    print(f"{len(columns['ball']):,} deliveries, {len(matches)} matches, picture {image.size[0]} x {image.size[1]}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])

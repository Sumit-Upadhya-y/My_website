# Portfolio of Sumit Upadhyay

Live at https://sumit-upadhya-y.github.io/My_website/ in English and [German](https://sumit-upadhya-y.github.io/My_website/?lang=de).

![The start of the page: a headline above a mosaic with one pixel for each of 193,468 cricket deliveries](assets/preview.png)

The page starts with who I am and where I have worked. The project after that is my IPL auction analysis: every pixel in the picture is one ball, every column one match, from 2008 to 2020. The six queries run in the browser on the full tables, and you can edit them. When a query returns players, their balls light up in the picture.

## Run it

Download the folder and open `index.html`. There is nothing to install or build. The page loads fonts, data and SQLite from its own folder and contacts no other server.

To publish it, push to `main` with GitHub Pages set to "Deploy from a branch", folder `/ (root)`.

## Files

```
index.html            page structure and all English text
styles.css            colours, type, layout, dark mode, print view
js/text.js            all German text, and the messages the scripts write
js/app.js             language switch, the six queries, SQL editor
js/field.js           the picture
js/database.js        builds the two tables in SQLite and answers queries
js/pack.js            unpacks data/ipl.js
js/sqlite.js          sql.js 1.17.0 (SQLite compiled to WebAssembly)
data/ipl.js           the deliveries and matches, compressed
assets/               the picture as an image, share image, icon
fonts/                Archivo and Sometype Mono
tools/build_data.py   makes data/ipl.js and assets/field.png from the CSV files
```

## Change something

English text is in `index.html`. An element with `data-t="sdu1"` has its German version under `sdu1` in `js/text.js`, so change both.

The email address is in `index.html` four times and the CV link twice. Search and replace.

A link that ends in `?lang=de` always opens in German. Without it the page follows the language of the visitor's browser.

If the data changes, rebuild it (needs Python with Pillow):

```bash
python3 tools/build_data.py IPL_matches.csv IPL_Ball.csv
```

## Data and queries

The CSV files are in [SQL_PROJECT](https://github.com/Sumit-Upadhya-y/SQL_PROJECT), together with the queries I wrote for the course project in 2024, in PostgreSQL. I revised them for this page:

- Only players who were still active in 2020 are listed.
- The wicket list counts lbw dismissals, which a typo (`Ibw`) had left out, and stumpings off wides.
- The batting average charges a dismissal to the player who was out. Before, a run-out at the other end counted against the batter on strike.
- Byes no longer count against the bowler.
- All-rounders are ranked on strike rate and balls per wicket together. Before, only the strike rate counted.
- Lists are sorted on exact values, not on rounded ones.

In `ipl_ball` a missing value is the text `NA`, as in the CSV file. In `ipl_matches` it is `NULL`.

The numbers in the Fitbit charts come from [the project workbooks](https://github.com/Sumit-Upadhya-y/Analyzing-Fitbit-Fitness-Tracker-Data-using-EXCEL). The job market project follows [Luke Barousse's SQL course](https://github.com/lukebarousse/SQL_Project_Data_Job_Analysis), and its data and final queries are his.

## Licences

My code is under the [MIT License](LICENSE). sql.js is also MIT (`js/sqlite.LICENSE.txt`). The fonts are under the SIL Open Font License (texts in `fonts/`).

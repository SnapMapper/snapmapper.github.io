# Excel dashboard: which chart for which data

A review of the Excel export's Dashboard sheet: for each kind of figure, the chart form that
fits the data best, under the limits of where the file is opened. The Dashboard follows these
choices; the code is `js/export-dashboard.js`.

## The limit that shapes everything

Exports are mostly opened from an iPad or iPhone: Files, Mail and Messages preview them with
Quick Look. Quick Look draws **no Excel chart objects and no pictures**, only cell fills,
borders and text in one colour per cell. It also misreads Excel's `[m]:ss` time format. So the
Dashboard draws its charts from **filled cells** on a grid of narrow columns, and writes times
as `m:ss` text. Native Excel charts of the same figures are on the Charts sheet for people
working in Excel or Numbers.

## Choices

| Figure | Dashboard (cells) | Charts sheet (Excel) | Why |
|---|---|---|---|
| Headline counts | Big-number tiles | none | Single numbers don't need a chart. |
| Durations (room time, LA dwell, fluoro…) | Table: cases, **median**, **middle half (IQR)**, mean ± SD, plus a **spread bar** (10th–90th percentile, IQR, median) | Room-time **histogram** (10-minute bins) | Procedure times are right-skewed (roughly lognormal); identical means can hide different spreads. Median and IQR describe them better; mean ± SD kept for comparison with the Sphere-360 dashboard. |
| Stages that add up to room time | One **stacked bar of mean stage times**, then a table of each stage with spread bars on a **shared scale** | Average time per stage | Means add up to the mean room time; medians don't. A shared scale shows which stage varies most. |
| Cases per month | **Stacked columns** by procedure type | Stacked columns | Change over time plus composition. |
| Room time trend | **Heat strip** of median room time per month under the columns (from 3 months; pale when fewer than 5 cases) | **Line** of median room time per month | A trend wants its own chart, never a second axis on the counts. |
| Room time by procedure type | Spread bars with median and n | Bars | Adds spread and sample size to a bare median. |
| Each case's stages | **Horizontal stacked bars**, one row per case, grouped by operator, oldest first, **latest 8 per operator** | Same, horizontal | Rows are cheap, so resolution is better across than up. In order within each operator shows drift and learning; a per-operator cap keeps low-volume operators visible. |
| Stage times by operator | **Heat table** of median minutes, shaded within each stage | Stacked bars (Sphere-360 style) | In a stacked bar only the first segment shares a baseline, so later segments are hard to compare (Cleveland & McGill). |
| Room time by operator | Spread bars, sorted by median, n shown, hidden under 5 cases | none | Comparing operators needs spread and sample size. Procedure mix can confound it. |
| Disease treated, sedation | One **100% stacked bar** each, % under each segment, "Not recorded" grey and last | Doughnut (familiar from Sphere-360) | Length is read more accurately than angle. |
| Cases by operator, site | Bars, **largest first** | Bars | Ranking is the question. |
| Cases by weekday | Bars, **calendar order** | Columns | The order is meaningful. |

Cell-drawing details: bars round with the largest-remainder method so a stack's segments add up
exactly; a single-colour bar's last cell is a lighter tint when the bar ends half way through
it; white cell edges separate bars and segments; heat tables use five steps of one hue with
white text on the two darkest.

## Sources

- Cleveland & McGill, graphical perception (position and length are read more accurately than
  angle or area): https://info3312.infosci.cornell.edu/ae/graphical-perception.html
- FT Visual Vocabulary (chart form by the job the data does):
  https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md
- Few, Bullet Graph Design Specification (linear bars with range bands):
  http://www.perceptualedge.com/articles/misc/Bullet_Graph_Design_Spec.pdf
- Weissgerber et al. 2015, *Beyond bar and line graphs* (show distributions, not only means):
  https://pmc.ncbi.nlm.nih.gov/articles/PMC4406565
- Strum et al. 2003, surgical procedure times are lognormal:
  https://asa2.silverchair.com/anesthesiology/article-pdf/98/1/232/406980/0000542-200301000-00035.pdf
- Operating-room times reported as median and IQR (BMJ Open Quality):
  https://bmjopenquality.bmj.com/content/11/3/e001957

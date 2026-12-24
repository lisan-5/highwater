<a name="top"></a>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.webp">
  <img alt="Highwater: an engraved cross-section of the Nilometer in Cairo, with the river rising inside it" src="docs/hero-light.webp" width="100%">
</picture>

<h3 align="center">How many workers do you really need?</h3>
<p align="center">Drop in a log file. Highwater measures how much your traffic remembers, simulates what could come next, and gives you a number.<br>Your file never leaves the browser.</p>

<br>

## The idea

From 758 to 790, the Nile's yearly low mark stayed below average **33 years in a row**. Shuffle the same 663 readings and the longest dry run is usually 8.

Rivers have memory. Harold Hurst showed in 1951 that this is why reservoirs must be bigger than chance suggests. In 1994, engineers found the same pattern in network traffic. Yet the usual formula for sizing servers, Erlang C, assumes traffic has no memory at all.

Below is the running total of the Nile's record, and then the same readings with their order forgotten. The gap between the marks is the storage you would need.

<img alt="The Nile's running total swings widely. Shuffled, it goes almost flat and needs 23% of the storage." src="docs/forget.gif" width="100%">

## The tool

A real week of NASA's web server, July 1995, sized as if each request were a five-second job. The water is work left waiting. Add workers and it drains.

<img alt="Raising the pool from 5 to 13 workers drains a queue of 41,609 jobs to 77." src="docs/tool.gif" width="100%">

| How you size it | Workers |
|:--|--:|
| Textbook, average traffic | 5 |
| Textbook, busiest hour | 12 |
| What that week needed | 11 |
| Enough for 9 in 10 simulated futures | about 19 |

At 5 workers, 76% of jobs wait more than a minute. Sizing for the busiest hour would have covered this week. The futures ask a harder question: is your busiest hour so far the worst one coming?

**It reads** access logs, any lines with a date and time, tables of time and count, and Prometheus range queries, gzipped or not.

## How it works

```mermaid
flowchart LR
  A[Your log] --> B[Counts per step]
  B --> C[Take out trend and<br>daily or weekly cycles]
  C --> D[Measure memory: H]
  D --> E[Simulated futures<br>with the same H]
  B --> F[Replay through<br>a pool of workers]
  E --> F
  F --> G[Workers you need]
```

- **Memory** comes from a local Whittle estimate with a 95% interval, drawn beside rescaled range, DFA and aggregated variance, and tested against shuffled copies.
- **Futures** use exact fractional Gaussian noise (Davies-Harte) to reorder your own surges on top of your own daily rhythm.
- **The pool** is a first come, first served simulation, searched for the smallest size that meets your target.
- **Everything runs in the tab**, in a background worker. The statistics, the FFT, the simulator and the engraving are written from scratch in TypeScript. React is the only runtime library.

## Why you can trust the number

- On traffic without memory, the simulator gives Erlang C's answer.
- The estimators recover a known H from synthetic noise.
- Property tests check that another worker never makes anyone wait longer, and that one worker fewer than recommended misses the target.
- The river's figures on the page are asserted against the record, so the story cannot drift from the data.

**Its limits:** one queue, identical workers, no autoscaling. A future is a plausible history, not a forecast. When H is near or above 1 the traffic is drifting, and any fixed size is a rough guide. The page says so when it happens.

## Run it

Node 22.12 or later.

```sh
npm install
npm run dev      # open the address it prints
npm run check    # types, lint, tests, build
```

Press <kbd>F</kbd> to make the river forget, <kbd>T</kbd> for night, <kbd>?</kbd> for the rest.

<details>
<summary><b>Sources</b></summary>
<br>

- Nile low marks, 622 to 1284: O. Toussoun, 1925, from the R package [longmemo](https://cran.r-project.org/package=longmemo) after J. Beran, 1994.
- H. E. Hurst, "Long-term storage capacity of reservoirs", 1951.
- W. Leland, M. Taqqu, W. Willinger, D. Wilson, "On the self-similar nature of Ethernet traffic", 1994.
- Bellcore trace and NASA log: [Internet Traffic Archive](https://ita.ee.lbl.gov/).
- N. Bronson and others, "Metastable failures in distributed systems", HotOS 2021.
- Today's river flow: [Open-Meteo](https://open-meteo.com/), GloFAS model, CC BY 4.0.

`scripts/build-data.mjs` rebuilds the shipped data from the raw downloads and checks its totals.

</details>

<br>

<h1 align="center">ዓባይ</h1>
<p align="center">Abay is the Ethiopian name of the Blue Nile. It is also my surname.<br><a href="https://www.ligator.tech">Lisanegebriel Abay</a>, Addis Ababa</p>

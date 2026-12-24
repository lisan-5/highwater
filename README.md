# Abay

Size your servers the way the Nile was sized.

Busy traffic comes in long runs, like high years on the Nile. Abay measures how much your traffic remembers (its Hurst exponent), then simulates how many workers it needs and compares that with the textbook formula, Erlang C. Drop in a log file; it is read in your browser and never uploaded.

Abay (ዓባይ) is the Ethiopian name of the Blue Nile, and my surname.

## What it does

- **Reads** access logs, any lines with a date and time, two-column tables of time and count, and Prometheus range queries. Gzip is fine.
- **Measures memory** with four estimators (rescaled range, DFA, aggregated variance, local Whittle) after removing trends and daily or weekly cycles, and checks the result against shuffled copies.
- **Sizes the pool** five ways: the textbook at average and at busiest-hour traffic, the record itself, the record with its memory shuffled away, and enough for 9 in 10 simulated futures that share its memory.
- **Shows a retry storm** that outlives its cause, and the load shedding that ends it.

## Run it

Node 22.12 or later.

```
npm install
npm run dev
npm run check    # types, lint, tests, build
```

`node scripts/shoot.mjs` takes screenshots of the built site in Chrome (light, dark, phone, reduced motion) into `qa/`.

## How it is checked

- The simulator gives Erlang C's answer on traffic without memory.
- The estimators recover a known H from synthetic noise, and the 95% interval covers it.
- Property tests: another worker never makes anyone wait longer, and the recommended size meets the target while one fewer does not.
- The figures printed on the page are asserted against the record.

## Limits

One queue, first come first served, identical workers, no autoscaling. A future is a plausible history, not a forecast. When H is near or above 1 the traffic is drifting, and any fixed size is a rough guide.

## Data

`scripts/build-data.mjs` builds the shipped files from raw downloads and checks their totals: Nile low marks 622 to 1284 (Toussoun 1925, from the R package longmemo), the Bellcore Ethernet trace of August 1989, and the NASA web server log of July 1995 (Internet Traffic Archive). Today's river flow comes from Open-Meteo (GloFAS, CC BY 4.0).

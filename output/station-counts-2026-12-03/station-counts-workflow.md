# Station counts workflow

Process [Metros](https://andrewzc.net/metros), [Light Rail](https://andrewzc.net/light-rail), then [Trams](https://andrewzc.net/trams).

1. Read the current Atlas entities for each list. Keep the key, display name, size, stored order, link, and city or progress fields. For trams, use the live Cities list to match visited cities by city name and country, and include systems already sized or recorded as seen, taken or done. Include Łódź with its confirmed count. Rank every entity, including country index entries and systems without counts.
2. Compute the baseline rank from the original values. Sort by descending positive integer `size`, then display name using English collation. Break exact name ties by key. Put records without a count after all sized systems. Rank 1 is the largest.
3. Check current station or stop counts. Prefer Wikipedia's [metro summary table](https://en.wikipedia.org/wiki/List_of_metro_systems) for metros and its [tram and light rail table](https://en.wikipedia.org/wiki/List_of_tram_and_light_rail_transit_systems) for the other two lists. Use the individual Wikipedia system article when the table covers a different operator, counts interchanges differently, or lags a verified opening. If Wikipedia has no comparable count, use the operator or a suitable mapped stop count and record that source. Record each source even if the value stays the same during review. Keep an existing count when the evidence covers a different set of lines and gives no comparable total. For Łódź use 482, confirmed by Andrew from Google Maps and OpenStreetMap. Tram figures may count opposite-direction stops separately.
4. Calculate final ranks in memory from the revised counts. Write `size` where a researched total changes and `order` for every entity. Apply the changes to the existing rows by key with guards against concurrent changes. Keep the page's visual sort and progress sections. Re-read all the rows and verify their sizes and consecutive ranks before recording a run as complete.
5. Save a dated Markdown table for each list in `station-counts/` and link it below. Include the old and new size, computed baseline and final ranks, signed movement, and sources for changed counts. In rank movement, a positive number means the system moved up.

## Running the local command

Copy `station-counts.mjs` to `andrewzc-v4/commands/` and run it from the `andrewzc-v4` checkout. It uses that checkout's MongoDB configuration and dependencies. For each run, prepare a JSON object keyed by entity key. Each reviewed entry should have a positive integer `size`, a `source` URL and an optional `note`.

```sh
node commands/station-counts.mjs metros --counts /path/to/metro-counts.json
node commands/station-counts.mjs metros --counts /path/to/metro-counts.json --apply --output /path/to/2027-01-07-metros.md
```

With a saved array of entities, pass `--snapshot /path/to/entities.json` for an offline preview. For a live run with `--apply`, the command saves a pre-write snapshot beside the report and verifies the database before creating the report.

## Runs

| Date | Metros | Light rail | Trams |
| --- | --- | --- | --- |
| 2026-12-03 | [Metro counts](station-counts/2026-12-03-metros.md) | [Light-rail counts](station-counts/2026-12-03-light-rail.md) | [Tram counts](station-counts/2026-12-03-trams.md) |

The January 2027 pass should check China’s year-end openings first, then run all three modes.

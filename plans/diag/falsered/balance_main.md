#### main: right words (false red = shown RED v==0; false unsure = yellow; wrong-or-unsure = either)
| variant | words | right % | false RED (v==0) | false unsure (yellow) | wrong or unsure | neg caught (red or yellow) % | neg caught RED % |
|---|---|---|---|---|---|---|---|
| old | 11779 | 97.05 | 334 | 13 | 347 | 99.06 | 98.85 |
| new | 11779 | 97.05 | 334 | 14 | 348 | 99.06 | 98.85 |
words turned right->yellow/red by the rule: 1 (ref==exp: 0, ref!=exp: 0, unknown: 1); new RED words: 0; red -> not red: 0
  - يونس وهود-0299-0 k=5 exp=يابرهيم ref=None -> U

#### main: 5b swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 2011 | 97.96 (97.61) | 97.96 (97.61) |
| P4 pairs | 1459 | 98.49 (98.22) | 98.49 (98.22) |
| P8-extra | 552 | 96.56 (96.01) | 96.56 (96.01) |

#### main: prefix swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 1530 | 94.18 (7.65) | 94.25 (7.71) |
| norm len >= 4 | 1393 | 93.75 (7.47) | 93.83 (7.54) |
| norm len 3 | 137 | 98.54 (9.49) | 98.54 (9.49) |
| first letter ي | 219 | 93.15 (6.85) | 93.15 (6.85) |
| first letter ت | 99 | 90.91 (8.08) | 90.91 (8.08) |
| first letter ن | 121 | 95.04 (3.31) | 95.04 (3.31) |
| first letter ا | 1091 | 94.59 (8.25) | 94.68 (8.34) |

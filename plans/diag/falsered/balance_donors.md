#### donors: right words (false red = shown RED v==0; false unsure = yellow; wrong-or-unsure = either)
| variant | words | right % | false RED (v==0) | false unsure (yellow) | wrong or unsure | neg caught (red or yellow) % | neg caught RED % |
|---|---|---|---|---|---|---|---|
| old | 15326 | 99.39 | 83 | 10 | 93 | 99.29 | 98.94 |
| new | 15326 | 99.41 | 82 | 9 | 91 | 99.29 | 98.94 |
words turned right->yellow/red by the rule: 0 (ref==exp: 0, ref!=exp: 0, unknown: 0); new RED words: 0; red -> not red: 1

#### donors: 5b swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 1515 | 96.96 (96.44) | 97.03 (96.50) |
| P4 pairs | 1021 | 97.06 (96.47) | 97.06 (96.47) |
| P8-extra | 494 | 96.76 (96.36) | 96.96 (96.56) |

#### donors: prefix swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 1282 | 94.15 (3.59) | 94.15 (3.59) |
| norm len >= 4 | 1152 | 93.92 (3.65) | 93.92 (3.65) |
| norm len 3 | 130 | 96.15 (3.08) | 96.15 (3.08) |
| first letter ي | 227 | 93.39 (1.76) | 93.39 (1.76) |
| first letter ت | 159 | 92.45 (6.29) | 92.45 (6.29) |
| first letter ن | 61 | 98.36 (1.64) | 98.36 (1.64) |
| first letter ا | 835 | 94.37 (3.71) | 94.37 (3.71) |

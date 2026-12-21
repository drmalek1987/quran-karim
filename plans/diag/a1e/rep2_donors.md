#### donors: right words (false red = shown RED v==0; false unsure = yellow; wrong-or-unsure = either)
| variant | words | right % | false RED (v==0) | false unsure (yellow) | wrong or unsure | neg caught (red or yellow) % | neg caught RED % |
|---|---|---|---|---|---|---|---|
| old | 15326 | 99.40 | 84 | 8 | 92 | 99.29 | 98.94 |
| new | 15326 | 99.39 | 84 | 10 | 94 | 99.29 | 98.94 |
words turned right->yellow/red by the rule: 2 (ref==exp: 2, ref!=exp: 0, unknown: 0); new RED words: 0; red -> not red: 0
  - dn-23a02a-753bf8f7 k=0 exp=تنفعها ref=تنفعها -> U
  - dn-abdf3a-233a510c k=16 exp=احل ref=احل -> U

#### donors: 5b swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 1515 | 96.96 (96.44) | 96.96 (96.44) |
| P4 pairs | 1021 | 97.06 (96.47) | 97.06 (96.47) |
| P8-extra | 494 | 96.76 (96.36) | 96.76 (96.36) |

#### donors: prefix swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 1282 | 2.50 (2.18) | 94.15 (3.59) |
| norm len >= 4 | 1152 | 2.52 (2.17) | 93.92 (3.65) |
| norm len 3 | 130 | 2.31 (2.31) | 96.15 (3.08) |
| first letter ي | 227 | 1.32 (0.88) | 93.39 (1.76) |
| first letter ت | 159 | 5.03 (4.40) | 92.45 (6.29) |
| first letter ن | 61 | 3.28 (1.64) | 98.36 (1.64) |
| first letter ا | 835 | 2.28 (2.16) | 94.37 (3.71) |
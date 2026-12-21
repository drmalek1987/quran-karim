#### main: right words (false red = shown RED v==0; false unsure = yellow; wrong-or-unsure = either)
| variant | words | right % | false RED (v==0) | false unsure (yellow) | wrong or unsure | neg caught (red or yellow) % | neg caught RED % |
|---|---|---|---|---|---|---|---|
| old | 11779 | 97.04 | 336 | 13 | 349 | 99.06 | 98.85 |
| new | 11779 | 97.01 | 336 | 16 | 352 | 99.06 | 98.85 |
words turned right->yellow/red by the rule: 3 (ref==exp: 2, ref!=exp: 1, unknown: 0); new RED words: 0; red -> not red: 0
  - يونس وهود-0368-0 k=5 exp=يرجع ref=يرجع -> U
  - Aug 14, 6.50 PM-0046-0 k=1 exp=امر ref=تمور -> U
  - يونس وهود-0163-0 k=0 exp=انظروا ref=انظروا -> U

#### main: 5b swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 2011 | 97.96 (97.61) | 97.96 (97.61) |
| P4 pairs | 1459 | 98.49 (98.22) | 98.49 (98.22) |
| P8-extra | 552 | 96.56 (96.01) | 96.56 (96.01) |

#### main: prefix swap items (% caught = red or yellow; red-only in brackets)
| group | n | old | new |
|---|---|---|---|
| ALL | 1530 | 5.69 (5.69) | 93.92 (7.32) |
| norm len >= 4 | 1393 | 5.53 (5.53) | 93.47 (7.11) |
| norm len 3 | 137 | 7.30 (7.30) | 98.54 (9.49) |
| first letter ي | 219 | 5.02 (5.02) | 93.15 (5.94) |
| first letter ت | 99 | 8.08 (8.08) | 91.92 (8.08) |
| first letter ن | 121 | 1.65 (1.65) | 95.04 (2.48) |
| first letter ا | 1091 | 6.05 (6.05) | 94.13 (8.07) |
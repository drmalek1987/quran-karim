#### main: standard bench
| variant | matcher | right words judged right % | false red % (wrong or unsure) | false red words | neg word caught % (wrong or unsure) |
|---|---|---|---|---|---|
| app | rLocal no CTC | 95.80 | 4.20 | 495 / 11779 | 99.58 |
| app | ctc_up | 97.04 | 2.96 | 349 / 11779 | 99.06 |
| app | ctc_up + unsure | 97.04 | 2.96 | 349 / 11779 | 99.06 |
| P | rLocal no CTC | 95.70 | 4.30 | 507 / 11779 | 99.58 |
| P | ctc_up | 96.92 | 3.08 | 363 / 11779 | 99.06 |
| P | ctc_up + unsure | 96.92 | 3.08 | 363 / 11779 | 99.06 |
| Pb | rLocal no CTC | 95.72 | 4.28 | 504 / 11779 | 99.58 |
| Pb | ctc_up | 96.95 | 3.05 | 359 / 11779 | 99.06 |
| Pb | ctc_up + unsure | 96.95 | 3.05 | 359 / 11779 | 99.06 |
| Pe | rLocal no CTC | 95.77 | 4.23 | 498 / 11779 | 99.58 |
| Pe | ctc_up | 97.01 | 2.99 | 352 / 11779 | 99.06 |
| Pe | ctc_up + unsure | 97.01 | 2.99 | 352 / 11779 | 99.06 |
| Pbe | rLocal no CTC | 95.78 | 4.22 | 497 / 11779 | 99.58 |
| Pbe | ctc_up | 97.02 | 2.98 | 351 / 11779 | 99.06 |
| Pbe | ctc_up + unsure | 97.02 | 2.98 | 351 / 11779 | 99.06 |

#### main: NEW false reds (word judged right by app, not right by variant; ctc_up + unsure)
P: 16 new false-red words (ref==exp: 9, ref!=exp (reader said another word): 4, unknown: 3)
  - Aug 14, 6.50 PM-0139-0 k=1 exp=ارينه ref=تركناها heard~['تركناها']
  - يونس وهود-0368-0 k=5 exp=يرجع ref=يرجع heard~['ترجع']
  - May 22, 8.27 PM-0006-0 k=0 exp=انزل ref=انزل heard~['نزل']
  - تهجد 3 ختام-0111-0 k=1 exp=ترضوا ref=الارض heard~['الأرض']
  - يونس وهود-0029-0 k=0 exp=اتنبون ref=اتنبيون heard~['تنبئون']
  - Aug 14, 6.50 PM-0046-0 k=1 exp=امر ref=تمور heard~['تمور']
  - Aug 14, 6.50 PM-0098-0 k=2 exp=الا ref=الا heard~[]
  - تهجد 3 ختام-0049-0 k=0 exp=يزكي ref=يزكي heard~['الزكى']
  - يونس وهود-0163-0 k=0 exp=انظروا ref=انظروا heard~['ينظر']
  - يونس وهود-0167-0 k=0 exp=يايها ref=None heard~['أيها']
  - ho-Abdullah-049013-DLIVING-5 k=14 exp=الله ref=None heard~['تله']
  - ho-Abdullah-049013-DLIVING-5 k=15 exp=اتقيكم ref=None heard~[]
  - rt-ok-109002-2000-DLIVING-20 k=0 exp=لا ref=لا heard~[]
  - rt-ok-109002-2000-DLIVING-20 k=1 exp=اعبد ref=اعبد heard~['تعبدون']
  - rt-ok-001005-1789-DLIVING-10 k=3 exp=نستعين ref=نستعين heard~['المستعين']
  - rt-ok-001005-1789-DLIVING-5 k=3 exp=نستعين ref=نستعين heard~['المستعين']
Pb: 12 new false-red words (ref==exp: 8, ref!=exp (reader said another word): 3, unknown: 1)
  - Aug 14, 6.50 PM-0139-0 k=1 exp=ارينه ref=تركناها heard~['تركناها']
  - يونس وهود-0368-0 k=5 exp=يرجع ref=يرجع heard~['ترجع']
  - تهجد 3 ختام-0111-0 k=1 exp=ترضوا ref=الارض heard~['الأرض']
  - يونس وهود-0029-0 k=0 exp=اتنبون ref=اتنبيون heard~['تنبئون']
  - Aug 14, 6.50 PM-0098-0 k=2 exp=الا ref=الا heard~[]
  - تهجد 3 ختام-0049-0 k=0 exp=يزكي ref=يزكي heard~['الزكى']
  - يونس وهود-0163-0 k=0 exp=انظروا ref=انظروا heard~['ينظر']
  - يونس وهود-0167-0 k=0 exp=يايها ref=None heard~['أيها']
  - rt-ok-109002-2000-DLIVING-20 k=0 exp=لا ref=لا heard~[]
  - rt-ok-109002-2000-DLIVING-20 k=1 exp=اعبد ref=اعبد heard~['تعبدون']
  - rt-ok-001005-1789-DLIVING-10 k=3 exp=نستعين ref=نستعين heard~['المستعين']
  - rt-ok-001005-1789-DLIVING-5 k=3 exp=نستعين ref=نستعين heard~['المستعين']
Pe: 3 new false-red words (ref==exp: 2, ref!=exp (reader said another word): 1, unknown: 0)
  - يونس وهود-0368-0 k=5 exp=يرجع ref=يرجع heard~['ترجع']
  - Aug 14, 6.50 PM-0046-0 k=1 exp=امر ref=تمور heard~['تمور']
  - يونس وهود-0163-0 k=0 exp=انظروا ref=انظروا heard~['ينظر']
Pbe: 2 new false-red words (ref==exp: 2, ref!=exp (reader said another word): 0, unknown: 0)
  - يونس وهود-0368-0 k=5 exp=يرجع ref=يرجع heard~['ترجع']
  - يونس وهود-0163-0 k=0 exp=انظروا ref=انظروا heard~['ينظر']

#### main: 5b swap items (accepted by loose rSame; % caught)
| group | n | app rLocal | app ctc_up | P rLocal | P ctc_up | Pb rLocal | Pb ctc_up | Pe rLocal | Pe ctc_up | Pbe rLocal | Pbe ctc_up |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ALL | 2011 | 98.91 | 97.96 | 98.91 | 97.96 | 98.91 | 97.96 | 98.91 | 97.96 | 98.91 | 97.96 |
| P4 pairs | 1459 | 99.25 | 98.49 | 99.25 | 98.49 | 99.25 | 98.49 | 99.25 | 98.49 | 99.25 | 98.49 |
| P8-extra | 552 | 98.01 | 96.56 | 98.01 | 96.56 | 98.01 | 96.56 | 98.01 | 96.56 | 98.01 | 96.56 |

#### main: prefix swap items (% caught)
| group | n | app rLocal | app ctc_up | P rLocal | P ctc_up | Pb rLocal | Pb ctc_up | Pe rLocal | Pe ctc_up | Pbe rLocal | Pbe ctc_up |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ALL | 1530 | 5.88 | 5.69 | 96.60 | 96.08 | 88.10 | 87.58 | 95.23 | 94.71 | 86.80 | 86.27 |
| norm len >= 4 | 1393 | 5.74 | 5.53 | 96.34 | 95.76 | 96.05 | 95.48 | 94.90 | 94.33 | 94.62 | 94.04 |
| norm len 3 | 137 | 7.30 | 7.30 | 99.27 | 99.27 | 7.30 | 7.30 | 98.54 | 98.54 | 7.30 | 7.30 |
| first letter ي | 219 | 5.48 | 5.02 | 96.35 | 95.89 | 82.65 | 82.19 | 94.06 | 93.61 | 80.37 | 79.91 |
| first letter ت | 99 | 9.09 | 8.08 | 98.99 | 93.94 | 94.95 | 89.90 | 96.97 | 91.92 | 92.93 | 87.88 |
| first letter ن | 121 | 1.65 | 1.65 | 94.21 | 94.21 | 80.17 | 80.17 | 95.04 | 95.04 | 80.99 | 80.99 |
| first letter ا | 1091 | 6.14 | 6.05 | 96.70 | 96.52 | 89.46 | 89.28 | 95.33 | 95.14 | 88.18 | 87.99 |
| set ho_noisy10 | 298 | 7.38 | 7.38 | 97.65 | 97.32 | 90.27 | 89.93 | 96.98 | 96.64 | 89.60 | 89.26 |
| set ho_noisy20 | 280 | 3.21 | 3.21 | 98.93 | 98.93 | 92.50 | 92.50 | 98.21 | 98.21 | 92.14 | 92.14 |
| set ho_noisy5 | 277 | 11.91 | 11.91 | 96.03 | 95.67 | 85.92 | 85.56 | 94.95 | 94.58 | 84.84 | 84.48 |
| set ho_reciters | 165 | 0.00 | 0.00 | 99.39 | 98.79 | 91.52 | 90.91 | 96.36 | 95.76 | 88.48 | 87.88 |
| set ho_retasy | 130 | 5.38 | 5.38 | 100.00 | 100.00 | 95.38 | 95.38 | 99.23 | 99.23 | 94.62 | 94.62 |
| set test_L1 | 89 | 4.49 | 3.37 | 97.75 | 96.63 | 84.27 | 83.15 | 97.75 | 96.63 | 84.27 | 83.15 |
| set test_L2 | 163 | 4.91 | 3.68 | 93.25 | 91.41 | 82.82 | 80.98 | 91.41 | 89.57 | 80.98 | 79.14 |
| set test_L3 | 128 | 5.47 | 5.47 | 86.72 | 85.94 | 75.78 | 75.00 | 82.81 | 82.03 | 71.88 | 71.09 |
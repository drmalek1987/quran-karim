#### donors: standard bench
| variant | matcher | right words judged right % | false red % (wrong or unsure) | false red words | neg word caught % (wrong or unsure) |
|---|---|---|---|---|---|
| app | rLocal no CTC | 97.60 | 2.40 | 368 / 15326 | 99.91 |
| app | ctc_up | 99.40 | 0.60 | 92 / 15326 | 99.29 |
| app | ctc_up + unsure | 99.40 | 0.60 | 92 / 15326 | 99.29 |
| P | rLocal no CTC | 97.54 | 2.46 | 377 / 15326 | 99.91 |
| P | ctc_up | 99.34 | 0.66 | 101 / 15326 | 99.29 |
| P | ctc_up + unsure | 99.34 | 0.66 | 101 / 15326 | 99.29 |
| Pb | rLocal no CTC | 97.55 | 2.45 | 376 / 15326 | 99.91 |
| Pb | ctc_up | 99.35 | 0.65 | 100 / 15326 | 99.29 |
| Pb | ctc_up + unsure | 99.35 | 0.65 | 100 / 15326 | 99.29 |
| Pe | rLocal no CTC | 97.59 | 2.41 | 370 / 15326 | 99.91 |
| Pe | ctc_up | 99.39 | 0.61 | 94 / 15326 | 99.29 |
| Pe | ctc_up + unsure | 99.39 | 0.61 | 94 / 15326 | 99.29 |
| Pbe | rLocal no CTC | 97.59 | 2.41 | 369 / 15326 | 99.91 |
| Pbe | ctc_up | 99.39 | 0.61 | 93 / 15326 | 99.29 |
| Pbe | ctc_up + unsure | 99.39 | 0.61 | 93 / 15326 | 99.29 |

#### donors: NEW false reds (word judged right by app, not right by variant; ctc_up + unsure)
P: 9 new false-red words (ref==exp: 9, ref!=exp (reader said another word): 0, unknown: 0)
  - dn-23a02a-753bf8f7 k=0 exp=تنفعها ref=تنفعها heard~['ينفعها']
  - dn-23a02a-7ba25eed k=1 exp=تيمموا ref=تيمموا heard~['يتيمموا']
  - dn-abdf3a-6447c3ba k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-8eef9cce k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-9919f126 k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-c6f0354c k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-a1735757 k=0 exp=احصينه ref=احصينه heard~['نصيناه']
  - dn-abdf3a-17dd0221 k=12 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-233a510c k=16 exp=احل ref=احل heard~['يحل']
Pb: 8 new false-red words (ref==exp: 8, ref!=exp (reader said another word): 0, unknown: 0)
  - dn-23a02a-753bf8f7 k=0 exp=تنفعها ref=تنفعها heard~['ينفعها']
  - dn-23a02a-7ba25eed k=1 exp=تيمموا ref=تيمموا heard~['يتيمموا']
  - dn-abdf3a-6447c3ba k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-8eef9cce k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-9919f126 k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-c6f0354c k=0 exp=يايها ref=يايها heard~['أيها']
  - dn-abdf3a-a1735757 k=0 exp=احصينه ref=احصينه heard~['نصيناه']
  - dn-abdf3a-17dd0221 k=12 exp=يايها ref=يايها heard~['أيها']
Pe: 2 new false-red words (ref==exp: 2, ref!=exp (reader said another word): 0, unknown: 0)
  - dn-23a02a-753bf8f7 k=0 exp=تنفعها ref=تنفعها heard~['ينفعها']
  - dn-abdf3a-233a510c k=16 exp=احل ref=احل heard~['يحل']
Pbe: 1 new false-red words (ref==exp: 1, ref!=exp (reader said another word): 0, unknown: 0)
  - dn-23a02a-753bf8f7 k=0 exp=تنفعها ref=تنفعها heard~['ينفعها']

#### donors: 5b swap items (accepted by loose rSame; % caught)
| group | n | app rLocal | app ctc_up | P rLocal | P ctc_up | Pb rLocal | Pb ctc_up | Pe rLocal | Pe ctc_up | Pbe rLocal | Pbe ctc_up |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ALL | 1515 | 98.55 | 96.96 | 98.55 | 96.96 | 98.55 | 96.96 | 98.55 | 96.96 | 98.55 | 96.96 |
| P4 pairs | 1021 | 98.53 | 97.06 | 98.53 | 97.06 | 98.53 | 97.06 | 98.53 | 97.06 | 98.53 | 97.06 |
| P8-extra | 494 | 98.58 | 96.76 | 98.58 | 96.76 | 98.58 | 96.76 | 98.58 | 96.76 | 98.58 | 96.76 |

#### donors: prefix swap items (% caught)
| group | n | app rLocal | app ctc_up | P rLocal | P ctc_up | Pb rLocal | Pb ctc_up | Pe rLocal | Pe ctc_up | Pbe rLocal | Pbe ctc_up |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ALL | 1282 | 2.96 | 2.50 | 97.97 | 97.35 | 88.14 | 87.52 | 95.94 | 95.32 | 86.19 | 85.57 |
| norm len >= 4 | 1152 | 2.95 | 2.52 | 98.00 | 97.40 | 97.74 | 97.14 | 95.83 | 95.23 | 95.57 | 94.97 |
| norm len 3 | 130 | 3.08 | 2.31 | 97.69 | 96.92 | 3.08 | 2.31 | 96.92 | 96.15 | 3.08 | 2.31 |
| first letter ي | 227 | 2.64 | 1.32 | 98.24 | 96.92 | 93.83 | 92.51 | 96.48 | 95.15 | 92.07 | 90.75 |
| first letter ت | 159 | 6.29 | 5.03 | 97.48 | 95.60 | 90.57 | 88.68 | 94.97 | 93.08 | 88.05 | 86.16 |
| first letter ن | 61 | 4.92 | 3.28 | 100.00 | 98.36 | 77.05 | 75.41 | 100.00 | 98.36 | 77.05 | 75.41 |
| first letter ا | 835 | 2.28 | 2.28 | 97.84 | 97.72 | 86.95 | 86.83 | 95.69 | 95.57 | 84.91 | 84.79 |
| set donors | 1282 | 2.96 | 2.50 | 97.97 | 97.35 | 88.14 | 87.52 | 95.94 | 95.32 | 86.19 | 85.57 |
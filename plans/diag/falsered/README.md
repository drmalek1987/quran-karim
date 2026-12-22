# False reds: right words shown red (5.56)
Found with Dayban's recitation at 2X (dayb.py + judge.js) and an on-device diagnostic log. Notes on private recordings are not in this repo.

| # | cause | fix |
|---|---|---|
| 1 | A ص printed with the small seen (2:245, 7:69, 52:37) is read with س; the model writes س and the pair rule ص/س made it red, with no CTC rescue | `R_SAD` tag in rSkelP / rSim. The skeletons of the other 77,426 words are unchanged. 88:22 has no such mark and stays ص only |
| 2 | «أو» (280 of 297 such words): rSkel leaves no letters, so it never matched and only the CTC check on a final saved it | the whole word is compared when the skeleton is empty |
| 3 | A page, place or test that ends on a partial committed its reds before the CTC check | they are pending until the final of the same piece (recPendAdd / View / Settle, 20 s); hifzTestDone waits for it, 3 s at most. No final = red, as before |
| 3b | A session that ended without its final left `recite.skip` set (also in 5.54 / 5.55): the first piece of the next session was ignored | reset when the mic starts (reciteToggle) |
| 4 | The model runs two words together or drops a short one in fast reading | training, not judging rules |

Dayban 2X, 1,544 right words, before CTC: 36 not green -> 33 (fix 1) -> 23 (fixes 1 + 2).

## Balance against 5.55 (final verdicts, CTC on; prefix_eval2.py; balance_main.md, balance_donors.md)
| | main (11,779 words) | donors (15,326 words) |
|---|---|---|
| false red | 334 -> 334 | 83 -> 82 |
| yellow on right words | 13 -> 14 | 10 -> 9 |
| random swaps caught | 99.06 % same | 99.29 % same |
| pair swaps caught | 97.96 % same | 96.96 -> 97.03 % |
| prefix swaps caught | 94.18 -> 94.25 % | 94.15 % same |

rSim was then reordered for speed: 0 differences in 162,940 comparisons (eq.js), judging not slower (spd.js).
Fix 3 has no bench: the bench judges finals only and has no page turns. Tests: recite_sim Q.

## Strict and lenient modes (owner's decision)
Strict: hifz tests, talqin, the majlis. Lenient: «المراجعة» and the majlis review (hzFreeJump / htv.free): a pair swap that CTC reads right is YELLOW
instead of red. A prefix swap (ي/ت/ن/أ) is yellow in every mode. Normal mic reading (rdHear, rdSame) uses none of these rules. Test: recite_sim R.
Yellow and not green, because CTC also reads real swaps right: 13.0 / 19.1 % of pair swaps, 14.6 / 21.6 % of prefix swaps (main / donors), against
5 of 5 and 5 of 6 flags on right words (swap_ctc_eval.py, swap_ctc_report.py).

## Second listen, measured and parked (second_listen.py)
A window of 4 s or more around every final red decoded again. A = its text has the word, B = CTC reads it there.
| | final reds | A | B | A and B |
|---|---|---|---|---|
| right words | 83 | 6 | 13 | 5 (6 %) |
| wrong words (random swaps) | 1,103 | 1 | 5 | 0 |

Safe, but it clears too little for one more decode per red word. Not tested: omitted words, near swaps; 337 clips were left out.

## Not covered yet
htv endNow in the words test (A1-c); the first word can be cut when the reader starts as the mic opens.

## Diagnostic log
`DEBUGGABLE=1 DIAG=1 APK_SUFFIX=-diagN build-win.py`: test builds only (android/src-diag). tools/qa/diag_pull.py and diag_reds.py read it into
plans/owner-diag/ (git-ignored). A normal build has neither the class nor the page script, only an inactive hook (NvAsr.tap = null).

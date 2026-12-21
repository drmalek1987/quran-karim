# 5.55 A1-e - prefix swap rule (يعلمون / تعلمون, نعلم / أعلم, تقولون / يقولون)

Experiment only: web/, android/, tools/qa/ and the bench defaults are untouched. Code: `tools/asr/eval/swap/` (`prefix_rule.py` Python twin, `rlocal_spans_prefix.js` JS twin that loads web/app.js read-only, `prefix_eval.py` = swap_eval.py copy, `prefix_report.py`, `prefix_parity.py`, `prefix_run.sh`). Raw records: `main.json` (1906 clips / 11,779 words, model v5 phone pipeline, the 5b rows) and `donors.json` (1132 clips / 15,326 words, `a1a/n2_runs/donors_N0_0`). Tables with every column: `rep_main.md`, `rep_donors.md`; everything machine-readable: `result.json`. Baseline = today's app (strict P8, pair-swap reds never rescued). CPU: 2 workers.

## Variants (all return rSim 2 = red, never rescued by CTC, like the 5b rule)
| name | rule on the norm()'d words h, e |
|---|---|
| P | both start with a letter of {ي ت ن ا}, first letters differ, rests h[1:], e[1:] same by rSame on their skeletons (the rule as specified) |
| P-b | P, only when both words have >= 4 letters |
| **P-e** | both start with a letter of the set, first letters differ, rest SKELETONS EQUAL, and not a dropped / added first letter (norm(h) == norm(e)[1:] or the reverse) |
| P-be | P-e, only when both have >= 4 letters |

P-e is the added refinement: P and P-b caused most of their new false reds through two things that are not swaps, a dropped first letter (ASR writes `أيها` for `يايها`, `نزل` for `انزل`) and a tolerant rest (`المستعين` for `نستعين`, `الزكى` for `يزكي`).

## 1. Right words, false reds (wrong or unsure, ctc_up + unsure as the app does it)
| set | variant | right % | false red words | vs app |
|---|---|---|---|---|
| main 11,779 | app | 97.04 | 349 | - |
| main | P | 96.92 | 363 | +14 |
| main | P-b | 96.95 | 359 | +10 |
| main | **P-e** | 97.01 | 352 | +3 |
| main | P-be | 97.02 | 351 | +2 |
| donors 15,326 | app | 99.40 | 92 | - |
| donors | P | 99.34 | 101 | +9 |
| donors | P-b | 99.35 | 100 | +8 |
| donors | **P-e** | 99.39 | 94 | +2 |
| donors | P-be | 99.39 | 93 | +1 |

(rLocal-only numbers move the same way: main 495 -> 508 / 505 / 496 / 496.) "unsure" adds nothing: identical to ctc_up, as in 5b.

### Every new false red (word, clip, cause)
Those with ref != exp are not false reds: the reader said another word (the bench still counts them, the matcher is right to flag them).
| clip | word (exp) | heard | cause | in P | P-b | P-e | P-be |
|---|---|---|---|---|---|---|---|
| Aug 14, 6.50 PM-0139-0 k1 | ارينه | تركناها | reader said another word (ref=تركناها) | x | x | | |
| يونس وهود-0368-0 k5 | يرجع | ترجع | model slip ي->ت | x | x | x | x |
| May 22, 8.27 PM-0006-0 k0 | انزل | نزل | model slip, first letter dropped (shift) | x | | | |
| تهجد 3 ختام-0111-0 k1 | ترضوا | الأرض | reader said another word | x | x | | |
| يونس وهود-0029-0 k0 | اتنبون | تنبئون | model slip, alef dropped (tolerant rest) | x | x | | |
| Aug 14, 6.50 PM-0046-0 k1 | امر | تمور | reader said another word (ref=تمور) | x | | x | |
| Aug 14, 6.50 PM-0098-0 k1,k2 | اتبع, الا | يتبعون | reader said another word; k2 = alignment cascade | x | x | | |
| تهجد 3 ختام-0049-0 k0 | يزكي | الزكى | model slip (tolerant rest) | x | x | | |
| يونس وهود-0163-0 k0 | انظروا | ينظر | model slip ا->ي | x | x | x | x |
| يونس وهود-0167-0 k0 | يايها | أيها | ASR drops the opening يا (shift) | x | x | | |
| ho-Abdullah-049013-DLIVING-5 k14,k15 | الله, اتقيكم | تله | noisy 5 dB + cascade | x | | | |
| rt-ok-109002-2000-DLIVING-20 k0,k1 | لا, اعبد | أكتوب / تعبدون | noisy 20 dB + cascade | x | x | | |
| rt-ok-001005-1789-DLIVING-5 and -10 k3 | نستعين | المستعين | model slip (tolerant rest) | x | x | | |
| donors 23a02a-753bf8f7 k0 | تنفعها | ينفعها | model slip (or a reading variant, unverified) | x | x | x | x |
| donors 23a02a-7ba25eed k1 | تيمموا | يتيمموا | model slip (tolerant rest) | x | x | | |
| donors abdf3a x5 (6447c3ba, 8eef9cce, 9919f126, c6f0354c, 17dd0221) | يايها | أيها | ASR drops the opening يا (shift) | x | x | | |
| donors abdf3a-a1735757 k0 | احصينه | نصيناه | model slip (tolerant rest) | x | x | | |
| donors abdf3a-233a510c k16 | احل | يحل | model slip ا->ي, 3 letters | x | | x | |

Spelling conventions: none from the text itself. Uthmani (quran-data.js) vs simple spelling at every word position (77,428 words, 0 ayat with a different word count): P and P-e fire 0 times, because Uthmani `ءامنوا` starts with ء (outside the set) and `يَٰٓأَيُّهَا` / `ٱ...` normalise to the same first letter. The only spelling-like case is the ASR writing `أيها` for the opening `يا أيها` (the shift cases, the biggest group: 6 words), which P-e excludes. Hamza/wasl alef at the start is NOT a problem once shifts are excluded.

## 2. Catch
Standard p1b negatives (random Quran word): unchanged for every variant (main 99.06, donors 99.29 with ctc_up; rLocal 99.58 / 99.91).
5b swap items (accepted-by-loose pair swaps): unchanged, ctc_up 97.96 main / 96.96 donors (rLocal 98.91 / 98.55) for all variants.

New «prefix swap items» (test clips, first letter of a >= 3 letter word replaced by another of the set, 3 per clip, seed 9, baseline accepts; units mapped for the CTC rescue; % caught, ctc_up + unsure = ctc_up here):
| set | n | app | P | P-b | **P-e** | P-be |
|---|---|---|---|---|---|---|
| main ALL (rLocal / ctc_up) | 1530 | 5.88 / 5.69 | 96.60 / 96.08 | 88.10 / 87.58 | 95.23 / 94.71 | 86.80 / 86.27 |
| main, 4+ letters | 1393 | 5.74 / 5.53 | 96.34 / 95.76 | 96.05 / 95.48 | 94.90 / 94.33 | 94.62 / 94.04 |
| main, 3 letters | 137 | 7.30 / 7.30 | 99.27 / 99.27 | 7.30 / 7.30 | 98.54 / 98.54 | 7.30 / 7.30 |
| donors ALL | 1282 | 2.96 / 2.50 | 97.97 / 97.35 | 88.14 / 87.52 | 95.94 / 95.32 | 86.19 / 85.57 |
| donors, 4+ letters | 1152 | 2.95 / 2.52 | 98.00 / 97.40 | 97.74 / 97.14 | 95.83 / 95.23 | 95.57 / 94.97 |
| donors, 3 letters | 130 | 3.08 / 2.31 | 97.69 / 96.92 | 3.08 / 2.31 | 96.92 / 96.15 | 3.08 / 2.31 |

By first letter (main, ctc_up, P-e): ي 93.6, ت 91.9, ن 95.0, ا 95.1 (app 5.0 / 8.1 / 1.7 / 6.1). Weakest sets: test_L3 82.0, test_L2 89.6 (the other sets 94-99). P-b's 3-letter words are simply not covered (7% caught), which is where P-be loses 8-10 points against P-e. The P-e loss against P (1.4-2.0 pt) is spelling noise in the tolerant-vs-equal rest (ASR spelling of the rest differs by more than a vowel letter).

## 3. Speed
Per call O(1) extra: tag strip + one more skeleton compare only when both words start with a set letter and the first letters differ (the DP is unchanged, O(mn)). rSim micro-bench on 30k pairs: app 1.86 us, P 2.4 us, P-e 2.6 us per call. rLocal over all 1906 clips (node, whole process incl. ~0.15 s startup): app 0.53 s, P 0.59 s, P-e 0.61 s, i.e. about +20 % of rLocal time, ~0.04 ms per clip. Nothing to feel.

## 4. Parity
`prefix_parity.py`: JS twin == Python twin on 30,000 raw word pairs (first-letter swaps, inserted / dropped first letter, hamza variants, random pairs, one-letter pair swaps), 0 mismatches for app / P / P-b / P-e / P-be (`parity.json`; verdict-2 counts 110 / 4152 / 3967 / 3630 / 3480). The JS twin runs the REAL rLocal / rSim of web/app.js (grabbed read-only), so the bench numbers above are the app code path.

## Recommendation
Ship **P-e** (not P, not P-b). It lifts prefix-swap catch from ~3-6 % to ~95 % (>= 4 letters ~94-96 %) with a false-red cost of +3 words main (one of them a real reader substitution) and +2 donors, i.e. 4 model-slip words in 27,105 (0.015 pt): a ي/ت/ا slip by the ASR that the rule is designed to treat as an error (`ترجع` for يرجع, `ينظر` for انظروا, `ينفعها`, `يحل`). The balance rule "false reds must not rise" cannot be met strictly by any variant (the ASR really does slip on these letters); P-be is +2 / +1 words and catches only 86 % because it skips 3-letter words, P-e adds +1 word (both sets) for +8-10 pts of catch. P and P-b are rejected: +14 / +9 words, mostly dropped-first-letter and tolerant-rest cases that are not swaps. CTC does not help (reds stay un-rescued by design; a rescuable variant was tried first and gave back 13-20 pts of catch for only ~8 words fewer false reds, so it was dropped).
Not measured: real learner audio with true ي/ت confusions (the swap items change the expected word, not the audio), the Java side of the rescue (the bench uses the same forced alignment as the 5b run).

## Proposed change for web/app.js (NOT applied; tested exactly as P-e in `rlocal_spans_prefix.js`)
```diff
--- a/web/app.js
+++ b/web/app.js
@@ near rSkel (line ~2925)
   function rSkel(w) { return norm(w).replace(/[اءؤئوي]/g, ""); }
+  // 5.55 A1-e: prefix swap. rSkelP = rSkel + (only when the word starts with ي ت ن ا) the norm word between two private
+  // chars, so rSim can see the first letter that the skeleton strip throws away. Used ONLY for heard / expected words that
+  // go into rLocal / rAlign (not for QF / quranLocate, which index plain skeletons). rSim strips the marker again.
+  var R_PS = "يتنا", R_PM = /\uE000[^\uE001]*\uE001/g;
+  function rSkelP(w) { var n = norm(w), s = n.replace(/[اءؤئوي]/g, ""); return n && R_PS.indexOf(n.charAt(0)) >= 0 ? s + "\uE000" + n + "\uE001" : s; }
+  function rPN(x) { var i = x.indexOf("\uE000"); return i < 0 || x.charAt(x.length - 1) !== "\uE001" || x.indexOf("\uE000", i + 1) >= 0 ? null : x.slice(i + 1, -1); }   // null for plain words and two joined heard words
@@ rSim (line ~2931)
-  function rSim(a, b) {
+  function rSim0(a, b) {
     ...body unchanged...
   }
-  function rSame(a, b) { return rSim(a, b) === 1; }
+  // same word by rSim0, but ي/ت/ن/ا + the same rest is another word (يعلمون / تعلمون, نعلم / أعلم): 2 = red, never rescued by CTC
+  // (rLocal marks it sw). Not when one word is the other without its first letter (ASR: «أيها» for «يايها»).
+  function rSim(a, b) {
+    var na = rPN(a), nb = rPN(b); a = a.replace(R_PM, ""); b = b.replace(R_PM, "");
+    var r = rSim0(a, b); if (r !== 1 || na === null || nb === null || na.charAt(0) === nb.charAt(0)) return r;
+    if (na === nb.slice(1) || nb === na.slice(1)) return r;
+    var ra = rSkel(na.slice(1)), rb = rSkel(nb.slice(1));
+    return ra && ra === rb ? 2 : r;
+  }
+  function rSame(a, b) { return rSim(a, b) === 1; }
@@ call sites that feed rLocal / rAlign: rSkel -> rSkelP
 3213  E.push(rSkel(w))  -> E.push(rSkelP(w))
 3217  E.push(rSkel(w))  -> E.push(rSkelP(w))
 3221  hw.map(rSkel)     -> hw.map(rSkelP)
 6528, 7140  ws.map(function (e) { return rSkel(e.textContent); })  -> rSkelP
 6650  hw.slice(sk).map(rSkel) -> hw.slice(sk).map(rSkelP)
 (leave 3151 QF.k / quranLocate, rDropOpening's own list and the placement sweep on plain rSkel: a tagged vs plain pair simply skips the rule)
```
Notes for the owner of the change: the tested twin rewrites rSim0's caller exactly like this (same rLocal `sw` mark, so ctcJudge needs no edit); a joined heard pair "plain + tagged" is the one untested corner (a guard `x.slice(0, i) === rSkel(n)` in rPN would remove it); `sw`-marked reds also skip the `unsure` margin, as in 5b. Bump nothing; add a QA case for «يعلمون ≠ تعلمون» and «يا أيها read as أيها stays right» in tools/qa when it ships.

## Step 2 (owner decision: prefix swap shows YELLOW «غير متأكد», verdict 2) - implemented in web/app.js (not built / committed)
rSim returns 3 for the prefix swap (P-e), rSame stays rSim===1 (same DP / alignment as measured), rLocal turns a `b==="s"` word with rSim 3 into verdict 2 (+ `r.ps`). ctcJudge only touches v===0 and not `r.sw`, so it never sees them. Bench with the edited app.js (`rlocal_spans_a1e.js`, `prefix_eval2.py`, `prefix_report2.py`; `rep2_main.md`, `rep2_donors.md`, `main2.json`, `donors2.json`): false RED unchanged (main 336 -> 336, donors 84 -> 84), false yellow +3 / +2 (13->16, 8->10); prefix swap catch red-or-yellow 5.7 -> 93.9 % (main), 2.5 -> 94.2 % (donors), shown red 7.3 / 3.6 %; p1b negatives and 5b swap items unchanged; parity 0 / 30,000 (`prefix_parity2.py`, `parity2.json`). The edited app.js also fixes the joined-heard-pair corner (12 prefix items that the twin of step 1 misjudged now follow the old join behaviour).

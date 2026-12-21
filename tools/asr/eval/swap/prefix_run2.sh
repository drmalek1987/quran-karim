#!/bin/bash
# usage: bash prefix_run.sh   (main rows then donors rows; 2 workers each)  -> plans/diag/a1e/{main,donors}.json
export OLD_APPJS="$TEMP/app.js.bak_a1e"; cd "$(dirname "$0")"; QT="D:/Quran App/qtrain"; QK="D:/Quran App/quran-karim"; PY="$USERPROFILE/ml-env/Scripts/python.exe"; M="$QT/gpu-train/phone_f1s9w5/gate/model.json"
O="$QT/eval/out/mode_f1s9w5_n"; D="$QK/plans/diag/a1a/n2_runs/donors_N0_0"
"$PY" -X utf8 prefix_eval2.py "$O/rows-s.json" "$O/lp" "$M" "$QT/eval/quran_words.json" "$QK/data/quran-simple-search.json" "$QK/web/app.js" "$QK/plans/diag/a1e/main2.json" --workers 2 > "$QK/plans/diag/a1e/main2.log" 2>&1
"$PY" -X utf8 prefix_eval2.py "$D/rows-s.json" "$D/lp" "$M" "$QT/eval/quran_words.json" "$QK/data/quran-simple-search.json" "$QK/web/app.js" "$QK/plans/diag/a1e/donors2.json" --workers 2 > "$QK/plans/diag/a1e/donors2.log" 2>&1
echo done > "$QK/plans/diag/a1e/RUN2.DONE"

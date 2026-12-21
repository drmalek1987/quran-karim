#!/bin/bash
# fr_dump + n2_catch for the 5.54 baselines main_N0_0 / donors_N0_0 (their bench was run with NODOWN), to compare with ovl_run.sh results.
QK="D:/Quran App/quran-karim"; EV="$QK/tools/asr/eval"; H="$QK/plans/diag/a1a"; PY="$USERPROFILE/ml-env/Scripts/python.exe"; export PYTHONIOENCODING=utf-8
for st in main donors; do tag=${st}_N0_0; out="$H/n2_runs/$tag"
  "$PY" -X utf8 -I "$EV/diag/fr_dump.py" "$out" "$H/n2_runs/fr_${tag}.json" > "$out/frdump.log" 2>&1 || exit 1
  "$PY" -X utf8 -I "$H/n2_catch.py" "$out" "$H/n2_runs/fr_${tag}.json" "$H/n2_runs/catch_${tag}.json" - > "$out/catch.log" 2>&1 || exit 1
done; echo done > "$H/n2_runs/base_down.DONE"

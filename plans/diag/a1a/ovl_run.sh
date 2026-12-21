#!/bin/bash
# usage: ovl_run.sh <ovl seconds> [limit] [main|donors]  -> n2_runs/<set>_ovl<X>/ for BOTH sets (main, donors): bench + fr_dump + n2_catch.
# 5.55 A1-b: overlap + split-by-word-start at forced (12 s cap) cuts only (--split 1.0). ovl 0 = 5.54 behaviour. Same phone-like flags as n2_run.sh.
# The baseline lp cache is used only for clips with no forced cut (their pieces are identical); limit != 0 = smoke run of main only.
ovl=$1; lim=${2:-0}; MT=${MINTAIL:-0};   # MINTAIL=s env: short-tail rule (tag gets _mt<s>)
 QT="D:/Quran App/qtrain"; QK="D:/Quran App/quran-karim"; EV="$QK/tools/asr/eval"; H="$QK/plans/diag/a1a"
P="$QT/gpu-train/phone_f1s9w5/gate"; ho="$QT/eval/heldout"; PY="$USERPROFILE/ml-env/Scripts/python.exe"; export PYTHONIOENCODING=utf-8
for st in ${3:-main donors}; do
  [ "$lim" != 0 ] && [ "$st" = donors ] && continue
  tag=${st}_ovl${ovl}; [ "$MT" != 0 ] && tag=${tag}_mt${MT}; out="$H/n2_runs/$tag"; mkdir -p "$out"
  if [ "$st" = main ]; then SETS=("$ho/test_L1.json" "$ho/test_L2.json" "$ho/test_L3.json" "$ho/ho_reciters.json" "$ho/ho_retasy.json" "$ho/ho_retasy_wrong.json" "$ho/ho_noisy.json"); else SETS=("$QT/eval/donors/donors.json"); fi
  "$PY" -X utf8 -I "$H/n2_bench.py" --model "$P/model.int8.onnx" --vocab "$P/model.json" --quran "$QT/eval/quran_words.json" --simple "$QK/data/quran-simple-search.json" \
   --sets "${SETS[@]}" --out "$out" --tag s --limit $lim --threads 4 --preroll 3 --quiet 0.5 --vmin 0.0015 --pgain -30 --frise_sp 0.0005 --fcatch 5 --dump_nonempty --dump "$out/lp" \
   --var N0 --padms 0 --ovl $ovl --split 1.0 --mintail $MT --cache "$H/fp_runs/${st}_0/lp" > "$out/bench.log" 2>&1 || exit 1
  [ "$lim" != 0 ] && continue
  "$PY" -X utf8 -I "$EV/diag/fr_dump.py" "$out" "$H/n2_runs/fr_${tag}.json" > "$out/frdump.log" 2>&1 || exit 1
  "$PY" -X utf8 -I "$H/n2_catch.py" "$out" "$H/n2_runs/fr_${tag}.json" "$H/n2_runs/catch_${tag}.json" - > "$out/catch.log" 2>&1 || exit 1
  echo done > "$out/DONE"
done

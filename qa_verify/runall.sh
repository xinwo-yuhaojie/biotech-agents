#!/bin/bash
declare -a S=("a_copyright.js" "b_data.js" "b8_kaoyan.js" "verify_consistency.js" "supplement.js" "c_images2.js" "d_ui.js" "d_css.js" "d_regress.js" "e_standalone.js")
TP=0; TF=0
for s in "${S[@]}"; do
  out=$(timeout 300 node "$s" 2>&1)
  p=$(echo "$out" | grep -o 'PASS [0-9]*' | tail -1 | grep -o '[0-9]*')
  f=$(echo "$out" | grep -o 'FAIL [0-9]*' | tail -1 | grep -o '[0-9]*')
  nr=$(echo "$out" | grep -o '疑似正面表述数量: [0-9]*' | grep -o '[0-9]*$')
  p=${p:-0}; f=${f:-0}
  TP=$((TP+p)); TF=$((TF+f))
  printf "%-24s PASS=%-4s FAIL=%-4s\n" "$s" "$p" "$f"
  if [ "$f" != "0" ]; then echo "$out" | grep -E '^  - ' | head -5; fi
done
echo "----------------------------------------"
echo "合计 PASS=$TP  FAIL=$TF"

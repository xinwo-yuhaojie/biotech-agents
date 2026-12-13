#!/bin/bash
while IFS=$'\t' read -r id plat url; do
  code=$(timeout 20 curl -sS -o /dev/null -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" -w "%{http_code}" -L --max-time 18 "$url" 2>/dev/null)
  echo -e "$id\t$plat\t${code:-ERR}\t$url"
done < vid_urls.txt

#!/bin/sh
# 13 Dec 2026: the "meter not answering" phone alert comes about 6 min after the meter is lost and repeats every 30 min.
# Takes repeatDue() straight from Poller.java (Poller itself needs Android) and runs the timing checks on a PC.
set -e
D=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d)
M=$(python3 -c "import re;s=open('$D/../../app/src/main/java/za/co/farrusco/farrqcharge/Poller.java').read();print(re.search(r'    static boolean repeatDue\(.*?\n    \}\n',s,re.S).group(0))")
grep -q "UNREACHABLE_MS = 2 \* 60_000" "$D/../../app/src/main/java/za/co/farrusco/farrqcharge/Poller.java" || { echo "FAIL Poller does not check a lost meter every 2 min"; exit 1; }
python3 - "$M" "$D/OfflineAlertTest.java.in" "$T/T.java" <<'PY'
import sys; open(sys.argv[3],'w').write(open(sys.argv[2]).read().replace('//SRC',sys.argv[1]))
PY
cd "$T" && javac T.java && java T

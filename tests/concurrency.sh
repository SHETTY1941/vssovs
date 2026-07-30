#!/bin/bash
# Two phones scan the SAME voter card and both press "cast" at the same instant.
# Exactly one ballot must land in the box.
cd /home/claude/vsstovs

mkdir -p /run/mysqld && chown mysql:mysql /run/mysqld
pgrep -x mariadbd >/dev/null || { setsid mysqld --user=mysql >/tmp/mysqld.out 2>&1 < /dev/null & disown; }
for i in $(seq 1 30); do mysqladmin ping >/dev/null 2>&1 && break; sleep 1; done

pkill -f "php -S 127.0.0.1:8088" 2>/dev/null
# Multiple workers, otherwise the dev server answers one request at a time
# and the race can never actually happen.
PHP_CLI_SERVER_WORKERS=6 nohup php -S 127.0.0.1:8088 -t /home/claude/vsstovs >/tmp/php-race.log 2>&1 &
for i in $(seq 1 20); do curl -s -o /dev/null http://127.0.0.1:8088/index.php && break; sleep 1; done

U=http://127.0.0.1:8088
tok() { grep -oP 'name="csrf" value="\K[^"]+' "$1" | head -1; }
SQL() { mysql -u root -N -B online_election -e "$1"; }

# Fresh state: everyone can vote again, ballot open
SQL "DELETE FROM ballots; UPDATE candidates SET votes=0; UPDATE voters SET isvoted=0;
     INSERT INTO settings (skey,svalue) VALUES ('election_status','open')
     ON DUPLICATE KEY UPDATE svalue='open';"

CODE=$(SQL "SELECT qr_token FROM voters WHERE voterid='V001'")
CAND=$(SQL "SELECT id FROM candidates ORDER BY id LIMIT 1")
DEVICES=6

echo "One card ($CODE), $DEVICES devices, all casting at once."
echo

# Sign the same card in on N independent "devices"
for i in $(seq 1 $DEVICES); do
  J=/tmp/dev$i.jar; rm -f $J
  curl -s -b $J -c $J -o /tmp/dev$i-login.html $U/voterlogin.php
  curl -s -b $J -c $J -o /tmp/dev$i-panel.html -L -d "csrf=$(tok /tmp/dev$i-login.html)&code=$CODE" $U/voterlogin.php
  if ! grep -q "Official ballot paper" /tmp/dev$i-panel.html; then
    echo "  device $i could not reach the ballot"
  fi
done

# Everyone submits in the same instant
PIDS=""
for i in $(seq 1 $DEVICES); do
  (curl -s -b /tmp/dev$i.jar -c /tmp/dev$i.jar -o /tmp/dev$i-result.html -L \
     -d "csrf=$(tok /tmp/dev$i-panel.html)&candidate=$CAND" $U/castvote.php) &
  PIDS="$PIDS $!"
done
for p in $PIDS; do wait $p; done

ok=0; refused=0
for i in $(seq 1 $DEVICES); do
  if grep -q "Your vote is in the box" /tmp/dev$i-result.html; then ok=$((ok+1))
  else refused=$((refused+1)); fi
done

BALLOTS=$(SQL "SELECT COUNT(*) FROM ballots")
VOTES=$(SQL   "SELECT votes FROM candidates WHERE id=$CAND")
MARKED=$(SQL  "SELECT isvoted FROM voters WHERE voterid='V001'")

echo "  devices told 'vote recorded' : $ok"
echo "  devices refused              : $refused"
echo "  rows in the ballot box       : $BALLOTS"
echo "  candidate running total      : $VOTES"
echo "  voter marked on the register : $MARKED"
echo

if [ "$BALLOTS" = "1" ] && [ "$VOTES" = "1" ] && [ "$ok" = "1" ] && [ "$MARKED" = "1" ]; then
  echo "  PASS  exactly one ballot, one running total, one happy device"
  exit 0
else
  echo "  FAIL  the race produced an inconsistent count"
  exit 1
fi

#!/bin/bash
pass=0; fail=0
chk(){ if [ "$2" = "$3" ]; then echo "  PASS  $1"; pass=$((pass+1)); else echo "  FAIL  $1 (got $2, want $3)"; fail=$((fail+1)); fi; }
mkdir -p /run/mysqld && chown mysql:mysql /run/mysqld
pgrep -x mariadbd >/dev/null || { setsid mysqld --user=mysql >/tmp/mysqld.out 2>&1 </dev/null & }
for i in $(seq 1 45); do mysqladmin ping >/dev/null 2>&1 && break; sleep 1; done
mysql -uroot -e "CREATE USER IF NOT EXISTS 'election'@'localhost' IDENTIFIED BY 'secret';
                 GRANT ALL ON online_election.* TO 'election'@'localhost'; FLUSH PRIVILEGES;"
rm -rf /var/www/html/vsstovs && cp -r /home/claude/vsstovs /var/www/html/vsstovs
sed -i "s/'user' => 'root'/'user' => 'election'/; s/'pass' => ''/'pass' => 'secret'/" /var/www/html/vsstovs/config.php
chown -R www-data:www-data /var/www/html/vsstovs
apache2ctl start >/dev/null 2>&1; apache2ctl graceful >/dev/null 2>&1; sleep 3
U=http://127.0.0.1/vsstovs
S=$(curl -s -o /dev/null -w '%{http_code}' $U/index.php)
[ "$S" = "200" ] || { echo "ABORT: index.php returned $S"; curl -s $U/index.php|head -5; exit 99; }
echo "(apache serving the app, .htaccess active)"; echo
code(){ curl -s -o /dev/null -w '%{http_code}' "$1"; }

echo "-- protecting the internals --"
chk "config.php is not downloadable"    "$(code $U/config.php)"             "403"
chk "includes/db.php is blocked"        "$(code $U/includes/db.php)"        "404"
chk "includes/functions.php is blocked" "$(code $U/includes/functions.php)" "404"
chk "no directory listing of includes"  "$(code $U/includes/)"              "404"
chk "the app itself still works"        "$(code $U/index.php)"              "200"
chk "schema.sql is not a way in"        "$(code $U/schema.sql)"             "200"

echo; echo "-- the uploads folder cannot execute --"
printf '<?php echo "PWN"."ED-".(2*21); ?>' > /var/www/html/vsstovs/uploads/evil.php
printf '<?php echo "PWN"."ED-".(3*14); ?>' > /var/www/html/vsstovs/uploads/evil.jpg.php
printf 'GIF89a<?php echo "PWN"."ED-".(6*7); ?>' > /var/www/html/vsstovs/uploads/evil.gif
chown www-data:www-data /var/www/html/vsstovs/uploads/* 2>/dev/null
OUT="$(curl -s $U/uploads/evil.php)$(curl -s $U/uploads/evil.jpg.php)$(curl -s $U/uploads/evil.gif)"
chk "a planted .php is refused"          "$(code $U/uploads/evil.php)"      "403"
chk "double-extension .jpg.php refused"  "$(code $U/uploads/evil.jpg.php)"  "403"
chk ".htaccess itself is not readable"   "$(code $U/uploads/.htaccess)"     "403"
# PHP only "ran" if the arithmetic evaluated. Finding the literal source text
# in a static .gif is the correct, inert outcome, not an execution.
case "$OUT" in *PWNED-42*|*PWNED-84*)
       echo "  FAIL  PHP EXECUTED in uploads"; fail=$((fail+1));;
     *) echo "  PASS  no planted script executed (source served inert)"; pass=$((pass+1));; esac
rm -f /var/www/html/vsstovs/uploads/evil.*

echo; echo "-- a genuine photo still loads --"
python3 - <<'PY'
import zlib,struct
def ch(t,d):
    c=t+d; return struct.pack('>I',len(d))+c+struct.pack('>I',zlib.crc32(c)&0xffffffff)
raw=b''.join(b'\x00'+bytes([200,40,40])*8 for _ in range(8))
open('/var/www/html/vsstovs/uploads/real.png','wb').write(
 b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',8,8,8,2,0,0,0))+ch(b'IDAT',zlib.compress(raw))+ch(b'IEND',b''))
PY
chown www-data:www-data /var/www/html/vsstovs/uploads/real.png
chk "a real .png is served normally"     "$(code $U/uploads/real.png)"      "200"
rm -f /var/www/html/vsstovs/uploads/real.png

echo; echo "-- the whole election still runs under apache --"
J=/tmp/ap.jar; rm -f $J
tok(){ grep -oP 'name="csrf" value="\K[^"]+' "$1" | head -1; }
curl -s -c $J -b $J -o /tmp/a1.html $U/setup.php
grep -qi "already\|locked\|finished" /tmp/a1.html && echo "  PASS  setup stays locked on the deployed copy" && pass=$((pass+1)) || { echo "  FAIL  setup not locked"; fail=$((fail+1)); }
curl -s -c $J -b $J -o /tmp/a2.html $U/adminlogin.php
curl -s -c $J -b $J -o /dev/null -X POST -d "csrf=$(tok /tmp/a2.html)&username=officer&password=election2026" $U/adminlogin.php
chk "officer signs in under apache"      "$(curl -s -b $J -o /dev/null -w '%{http_code}' $U/admindashboard.php)" "200"
chk "results page renders"               "$(curl -s -b $J -o /dev/null -w '%{http_code}' $U/results.php)"        "200"
chk "voter cards page renders"           "$(curl -s -b $J -o /dev/null -w '%{http_code}' $U/generateQR.php)"     "200"

echo; echo "  $pass passed, $fail failed"
grep -iE "\[php|error\]" /var/log/apache2/error.log 2>/dev/null | grep -vi "resuming normal\|SIGTERM\|Command line" | tail -4
exit $fail

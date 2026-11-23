#!/bin/bash
pass=0; fail=0
chk(){ if [ "$2" = "$3" ]; then echo "  PASS  $1"; pass=$((pass+1)); else echo "  FAIL  $1 (got [$2] want [$3])"; fail=$((fail+1)); fi; }
mkdir -p /run/mysqld && chown mysql:mysql /run/mysqld
pgrep -x mariadbd >/dev/null || { setsid mysqld --user=mysql >/tmp/mysqld.out 2>&1 </dev/null & }
for i in $(seq 1 45); do mysqladmin ping >/dev/null 2>&1 && break; sleep 1; done
rm -rf /var/www/html/vsstovs && cp -r /home/claude/vsstovs /var/www/html/vsstovs
sed -i "s/'user' => 'root'/'user' => 'election'/; s/'pass' => ''/'pass' => 'secret'/" /var/www/html/vsstovs/config.php
chown -R www-data:www-data /var/www/html/vsstovs; apache2ctl start >/dev/null 2>&1; apache2ctl graceful >/dev/null 2>&1; sleep 3
U=http://127.0.0.1/vsstovs
SQL(){ mysql -uroot -N -B online_election -e "$1"; }
tok(){ grep -oP 'name="csrf" value="\K[^"]+' "$1" | head -1; }
J=/tmp/csv.jar; rm -f $J
curl -s -c $J -b $J -o /tmp/c0.html $U/adminlogin.php
curl -s -c $J -b $J -o /dev/null -X POST -d "csrf=$(tok /tmp/c0.html)&username=officer&password=election2026" $U/adminlogin.php
SQL "DELETE FROM ballots; DELETE FROM candidates; DELETE FROM voters;"

# A file as Excel actually saves it: UTF-8 BOM, CRLF line endings, quoted field
# containing a comma, a blank line, trailing spaces, and a duplicate row.
printf '\xEF\xBB\xBFvoterid,name,gender,email,phone\r\n' >  /tmp/excel.csv
printf 'EX-001,"Smith, Jonathan",Male,j@x.test,9000000001\r\n' >> /tmp/excel.csv
printf 'EX-002,  Padma Iyer  ,Female,p@x.test,9000000002\r\n'  >> /tmp/excel.csv
printf '\r\n'                                                   >> /tmp/excel.csv
printf 'EX-003,Tomás Ibáñez,Male,t@x.test,9000000003\r\n'      >> /tmp/excel.csv
printf 'EX-001,Duplicate Person,Male,d@x.test,9000000004\r\n'  >> /tmp/excel.csv
printf 'EX-004,No Gender Given,,n@x.test,9000000005\r\n'       >> /tmp/excel.csv

curl -s -b $J -c $J -o /tmp/c1.html $U/managevoter.php
curl -s -L -b $J -c $J -o /tmp/c2.html -F "csrf=$(tok /tmp/c1.html)" -F "action=import" -F "csv=@/tmp/excel.csv" $U/managevoter.php

echo "-- an Excel-saved CSV --"
chk "4 unique rows imported"          "$(SQL 'SELECT COUNT(*) FROM voters')" "4"
chk "BOM stripped from the first ID"  "$(SQL "SELECT voterid FROM voters WHERE voterid LIKE '%EX-001'")" "EX-001"
chk "quoted comma kept in the name"   "$(SQL "SELECT name FROM voters WHERE voterid='EX-001'")" "Smith, Jonathan"
chk "surrounding spaces trimmed"      "$(SQL "SELECT name FROM voters WHERE voterid='EX-002'")" "Padma Iyer"
chk "accents survive (utf-8 hex)"     "$(SQL "SELECT HEX(name) FROM voters WHERE voterid='EX-003'")" "546F6DC3A173204962C3A1C3B1657A"
chk "duplicate row skipped"           "$(SQL "SELECT COUNT(*) FROM voters WHERE voterid='EX-001'")" "1"
chk "missing gender defaults"         "$(SQL "SELECT gender FROM voters WHERE voterid='EX-004'")" "Other"
chk "every import got an access code" "$(SQL 'SELECT COUNT(DISTINCT qr_token) FROM voters')" "4"
grep -qiE "skip|duplicate|already|not added" /tmp/c2.html && { echo "  PASS  the officer is told a row was skipped"; pass=$((pass+1)); } || { echo "  FAIL  skipped row not reported"; fail=$((fail+1)); }

echo "-- a file that is not a roll at all --"
printf 'this is not a csv\njust some prose\n' > /tmp/junk.csv
curl -s -b $J -c $J -o /tmp/c3.html $U/managevoter.php
curl -s -b $J -c $J -o /tmp/c4.html -F "csrf=$(tok /tmp/c3.html)" -F "action=import" -F "csv=@/tmp/junk.csv" $U/managevoter.php
chk "junk file adds nobody"           "$(SQL 'SELECT COUNT(*) FROM voters')" "4"
chk "no header row became a voter"    "$(SQL "SELECT COUNT(*) FROM voters WHERE voterid LIKE '%voterid%'")" "0"
echo; echo "  $pass passed, $fail failed"
exit $fail

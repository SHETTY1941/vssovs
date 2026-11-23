#!/bin/bash
mkdir -p /run/mysqld && chown mysql:mysql /run/mysqld
pgrep -x mariadbd >/dev/null || { setsid mysqld --user=mysql >/tmp/mysqld.out 2>&1 </dev/null & }
for i in $(seq 1 45); do mysqladmin ping >/dev/null 2>&1 && break; sleep 1; done
cd /home/claude/vsstovs
setsid php -S 127.0.0.1:8091 -t . >/tmp/php-o.log 2>&1 </dev/null &
U=http://127.0.0.1:8091
for i in $(seq 1 25); do curl -sf -o /dev/null $U/index.php && break; sleep 1; done
curl -sf -o /dev/null $U/index.php || { echo "ABORT: php server never came up"; tail -5 /tmp/php-o.log; exit 99; }
echo "(php server ready)"
SQL(){ mysql -uroot -N -B online_election -e "$1"; }
tok(){ grep -oP 'name="csrf" value="\K[^"]+' "$1" | head -1; }
pass=0; fail=0
chk(){ if [ "$2" = "$3" ]; then echo "  PASS  $1"; pass=$((pass+1)); else echo "  FAIL  $1 (got [$2] want [$3])"; fail=$((fail+1)); fi; }

# 3 candidates, 2 seats, clean slate
SQL "INSERT IGNORE INTO voters (voterid,name,gender,qr_token) VALUES ('V020','Third Person','Other','QQQQ111122');"
SQL "INSERT IGNORE INTO candidates (voterid,name,gender) VALUES ('V020','Third Candidate','Other');"
SQL "UPDATE voters SET isvoted=0; DELETE FROM ballots; UPDATE candidates SET votes=0;
     INSERT INTO settings (skey,svalue) VALUES ('votes_per_voter','2'),('election_status','open')
     ON DUPLICATE KEY UPDATE svalue=VALUES(svalue);"
IDS=$(SQL "SELECT GROUP_CONCAT(id) FROM candidates")
A=$(echo $IDS|cut -d, -f1); B=$(echo $IDS|cut -d, -f2); C=$(echo $IDS|cut -d, -f3)
CODE=$(SQL "SELECT qr_token FROM voters WHERE voterid='V001'")
chk "three candidates standing" "$(SQL 'SELECT COUNT(*) FROM candidates')" "3"

J=/tmp/ov.jar; rm -f $J
curl -s -c $J -b $J -o /tmp/o1.html $U/voterlogin.php
curl -s -c $J -b $J -o /tmp/o2.html -L -d "csrf=$(tok /tmp/o1.html)&code=$CODE" $U/voterlogin.php
T=$(tok /tmp/o2.html)

echo "-- over-voting with JS bypassed (3 marks where 2 are allowed) --"
curl -s -b $J -c $J -o /tmp/o3.html -L -d "csrf=$T&candidate[]=$A&candidate[]=$B&candidate[]=$C" $U/castvote.php
chk "no ballots recorded" "$(SQL 'SELECT COUNT(*) FROM ballots')" "0"
chk "voter NOT marked as voted" "$(SQL "SELECT isvoted FROM voters WHERE voterid='V001'")" "0"
grep -qi "more candidates than you may choose" /tmp/o3.html && { echo "  PASS  voter is told why it was refused"; pass=$((pass+1)); } || { echo "  FAIL  no explanation shown"; fail=$((fail+1)); }

echo "-- stuffing the same candidate three times --"
curl -s -b $J -c $J -o /tmp/o4.html -L -d "csrf=$T&candidate[]=$A&candidate[]=$A&candidate[]=$A" $U/castvote.php
chk "duplicates collapse to one ballot" "$(SQL 'SELECT COUNT(*) FROM ballots')" "1"
chk "that candidate gained exactly one" "$(SQL "SELECT votes FROM candidates WHERE id=$A")" "1"

echo "-- voting for a candidate that does not exist --"
SQL "UPDATE voters SET isvoted=0 WHERE voterid='V002'"
CODE2=$(SQL "SELECT qr_token FROM voters WHERE voterid='V002'")
rm -f /tmp/ov2.jar; J2=/tmp/ov2.jar
curl -s -c $J2 -b $J2 -o /tmp/p1.html $U/voterlogin.php
curl -s -c $J2 -b $J2 -o /tmp/p2.html -L -d "csrf=$(tok /tmp/p1.html)&code=$CODE2" $U/voterlogin.php
curl -s -b $J2 -c $J2 -o /tmp/p3.html -L -d "csrf=$(tok /tmp/p2.html)&candidate[]=999999" $U/castvote.php
chk "phantom candidate adds no ballot" "$(SQL 'SELECT COUNT(*) FROM ballots')" "1"

echo "-- blank ballot --"
SQL "UPDATE voters SET isvoted=0 WHERE voterid='V003'"
CODE3=$(SQL "SELECT qr_token FROM voters WHERE voterid='V003'")
rm -f /tmp/ov3.jar; J3=/tmp/ov3.jar
curl -s -c $J3 -b $J3 -o /tmp/q1.html $U/voterlogin.php
curl -s -c $J3 -b $J3 -o /tmp/q2.html -L -d "csrf=$(tok /tmp/q1.html)&code=$CODE3" $U/voterlogin.php
curl -s -b $J3 -c $J3 -o /tmp/q3.html -L -d "csrf=$(tok /tmp/q2.html)" $U/castvote.php
chk "empty ballot is not counted" "$(SQL 'SELECT COUNT(*) FROM ballots')" "1"
chk "that voter may still vote" "$(SQL "SELECT isvoted FROM voters WHERE voterid='V003'")" "0"

echo "-- totals agree --"
chk "running totals match ballot box" "$(SQL 'SELECT IFNULL(SUM(votes),0) FROM candidates')" "$(SQL 'SELECT COUNT(*) FROM ballots')"
SQL "INSERT INTO settings (skey,svalue) VALUES ('votes_per_voter','1') ON DUPLICATE KEY UPDATE svalue='1';"
echo; echo "  $pass passed, $fail failed"
grep -iE "fatal|uncaught|warning:|notice:" /tmp/php-o.log | head -5
exit $fail

#!/bin/bash
# End-to-end walkthrough of the voting system, over real HTTP against real MySQL.
cd /home/claude/vsstovs

pass=0; fail=0
chk() { if [ "$2" = "$3" ] || { [ -n "$4" ] && echo "$2" | grep -q "$3"; }; then echo "  PASS  $1"; pass=$((pass+1)); else echo "  FAIL  $1 (got: $(echo "$2" | head -c 120))"; fail=$((fail+1)); fi; }
has()  { if grep -q "$2" "$1"; then echo "  PASS  $3"; pass=$((pass+1)); else echo "  FAIL  $3"; fail=$((fail+1)); fi; }
hasnt(){ if grep -q "$2" "$1"; then echo "  FAIL  $3"; fail=$((fail+1)); else echo "  PASS  $3"; pass=$((pass+1)); fi; }
tok()  { grep -oP 'name="csrf" value="\K[^"]+' "$1" | head -1; }

# ---- services -------------------------------------------------------------
mkdir -p /run/mysqld && chown mysql:mysql /run/mysqld
pgrep -x mariadbd >/dev/null || { nohup mysqld --user=mysql >/tmp/mysqld.out 2>&1 & }
for i in $(seq 1 30); do mysqladmin ping >/dev/null 2>&1 && break; sleep 1; done
mysql -u root -e "DROP DATABASE IF EXISTS online_election; CREATE DATABASE online_election DEFAULT CHARACTER SET utf8mb4;"

pkill -f "php -S 127.0.0.1:8088" 2>/dev/null
nohup php -S 127.0.0.1:8088 -t /home/claude/vsstovs >/tmp/php-server.log 2>&1 &
for i in $(seq 1 20); do curl -s -o /dev/null http://127.0.0.1:8088/index.php && break; sleep 1; done

A=/tmp/admin.jar; V=/tmp/voter.jar; rm -f $A $V
CA="curl -s -b $A -c $A"
CV="curl -s -b $V -c $V"
U=http://127.0.0.1:8088

echo "── SETUP ──────────────────────────────────────────────"
$CA -o /tmp/1.html $U/setup.php
$CA -o /tmp/2.html -X POST $U/setup.php -d "csrf=$(tok /tmp/1.html)&username=officer&password=election2026&confirm=election2026"
has /tmp/2.html "Tables created"        "setup creates the tables"
has /tmp/2.html "Setup is finished"     "setup locks itself afterwards"

echo
echo "── ACCESS CONTROL (not signed in) ─────────────────────"
for p in admindashboard.php managevoter.php managecandidate.php generateQR.php; do
  code=$(curl -s -o /dev/null -w "%{http_code}" -w "%{redirect_url}" $U/$p)
  chk "$p redirects a stranger to sign-in" "$code" "adminlogin.php" fuzzy
done

echo
echo "── ADMIN SIGN-IN ──────────────────────────────────────"
$CA -o /tmp/3.html $U/adminlogin.php
$CA -o /tmp/4.html -X POST $U/adminlogin.php -d "csrf=$(tok /tmp/3.html)&username=officer&password=WRONGPASS"
has /tmp/4.html "attempt(s) left"        "a wrong password is counted and refused"
$CA -o /tmp/3.html $U/adminlogin.php
$CA -o /dev/null -L $U/adminlogin.php -d "csrf=$(tok /tmp/3.html)&username=officer&password=election2026"
$CA -o /tmp/5.html $U/admindashboard.php
has /tmp/5.html "Dashboard"              "the right password signs the officer in"

echo
echo "── CSRF ───────────────────────────────────────────────"
code=$($CA -o /dev/null -w "%{http_code}" -X POST $U/managevoter.php -d "action=save&voterid=X9&name=Forged")
chk "a POST with no CSRF token is rejected" "$code" "419"

echo
echo "── VOTERS ─────────────────────────────────────────────"
$CA -o /tmp/6.html $U/managevoter.php
T=$(tok /tmp/6.html)
$CA -o /dev/null -X POST $U/managevoter.php -d "csrf=$T&action=save&voterid=V001&name=Anita Raman&gender=Female&email=a@x.com&phone=900001"
$CA -o /dev/null -X POST $U/managevoter.php -d "csrf=$T&action=save&voterid=V002&name=Bhaskar Nair&gender=Male&email=b@x.com&phone=900002"
$CA -o /dev/null -X POST $U/managevoter.php -d "csrf=$T&action=save&voterid=V003&name=Chitra Menon&gender=Female"
$CA -o /dev/null -X POST $U/managevoter.php -d "csrf=$T&action=save&voterid=V001&name=Duplicate"
$CA -o /tmp/7.html $U/managevoter.php
has /tmp/7.html "3 voters"               "three voters are on the roll"
has /tmp/7.html "already on the roll"    "a duplicate voter ID is refused"

echo "  -- injection attempt --"
$CA -o /dev/null -X POST $U/managevoter.php -d "csrf=$T&action=save&voterid=V9' OR '1'='1&name=Injection Test"
n=$(mysql -u root -N -B online_election -e "SELECT COUNT(*) FROM voters")
chk "a quote in the voter ID is stored, not executed" "$n" "4"
$CA -o /tmp/8.html "$U/managevoter.php?q=Injection"
hasnt /tmp/8.html "V9' OR"               "the quote is HTML-escaped on the page"

echo "  -- CSV import --"
printf 'voterid,name,gender,email,phone\nV010,Deepa Iyer,Female,d@x.com,900010\nV011,Ravi Shankar,Male,r@x.com,900011\nV010,Dupe,Male,,\n' > /tmp/imp.csv
$CA -o /tmp/9.html $U/managevoter.php
$CA -o /tmp/10.html -L -F "csrf=$(tok /tmp/9.html)" -F "action=import" -F "csv=@/tmp/imp.csv" $U/managevoter.php
has /tmp/10.html "Imported 2 voter"      "CSV import adds 2 and skips the duplicate"

codes=$(mysql -u root -N -B online_election -e "SELECT COUNT(DISTINCT qr_token) FROM voters")
tot=$(mysql -u root -N -B online_election -e "SELECT COUNT(*) FROM voters")
chk "every voter has a unique access code" "$codes" "$tot"

echo
echo "── CANDIDATES ─────────────────────────────────────────"
$CA -o /tmp/11.html $U/managecandidate.php
T=$(tok /tmp/11.html)
$CA -o /dev/null -F "csrf=$T" -F "action=save" -F "voterid=V001" -F "name=Anita Raman" -F "gender=Female" $U/managecandidate.php
$CA -o /dev/null -F "csrf=$T" -F "action=save" -F "voterid=V002" -F "name=Bhaskar Nair" -F "gender=Male" $U/managecandidate.php
$CA -o /tmp/12.html -L -F "csrf=$T" -F "action=save" -F "voterid=NOPE" -F "name=Ghost" $U/managecandidate.php
has /tmp/12.html "is on the roll"        "a candidate not on the roll is refused"
$CA -o /tmp/13.html $U/managecandidate.php
has /tmp/13.html "2 candidates standing" "two candidates are standing"

echo "  -- malicious upload --"
printf '<?php echo "pwned"; ?>' > /tmp/shell.php
$CA -o /tmp/14.html -L -F "csrf=$T" -F "action=save" -F "voterid=V003" -F "name=Chitra Menon" -F "photo=@/tmp/shell.php;type=image/jpeg" $U/managecandidate.php
has /tmp/14.html "JPG, PNG or WebP"      "a PHP file disguised as a photo is rejected"
if ls uploads/*.php >/dev/null 2>&1; then echo "  FAIL  no php file reached the uploads folder"; fail=$((fail+1)); else echo "  PASS  no php file reached the uploads folder"; pass=$((pass+1)); fi

echo
echo "── OPENING THE BALLOT ─────────────────────────────────"
$CV -o /tmp/15.html $U/voterlogin.php
has /tmp/15.html "has not opened"        "voters cannot sign in before the ballot opens"

$CA -o /tmp/16.html $U/admindashboard.php
$CA -o /tmp/17.html -L $U/admindashboard.php -d "csrf=$(tok /tmp/16.html)&action=status&election_status=open"
has /tmp/17.html "Voting open"           "the officer opens the ballot"

echo
echo "── VOTING ─────────────────────────────────────────────"
CODE1=$(mysql -u root -N -B online_election -e "SELECT qr_token FROM voters WHERE voterid='V001'")
CAND1=$(mysql -u root -N -B online_election -e "SELECT id FROM candidates WHERE voterid='V001'")
CAND2=$(mysql -u root -N -B online_election -e "SELECT id FROM candidates WHERE voterid='V002'")

$CV -o /tmp/18.html $U/voterlogin.php
$CV -o /tmp/19.html -L $U/voterlogin.php -d "csrf=$(tok /tmp/18.html)&code=BADCODEXX"
has /tmp/19.html "not on the roll"       "a wrong access code is refused"

$CV -o /tmp/20.html $U/voterlogin.php
$CV -o /tmp/21.html -L $U/voterlogin.php -d "csrf=$(tok /tmp/20.html)&code=$CODE1"
has /tmp/21.html "Official ballot paper" "a valid code opens the ballot paper"
has /tmp/21.html "Anita Raman"           "the ballot lists the candidates"

$CV -o /tmp/22.html -L $U/castvote.php -d "csrf=$(tok /tmp/21.html)&candidate=$CAND1"
has /tmp/22.html "Your vote is in the box" "the vote is recorded"

v=$(mysql -u root -N -B online_election -e "SELECT votes FROM candidates WHERE id=$CAND1")
chk "the candidate total went up by one" "$v" "1"
b=$(mysql -u root -N -B online_election -e "SELECT COUNT(*) FROM ballots")
chk "one ballot is in the box" "$b" "1"
m=$(mysql -u root -N -B online_election -e "SELECT isvoted FROM voters WHERE voterid='V001'")
chk "the voter is marked on the register" "$m" "1"

echo "  -- secret ballot --"
cols=$(mysql -u root -N -B online_election -e "SHOW COLUMNS FROM ballots" | awk '{print $1}' | tr '\n' ' ')
chk "the ballot row holds no voter reference" "$cols" "id candidate_id cast_at "

echo "  -- double voting --"
$CV -o /tmp/23.html -L $U/voterpanel.php
has /tmp/23.html "Sign in to vote" "after voting the device returns to sign-in"
rm -f $V; CV="curl -s -b $V -c $V"
$CV -o /tmp/24.html $U/voterlogin.php
$CV -o /tmp/25.html -L $U/voterlogin.php -d "csrf=$(tok /tmp/24.html)&code=$CODE1"
has /tmp/25.html "already been recorded"  "the same card cannot vote twice"
b=$(mysql -u root -N -B online_election -e "SELECT COUNT(*) FROM ballots")
chk "still only one ballot in the box"    "$b" "1"

echo "  -- a second voter --"
CODE2=$(mysql -u root -N -B online_election -e "SELECT qr_token FROM voters WHERE voterid='V002'")
rm -f $V; CV="curl -s -b $V -c $V"
$CV -o /tmp/26.html $U/voterlogin.php
$CV -o /tmp/27.html -L $U/voterlogin.php -d "csrf=$(tok /tmp/26.html)&code=$CODE2"
$CV -o /tmp/28.html -L $U/castvote.php -d "csrf=$(tok /tmp/27.html)&candidate=$CAND2"
has /tmp/28.html "Your vote is in the box" "a second voter can vote"

echo
echo "── RESULTS ────────────────────────────────────────────"
code=$(curl -s -o /tmp/29.html -w "%{redirect_url}" $U/results.php)
chk "results are hidden from the public by default" "$code" "adminlogin.php" fuzzy
$CA -o /tmp/30.html $U/results.php
has /tmp/30.html "Ballots cast"          "the officer can see the count"
has /tmp/30.html "tied at the top"       "a tie is reported"

$CA -o /tmp/31.html $U/admindashboard.php
$CA -o /dev/null -L $U/admindashboard.php -d "csrf=$(tok /tmp/31.html)&action=publish&results_public=1"
code=$(curl -s -o /tmp/32.html -w "%{http_code}" $U/results.php)
chk "published results are readable by anyone" "$code" "200"
hasnt /tmp/32.html "900001"              "phone numbers stay hidden from the public"

echo
echo "── CLOSING AND CLEARING ───────────────────────────────"
$CA -o /tmp/33.html $U/admindashboard.php
$CA -o /tmp/34.html -L $U/admindashboard.php -d "csrf=$(tok /tmp/33.html)&action=status&election_status=closed"
has /tmp/34.html "Voting closed"         "the officer closes the ballot"
rm -f $V; CV="curl -s -b $V -c $V"
$CV -o /tmp/35.html $U/voterlogin.php
has /tmp/35.html "Voting has closed"     "no one can vote after closing"

$CA -o /tmp/36.html $U/admindashboard.php
$CA -o /tmp/37.html -L $U/admindashboard.php -d "csrf=$(tok /tmp/36.html)&action=reset&confirm=RESET"
has /tmp/37.html "count is cleared"      "the count can be cleared for a rerun"
b=$(mysql -u root -N -B online_election -e "SELECT COUNT(*) FROM ballots")
chk "the ballot box is empty again"      "$b" "0"
v=$(mysql -u root -N -B online_election -e "SELECT SUM(isvoted) FROM voters")
chk "every voter may vote again"         "$v" "0"

echo
echo "══════════════════════════════════════════════════════"
echo "  $pass passed, $fail failed"
echo "══════════════════════════════════════════════════════"
grep -iE "Fatal error|Warning|Deprecated|Notice" /tmp/php-server.log | grep -v "Accepted\|Closing" | head -15 || true
exit $fail

#!/bin/bash
mkdir -p /run/mysqld && chown mysql:mysql /run/mysqld
pgrep -x mariadbd >/dev/null || { setsid mysqld --user=mysql >/tmp/mysqld.out 2>&1 </dev/null & }
for i in $(seq 1 45); do mysqladmin ping >/dev/null 2>&1 && break; sleep 1; done
mysql -uroot -e "CREATE USER IF NOT EXISTS 'election'@'localhost' IDENTIFIED BY 'secret';
                 GRANT ALL ON online_election.* TO 'election'@'localhost'; FLUSH PRIVILEGES;" 2>/dev/null
TOTP=0; TOTF=0
run(){
  echo; echo "############ $1 ############"
  out=$(timeout 200 bash "$2" 2>&1 | iconv -f utf-8 -t utf-8 -c)
  echo "$out" | grep -E "PASS|FAIL|passed|ABORT" | tail -"${3:-60}"
  p=$(echo "$out" | grep -c "  PASS"); f=$(echo "$out" | grep -c "  FAIL")
  TOTP=$((TOTP+p)); TOTF=$((TOTF+f))
}
run "END-TO-END ELECTION (fresh database)" tests/end-to-end.sh 50
run "CONCURRENCY: one card, six devices"   tests/concurrency.sh 10
run "BALLOT INTEGRITY (js bypassed)"       tests/ballot-integrity.sh 15
run "CSV IMPORT (excel-saved file)"        tests/csv-import.sh 15
run "APACHE + .htaccess"                   tests/apache-htaccess.sh 20
echo; echo "================================================"
echo "  GRAND TOTAL: $TOTP passed, $TOTF failed"
echo "================================================"

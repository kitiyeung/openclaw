. $(dirname $0)/lib.sh; OC=$1/openclaw.mjs; up $1
one(){ say "-- during the check: ${1:-no change} ${2:-}"; timeout 35 node midcheck.mjs "$@" 2>&1 | grep -vE 'environments|"host"|desktop.observe|viewer'; }
one; one tools.sandbox.tools.deny '["browser"]'; node $OC config unset tools.sandbox.tools.deny >/dev/null 2>&1; sleep 1
one agents.defaults.sandbox.browser.enabled false; node $OC config set agents.defaults.sandbox.browser.enabled true --strict-json >/dev/null 2>&1; down

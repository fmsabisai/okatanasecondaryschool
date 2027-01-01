#!/bin/bash
# In Cloud Shell, in the folder of the website:  bash tests/publish.sh
# Runs the tests against the emulators and publishes the website and its rules only when all of them pass.
cd "$(dirname "$0")/.." || exit 1
git pull -q; npm ci --silent
if npm run test:rules > /tmp/rules.txt 2>&1; then
  echo "TESTS PASSED"; grep -aE '(pass|fail) [0-9]+$' /tmp/rules.txt
  node scripts/staff-photos.mjs
  npx vite build 2>&1 | tail -1
  rm -rf dist/media # the films of the guide are played from GitHub Pages
  GOOGLE_CLOUD_QUOTA_PROJECT=okatanasecondaryschool firebase deploy --only hosting,firestore,database --project okatanasecondaryschool 2>&1 | tail -8
  if node demo/rules.mjs --push; then firebase deploy --config firebase.demo.json --only firestore --project okatana-demo-school 2>&1 | grep -E 'complete|rror' | head -4; fi
else
  echo "TESTS FAILED, nothing was published"; grep -aE '(pass|fail) [0-9]+$|^✖|not ok|Error' /tmp/rules.txt | cut -c1-180 | head -40
fi
echo FINISHED

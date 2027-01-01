#!/bin/bash
# Cloud Shell, once:  bash demo/setup.sh   Makes the separate Firebase project of the demo mode (free plan).
P=okatana-demo-school; L=africa-south1; T() { gcloud auth print-access-token 2>/dev/null; }
api() { curl -s -X "$1" -H "Authorization: Bearer $(T)" -H "x-goog-user-project: $P" -H 'Content-Type: application/json' "$2" ${3:+-d "$3"}; }
say() { echo "== $*"; }
say project; firebase projects:list 2>/dev/null | grep -q $P || firebase projects:create $P --display-name "Okatana demo" 2>&1 | tail -3
say services; gcloud services enable firestore.googleapis.com firebaserules.googleapis.com identitytoolkit.googleapis.com firebasedatabase.googleapis.com firebase.googleapis.com --project $P 2>&1 | tail -2
say firestore; gcloud firestore databases create --project $P --location=${1:-eur3} --type=firestore-native 2>&1 | tail -2 | cut -c1-200
say live database; api POST "https://firebasedatabase.googleapis.com/v1beta/projects/$P/locations/us-central1/instances?databaseId=$P-default-rtdb" '{"type":"DEFAULT_DATABASE"}' | tr -d '\n' | cut -c1-260; echo
say sign-in; api POST "https://identitytoolkit.googleapis.com/v2/projects/$P/identityPlatform:initializeAuth" '{}' | tr -d '\n' | cut -c1-260; echo
api PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/$P/config?updateMask=signIn.email" '{"signIn":{"email":{"enabled":true,"passwordRequired":true}}}' | tr -d '\n ' | cut -c1-260; echo
say app; firebase apps:list WEB --project $P 2>/dev/null | grep -q WEB || firebase apps:create WEB "Okatana demo" --project $P 2>&1 | tail -3
firebase apps:sdkconfig WEB --project $P 2>/dev/null | grep -E 'Id"|Key|URL|Bucket|Domain|apiKey|projectId|appId|database'
say done

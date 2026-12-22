#!/usr/bin/env bash
# End-to-end test of the Google Calendar two-way sync against the local Google stand-in.
# No real Google account is touched.
#
# 1) Terminal A:  node dev/mock-google.mjs                      (mock Google on :4500)
# 2) Terminal B:  rm -rf /tmp/arkila-tenants && npm run build && \
#                 GOOGLE_CLIENT_ID=test-client GOOGLE_CLIENT_SECRET=test-secret \
#                 GOOGLE_AUTH_URL=http://localhost:4500/auth GOOGLE_OAUTH_BASE=http://localhost:4500 \
#                 GOOGLE_API_BASE=http://localhost:4500 APP_URL=http://localhost:3300 CRON_SECRET=cronsecret \
#                 npx next start -p 3300
#    (BLOB_READ_WRITE_TOKEN must NOT be set, so data stays in /tmp/arkila-tenants.)
# 3) Terminal C:  bash dev/google-sync-e2e.sh
#
# Restart the mock and wipe /tmp/arkila-tenants between runs. Needs curl and python3.
set -u
CK=$(mktemp -d)
# Manila date N days from now (portable: works with macOS and GNU userland)
day(){ python3 -c "import datetime as d,sys;print((d.datetime.now(d.timezone.utc)+d.timedelta(hours=8,days=int(sys.argv[1]))).date())" "$1"; }
B=http://localhost:3300; M=http://localhost:4500; J='content-type: application/json'; S=sakay-rentals
ev(){ curl -s $M/_dump | python3 -c "import json,sys; d=json.load(sys.stdin); ev=d['calendars'][0]['events']; [print('   ',e['status'][:4], e.get('summary','')[:60], e['start'].get('dateTime',e['start'].get('date'))[:16]) for e in ev if ($1)]"; }
st(){ curl -s -b "$CK/owner" $B/api/t/$S/owner/state | python3 -c "import json,sys; d=json.load(sys.stdin); print('  issues:',[i['summary'][:28]+' => '+i['message'][:90] for i in d['syncIssues']]); [print('  booking',b['id'],b['source'],b['status'],b['customerName'],b['start'][:16]) for b in d['bookings'] if ($1)]"; }
sync(){ curl -s -b "$CK/owner" -X POST $B/api/t/$S/owner/google/sync; echo; }
curl -s -c "$CK/owner" -X POST $B/api/t/$S/owner/login -H "$J" -d '{"pin":"1234"}' >/dev/null
curl -s -L -b "$CK/owner" -c "$CK/owner" -o /dev/null -w "connect landed: %{url_effective}\n" $B/api/t/$S/owner/google/connect; sleep 3
D=$(day 25); D2=$(day 26); V1=$(day 28); V2=$(day 29)
echo "A. Portal booking -> Google:"; REF=$(curl -s -X POST $B/api/t/$S/bookings -H "$J" -d "{\"carId\":\"car_city\",\"start\":\"${D}T09:00:00+08:00\",\"end\":\"${D2}T09:00:00+08:00\",\"customerName\":\"Portal Renter\",\"customerPhone\":\"09171112222\"}" | python3 -c "import json,sys;print(json.load(sys.stdin)['ref'])"); sleep 2; ev "'Portal Renter' in e.get('summary','')"
echo "B. Confirm in Garahe:"; curl -s -b "$CK/owner" -X PATCH $B/api/t/$S/owner/bookings/$REF -H "$J" -d '{"status":"confirmed"}' >/dev/null; sleep 2; ev "'Portal Renter' in e.get('summary','')"
echo "C. Owner adds 'Toyota Vios – Juan (FB)' in Google:"; OID=$(curl -s -X POST $M/_owner/new -H "$J" -d "{\"summary\":\"Toyota Vios – Juan (FB)\",\"start\":{\"dateTime\":\"${V1}T08:00:00+08:00\"},\"end\":{\"dateTime\":\"${V2}T08:00:00+08:00\"}}" | python3 -c "import json,sys;print(json.load(sys.stdin)['id'])"); sync; st "b['source']=='google'"
echo -n "   portal refuses Vios on those dates: "; curl -s -o /dev/null -w "%{http_code}\n" -X POST $B/api/t/$S/bookings -H "$J" -d "{\"carId\":\"car_vios\",\"start\":\"${V1}T10:00:00+08:00\",\"end\":\"${V1}T18:00:00+08:00\",\"customerName\":\"X\",\"customerPhone\":\"09170000000\"}"
echo "D. Owner adds clashing 'Honda City RS - Maria' + 'Dentist':"
curl -s -X POST $M/_owner/new -H "$J" -d "{\"summary\":\"Honda City RS - Maria\",\"start\":{\"dateTime\":\"${D}T12:00:00+08:00\"},\"end\":{\"dateTime\":\"${D}T20:00:00+08:00\"}}" >/dev/null
curl -s -X POST $M/_owner/new -H "$J" -d "{\"summary\":\"Dentist\",\"start\":{\"dateTime\":\"${D}T12:00:00+08:00\"},\"end\":{\"dateTime\":\"${D}T13:00:00+08:00\"}}" >/dev/null
sync; st "b['customerName'] in ('Maria',)"; sleep 1; ev "'Maria' in e.get('summary','')"
echo "E. Owner drags a Garahe-made event in Google:"; EID=$(curl -s $M/_dump | python3 -c "import json,sys; d=json.load(sys.stdin); print([e['id'] for e in d['calendars'][0]['events'] if 'Portal Renter' in e.get('summary','')][0])")
curl -s -X PATCH $M/_owner/$EID -H "$J" -d "{\"start\":{\"dateTime\":\"${D}T15:00:00+08:00\"}}" >/dev/null; sync; sleep 1; ev "'Portal Renter' in e.get('summary','')"; st "False"
echo "F. Owner moves their Juan event to another day (free) -> booking follows:"; N1=$(day 31); N2=$(day 32)
curl -s -X PATCH $M/_owner/$OID -H "$J" -d "{\"start\":{\"dateTime\":\"${N1}T08:00:00+08:00\"},\"end\":{\"dateTime\":\"${N2}T08:00:00+08:00\"}}" >/dev/null; sync >/dev/null; st "b['source']=='google'"
echo "G. Owner deletes Juan event -> booking cancelled:"; curl -s -X DELETE $M/_owner/$OID >/dev/null; sync >/dev/null; st "b['source']=='google'"
echo "H. Cancel Portal Renter in Garahe -> Google event removed:"; curl -s -b "$CK/owner" -X PATCH $B/api/t/$S/owner/bookings/$REF -H "$J" -d '{"status":"cancelled"}' >/dev/null; sleep 2; ev "'Portal Renter' in e.get('summary','')"
echo "I. Clash freed (Portal Renter cancelled) -> Maria retried:"; sync; st "b['customerName']=='Maria'"; sleep 1; ev "'Maria' in e.get('summary','')"; echo "I2. Idempotent:"; sync; sync
echo "J. All-day owner event 'Montero'? (no such car in Sakay) and all-day Fortuner block:"; F1=$(day 35); F2=$(day 37)
curl -s -X POST $M/_owner/new -H "$J" -d "{\"summary\":\"Fortuner PMS\",\"start\":{\"date\":\"$F1\"},\"end\":{\"date\":\"$F2\"}}" >/dev/null; sync >/dev/null; st "b['customerName']=='PMS'"
echo "K. Cron:"; curl -s -o /dev/null -w "  no secret %{http_code}\n" $B/api/cron/google-sync; curl -s -H "authorization: Bearer cronsecret" $B/api/cron/google-sync; echo
echo "L. Webhook with bad token:"; curl -s -o /dev/null -w "  %{http_code}\n" -X POST $B/api/google/webhook -H "x-goog-channel-token: nope" -H "x-goog-channel-id: x"
echo "M. Disconnect:"; curl -s -b "$CK/owner" -X POST $B/api/t/$S/owner/google/disconnect; echo; curl -s -b "$CK/owner" $B/api/t/$S/owner/state | python3 -c "import json,sys; print('  ', json.load(sys.stdin)['google'])"
echo "N. Other tenant untouched:"; curl -s -c "$CK/other" -X POST $B/api/t/bayani-rentals/owner/login -H "$J" -d '{"pin":"1234"}' >/dev/null; curl -s -b "$CK/other" $B/api/t/bayani-rentals/owner/state | python3 -c "import json,sys; print('  ', json.load(sys.stdin)['google'])"

#!/bin/sh
# 로또 주간노트 release 서명 키스토어 생성 (작업실 로컬 전용 — 공개 저장소에 절대 커밋하지 말 것)
set -eu
cd "$(dirname "$0")/../keystore"
PW=$(python3 -c "import secrets,string; a=string.ascii_letters+string.digits; print(''.join(secrets.choice(a) for _ in range(28)))")
printf '%s' "$PW" > keystore-password.txt
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.tmp.pem -out cert.tmp.pem \
  -days 10950 -subj "/CN=Piggmong Lab/C=KR/O=Piggmong Lab/OU=Lotto Weekly Note" >/dev/null 2>&1
openssl pkcs12 -export -inkey key.tmp.pem -in cert.tmp.pem -name lotto-weekly \
  -out lotto-weekly-release.p12 -passout file:keystore-password.txt
rm -f key.tmp.pem cert.tmp.pem
# GitHub Actions Secret ANDROID_SIGNING 값 (한 덩어리)
{
  printf 'B64:'
  openssl base64 -A -in lotto-weekly-release.p12
  printf '\nPASS:%s\nALIAS:lotto-weekly\n' "$PW"
} > ANDROID_SIGNING.txt
echo "keystore created: $(ls -l lotto-weekly-release.p12 | awk '{print $5}') bytes"

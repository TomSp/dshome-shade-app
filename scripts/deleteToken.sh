#!/usr/bin/env bash
set -euo pipefail

dss_host=192.168.1.3

username=$(secret-tool lookup keypassXC ~/kee/TomsKee.kdbx |  keepassxc-cli show -s ~/kee/TomsKee.kdbx 'DSS digitalstrom' -a 'UserName'  2>/dev/null)
password=$(secret-tool lookup keypassXC ~/kee/TomsKee.kdbx |  keepassxc-cli show -s ~/kee/TomsKee.kdbx 'DSS digitalstrom' -a 'Password'  2>/dev/null)

#TOKEN=$(curl -s --insecure "https://192.168.1.3:8080/json/system/login?user=${USERNAME}&password=${PASSWD}" | jq -r '.result.token');
#echo $TOKEN


read -r -s -p 'Pending application token: ' app_token
printf '\n' >&2
if [[ ! $app_token =~ ^[[:xdigit:]]+$ ]]; then
  printf 'Enter a hexadecimal application token.\n' >&2
  exit 1
fi

encode_parameter() {
  printf '%s' "$1" | jq -sRr @uri
}

dss_get() {
  # Pass the URL on stdin to keep credentials and tokens out of curl's arguments.
  printf 'url = "https://%s:8080%s?%s"\n' "$dss_host" "$1" "$2" |
    curl "${curl_options[@]}" --config -
}

login_query="user=$(encode_parameter "$username")&password=$(encode_parameter "$password")"
if ! session_token=$(dss_get /json/system/login "$login_query" |
  jq -er 'select(.ok == true) | .result.token | strings | select(length > 0)'); then
  printf 'DSS login failed.\n' >&2
  exit 1
fi
unset password login_query

pending_path="/system/security/applicationTokens/pending/$app_token"
remove_query="path=$(encode_parameter "$pending_path")&token=$(encode_parameter "$session_token")"
if ! dss_get /json/property/remove "$remove_query" | jq -e '.ok == true' >/dev/null; then
  printf 'The DSS did not remove the pending application token.\n' >&2
  exit 1
fi

printf 'Pending application token removed.\n'

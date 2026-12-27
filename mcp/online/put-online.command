#!/bin/zsh
# Puts __WHAT__ on the internet, in your own Cloudflare account. Double-click it.
# Double-click it again after a change: the new version takes the place of the old one, at the same address.
# To take it offline: dash.cloudflare.com, Workers & Pages, __NAME__, Settings, Delete.
cd "${0:A:h}" || exit 1
for f in ~/.zprofile ~/.zshrc; do [ -f $f ] && source $f >/dev/null 2>&1; done
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.homebrew/bin" WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
own="__OWN__"                                       # an address of your own domain; empty: workers.dev
ends() { print "\n$1\n"; read -k1 -s "?Press any key to close this."; print; exit ${2:-1}; }
enough() { node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 19) ? 0 : 1)' 2>/dev/null; }
enough || ends "This needs Node 22.19 or newer. Here is: $(node -v 2>/dev/null || print none). Send this line to Claude."
tool() { npx --yes wrangler@4.177.0 "$@"; }          # Cloudflare's own program, from npm

# only what is needed: your account's name, and Workers. With an own address also: read the list of your domains, and
# give the Worker its address. Not the tunnel, not the website, and an address that is in use is not taken without asking
rights=(account:read user:read workers_scripts:write ${own:+workers_routes:write} ${own:+zone:read})
print "1 of 3   Cloudflare's program (the first time, this takes a minute)"
who=$(tool whoami 2>&1); ask=
grep -qi "not authenticated\|not logged in" <<< "$who" && ask=1
[ -n "$own" ] && ! { grep -q "workers_routes.*write" <<< "$who" && grep -q "zone.*read" <<< "$who"; } && ask=1
if [ -n "$ask" ]; then
  print "2 of 3   Sign in: your browser opens. Look that the account is yours, then allow it."
  tool login --scopes $rights || ends "The sign-in did not finish. Double-click this file to try again."
else print "2 of 3   You are signed in."; fi

print "3 of 3   Putting it online"
out=$(mktemp); WRANGLER_OUTPUT_FILE_PATH=$out tool deploy || ends "It did not go online completely. Copy the text above and send it to Claude."
url=$(grep -o 'https://[a-z0-9.-]*workers\.dev' $out | head -1); rm -f $out; [ -n "$own" ] && url="https://$own"
[ -n "$url" ] || ends "It went online, but the address is not here. Copy the text above and send it to Claude."
print -n "\nWaiting for the address (a new one can take a few minutes)"; ok=; for i in {1..80}; do curl -fsS -o /dev/null --max-time 5 "$url/" 2>/dev/null && { ok=1; break; }; print -n .; sleep 3; done
print -r -- "$url" > address.txt
[ -n "$ok" ] || ends "It is online, but $url does not answer yet. Wait some minutes, then open it in your browser. Tell Claude if it still does not answer."
if [ -d app ]; then open "$url/start"; ends "WeaveAid is online: $url
Next: the page that just opened, $url/start . Open it on your iPad and iPhone too." 0; fi
ends "The link is online: $url
Next: tell Claude. It tests the link, and then the new version can go to GitHub." 0

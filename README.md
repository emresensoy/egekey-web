# EgeKey control panel

[![CI](https://github.com/emresensoy/egekey-web/actions/workflows/ci.yml/badge.svg)](https://github.com/emresensoy/egekey-web/actions/workflows/ci.yml)

Demo video (3:28): https://youtu.be/ytmAKdV_KSU

Web panel at https://egekey.egerobotics.com where a user, on T3N testnet:

1. signs in to Terminal 3 with email (OTP; same identity as their claim-page account) or a browser wallet,
2. seals a record into the vault contract `z:a82fb7e08b1630c5ef1df746fe40663887f77951:vault`,
3. allows or revokes the EgeKey agent "Vault Checker" (`check` only, no egress),
4. previews the yes/no answers the agent would get, and
5. reads the activity log of calls made by them or on their behalf.

Everything runs in the browser with `@terminal3/t3n-sdk`; there is no backend and no key on the
server. Each call is paid from the user's own T3N credits.

## Develop and test

```
npm install
npm run dev        # http://localhost:5173, /t3n proxied to the testnet node
npm run build
npm test           # headless Chromium against testnet; needs T3N_API_KEY (spends a few credits)
```

`npm test` signs in with a fake wallet holding `T3N_API_KEY`, seals the example record, runs the
pre-check, revokes and re-allows the agent, reads the log, and checks the zero-credit message with
a fresh key. It leaves the account as it found it. Set `PANEL_URL` to test a deployed copy.

## Deploy

```
deploy/deploy.sh                 # build and rsync dist/ to /var/www/egekey
```

nginx site: `deploy/nginx-egekey.conf` → `/etc/nginx/sites-available/egekey`. It serves the build,
sets the CSP and relays `/t3n/` to `cn-api.sg.testnet.t3n.terminal3.io`, because the node sends no
CORS headers. The relay passes the load balancer's `GCLB` affinity cookie, scoped to `/t3n/`:
without it a session lands on another node and fails with "Session not found". Browsers allow Web
Crypto only on HTTPS; the certificate is from `certbot --nginx -d egekey.egerobotics.com` (auto-renewed).

## Demo video assets

`video/render-cards.ts` renders the title cards and the architecture diagram (`video/cards.html`) to
1920x1080 PNGs. `video/terminal-clip.ts` runs a command for real, saves its timed output as JSON and
records a terminal-style replay as MP4 (waits capped at 1.2 s; `--replay` re-renders without running).
`test/demo-clip.ts` records the panel walkthrough from the live site.

## License

Original EgeKey code in this repository is licensed under the source-available evaluation terms; see [LICENSE](LICENSE). Third-party components retain their own licenses and notices. This license does not extend to separate EgeKey hardware, firmware or other repositories.

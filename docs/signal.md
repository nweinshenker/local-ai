# Talk to Hermes on Signal

Message your agent from your phone, and get its scheduled reports there, over Signal instead of a Telegram bot. Signal is end-to-end encrypted and needs no bot account: Hermes joins your own Signal account as a linked device, like Signal Desktop does.

```bash
bash scripts/setup-signal.sh                      # your everyday Hermes (~/.hermes)
bash scripts/setup-signal.sh worker               # or an always-on agent
bash scripts/setup-signal.sh --disable-telegram   # and switch the Telegram bot off
```

## Not the Docker REST API

Hermes's Signal page links to [bbernhard/signal-cli-rest-api](https://github.com/bbernhard/signal-cli-rest-api), but Hermes can't talk to that container. Checked on Dec 14, 2026 in both sources:

| | Offers | Hermes calls |
| --- | --- | --- |
| signal-cli-rest-api (Docker) | `/v1/...`, `/v2/send`, `/v1/receive` | none of these |
| signal-cli's own daemon (`signal-cli daemon --http`) | `/api/v1/check`, `/api/v1/events`, `/api/v1/rpc` | exactly these |

Both wrap the same program, [signal-cli](https://github.com/AsamK/signal-cli). So this setup runs signal-cli directly, which is also what Hermes's own Signal guide does. It needs no Docker, which matters on a 16 GB Mac. The steps of the REST API's guide map across like this:

| REST API guide | Here |
| --- | --- |
| `docker run ... bbernhard/signal-cli-rest-api` | `brew install signal-cli`, kept running by a launchd service |
| Open `/v1/qrcodelink?device_name=signal-api` and scan | `signal-cli link`, shown as a QR code in the Terminal |
| Port 8080 | Port 8090, since 8080 and 8081 are taken here. Change with `SIGNAL_PORT=` |
| `curl .../v2/send` to test | Send "hello" to Note to Self |

## What the script does

Each step is skipped if it's already done. It uses no sudo, and it never deletes anything.

1. Installs `signal-cli` and `qrencode` with Homebrew.
2. Asks for your Signal number and links signal-cli to it. You scan a QR code on your phone: **Signal > Settings > Linked devices > Link new device**.
3. Installs the launchd service `local-ai.signal-cli`, which runs signal-cli on `127.0.0.1:8090`. Only programs on this Mac can reach it.
4. Backs up the Hermes home's `.env`, then sets `SIGNAL_HTTP_URL`, `SIGNAL_ACCOUNT`, `SIGNAL_ALLOWED_USERS` and `SIGNAL_HOME_CHANNEL`. The last two are set to your own number: only you can talk to it, and jobs that deliver to `signal` message you.
5. With `--disable-telegram`, turns the Telegram bot off by commenting out its `TELEGRAM_BOT_TOKEN` line. The token stays in the file; remove the `#` to turn it back on. It also lists any scheduled jobs that still deliver to Telegram, with the command to move each.

`DRY_RUN=1 bash scripts/setup-signal.sh` prints all of this without changing anything.

Then restart the gateway (the script prints the command) and send **hello** to **Note to Self** in Signal. Hermes answers in the same conversation. On a local model the first reply can take a minute or two.

## Using it

- **Chat:** write in Note to Self. Slash commands such as `/new` and `/skills pending` work there.
- **Approvals:** when a chat needs a risky command, Hermes sends it to you and waits for **yes** or **no**. Scheduled runs still refuse risky commands, because nobody is assumed to be there.
- **Reports from scheduled jobs:** `bash scripts/agent.sh worker cron edit goal-loop --deliver signal` sends each run's reply to you. Leave it on `local` if hourly messages are too many.

## Limits and safety

- **One Signal account, one Hermes home.** Hermes locks the number so two gateways can't both use it. To move it, run the script for the other home and comment out the `SIGNAL_*` lines in the first.
- **It receives your account's messages.** A linked device gets everything your account does. Hermes ignores all senders but those in `SIGNAL_ALLOWED_USERS`, and groups stay off unless you set `SIGNAL_GROUP_ALLOWED_USERS`. Don't set `SIGNAL_ALLOW_ALL_USERS`.
- **Whoever can write as you can instruct the agent.** That's your phone and your other linked devices. The approvals and the sandbox still apply to what it can then do.
- **signal-cli's keys** live in `~/.local/share/signal-cli`. The sandbox blocks the agents from reading that folder.
- **Upkeep.** Signal drops linked devices that go unused for a while, and signal-cli needs updating as Signal changes (`brew upgrade signal-cli`). If messages stop, look at `~/Library/Logs/local-ai-signal-cli.log` and run the script again to re-link.
- **signal-cli is unofficial**, not supported by Signal, and GPL-licensed. Check its licence yourself before building a product on it.

## Tested

On Linux on Dec 14, 2026, against Hermes built from source, a stand-in signal-cli service and a stand-in model: the script wrote the settings and switched a Telegram token off; the gateway, inside the sandbox, connected to Signal; a simulated Note to Self message reached the local model; and Hermes sent the reply back. Not tested: the real signal-cli, the QR linking, and the launchd service, which need your phone and your Mac.

## Sources

Hermes Agent `apps/docs/content/en/user-guide/messaging/signal.md` and `plugins/platforms/signal/adapter.py`; signal-cli-rest-api `README.md` and `src/main.go`. Both read Dec 14, 2026.

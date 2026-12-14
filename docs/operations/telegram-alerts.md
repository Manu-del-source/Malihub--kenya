# Private Telegram admin alerts

The bot is an **outbound-only** channel. It cannot run MaliHub admin commands, query customer records or authorize payments. Telegram alerts omit customer names, emails, phone numbers, addresses and support message content. Admin record links still require MaliHub administrator authentication.

## Operator setup (one time)
1. Create a bot with official Telegram @BotFather. Open its private chat and send `/start`. Keep its API token secret.
2. On your own trusted machine, obtain the intended private chat ID using the following standard-library Python snippet. It prompts for the token without echoing it or putting it in shell history. Do not use a public chat-ID lookup website or third-party bot. If multiple private chat IDs appear, send a distinctive new message to your bot and identify the corresponding ID yourself. Only your own private chat is permitted.

```python
import getpass, json, re, urllib.request
token = getpass.getpass("BotFather token: ").strip()
if not re.fullmatch(r"\d{5,20}:[A-Za-z0-9_-]{20,100}", token):
    raise SystemExit("Invalid token format")
try:
    with urllib.request.urlopen(
        "https://api.telegram.org/bot" + token + "/getUpdates", timeout=15
    ) as reply:
        result = json.load(reply)
    if not result.get("ok"):
        raise ValueError()
except Exception:
    raise SystemExit("Unable to read updates. Check the token and send a fresh /start.")
for update in result["result"]:
    chat = update.get("message", {}).get("chat", {})
    if chat.get("type") == "private":
        print("Private chat ID:", chat["id"])
```

3. In Vercel → MaliHub → Settings → Environment Variables, add **Production only**:
   - `TELEGRAM_BOT_TOKEN` — mark sensitive and paste the BotFather token.
   - `TELEGRAM_ADMIN_CHAT_ID` — your private numeric chat ID.
   Keep both server-side, without `NEXT_PUBLIC_`. Do not paste a token into a chat, GitHub, logs or browser address bar.
4. Merge the PR after checks pass; the normal production deployment must apply the Prisma migration and load the settings. If settings are added after the merge they take effect on a subsequent normal production deployment.
5. Visit `/admin/alerts`. The configured badge checks credentials are present and correctly shaped; it does not prove they are valid. Create a controlled new test account or test checkout, verify the event shows as sent and Telegram actually displays it. Enable Telegram notifications on the phone and unmute the bot.

## Delivery
- The migration queues newly created accounts, pending orders, provider-verified Paystack successes and new MaliBot human-support tickets inside the same database transaction. No historical backfill or test sale is manufactured.
- Existing web push remains unchanged. A post-commit drain attempts delivery after signup, checkout, verified payment and support; the existing daily authenticated maintenance cron retries due records. The admin's Alerts page also offers manual retries for due records. A temporary provider outage cannot erase the outbox entry.
- Retries use exponential backoff capped at one hour (or Telegram's requested rate-limit delay), with an atomic two-minute lease. Telegram does not provide a send-message idempotency key: a rare crash between a successful send and the database acknowledgement can duplicate a message. The business event itself is deduplicated.
- No alerts are sent until credentials are configured. Pending records created after the migration will be eligible for sending once configured; no earlier records are imported.
- Sent means the Bot API accepted the alert, not that the phone displayed or read it. When the bot is blocked, rate-limited, or misconfigured the event remains pending with a sanitized failure category.
- On credential rotation, revoke the old bot token via BotFather and update the production setting. To disable the integration, remove either setting; the durable event log remains.

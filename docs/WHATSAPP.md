# StatusGuard × WhatsApp

The customer-confirmation chatbot can run **inside real WhatsApp** through the
Meta WhatsApp Cloud API, in addition to the web chatbot at
`/confirm/[trackingId]`.

```
Ops console ──POST /api/whatsapp/send──► Meta Cloud API ──► consignee's WhatsApp
                                                            │
Consignee replies (button or "1")                           │
                                                            ▼
Ops console ◄── confirmation + exception ◄── /api/whatsapp/webhook ◄── Meta
```

The webhook stores every message, maps the reply onto a known answer
(`1/2/3`, *"yes"*, or a quick-reply button), records it with channel
`WHATSAPP`, runs the **same mismatch rules** as the web channel, and answers
in-thread.

---

## 1. One-time Meta setup

You need a Facebook account. Business verification is **not** required for
testing — development mode + test numbers is enough for a demo.

### 1.1 Create the app

1. Open <https://developers.facebook.com/apps> → **Create App**.
2. Choose app type **Business**, give it any name (e.g. `statusguard`), skip
   the optional business account prompt.
3. In the dashboard, click **Add products** → **WhatsApp** → **Set up**.

### 1.2 Get your credentials

Open **WhatsApp → API Setup** and copy:

| Value | Where it goes |
|---|---|
| **Phone number ID** (a long number) | `WHATSAPP_PHONE_NUMBER_ID` |
| **Temporary access token** (24h, for first tests) | `WHATSAPP_TOKEN` |
| **Test phone numbers** — add up to 5 numbers that can receive messages | — |

For anything beyond a quick test, mint a **permanent token**:

1. <https://business.facebook.com/settings/users> → **System users** → **Add**.
2. Assign the app and the WhatsApp account as assets.
3. Generate a token with `whatsapp_business_messaging` and
   `whatsapp_business_management`.
4. Set it as `WHATSAPP_TOKEN`.

### 1.3 Configure the webhook

In **WhatsApp → Configuration → Webhook**:

| Field | Value |
|---|---|
| Callback URL | `https://statusguard.onrender.com/api/whatsapp/webhook` |
| Verify token | Any random string you invent — this becomes `WHATSAPP_VERIFY_TOKEN` |
| Subscriptions | Tick **messages** |

Press **Verify and save** — Meta calls your app's `GET` handshake and expects
the challenge echoed back, which this app does automatically once the verify
token matches.

### 1.4 App secret (webhook signature)

**Settings → Basic → App Secret**. This is `WHATSAPP_APP_SECRET`. With it set,
every webhook `POST` is checked against Meta's
`x-hub-signature-256` HMAC, so nobody can forge confirmations or raise fake
exceptions by calling the URL directly. **Strongly recommended.**

---

## 2. Environment variables

Set these in **Render → statusguard → Environment** (then save; the service
redeploys):

| Variable | Required | Notes |
|---|---|---|
| `WHATSAPP_TOKEN` | ✅ | Permanent System User token (or the temporary one while testing) |
| `WHATSAPP_PHONE_NUMBER_ID` | ✅ | From API Setup |
| `WHATSAPP_VERIFY_TOKEN` | ✅ | The random string you entered in 1.3 |
| `WHATSAPP_APP_SECRET` | ✅ | Enables webhook signature verification |
| `WHATSAPP_TEMPLATE_NAME` | optional | Approved template used to re-open a closed 24h window |

Without `WHATSAPP_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` the feature simply
reports **Not configured** in the ops console and the web chatbot keeps
working — nothing else breaks.

---

## 3. Send a confirmation

1. Sign in at `/login` (`admin` / `StatusGuard@2026`).
2. Open **Shipments → any shipment**.
3. In the **WhatsApp confirmation** panel, set the destination number and
   press **Send prompt**.
4. The consignee receives the message in WhatsApp with three reply buttons
   (or replies `1`, `2`, `3` if the buttons are unavailable).
5. The reply appears in the thread panel, is recorded under **Customer
   confirmations**, and raises an exception if it contradicts the scan.

> **Development mode only allows registered test numbers.** Add your phone
> under API Setup → *To* before sending, and use it as the destination.

---

## 4. Going live

1. **Business verification** in Meta Business Settings (typically a few days).
2. Create and get a **message template approved** for the confirmation prompt,
   set its name as `WHATSAPP_TEMPLATE_NAME`. Templates are mandatory to start
   a conversation with someone outside the 24-hour window.
3. Swap the temporary token for a permanent System User token.
4. Remove test numbers.

Until then, the send endpoint returns a clear error with the relevant hint
rather than failing silently.

---

## 5. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `403 Verification token mismatch` | `WHATSAPP_VERIFY_TOKEN` differs from the string entered in the Meta webhook dialog |
| `401 Invalid signature` | `WHATSAPP_APP_SECRET` wrong, or the body was modified in transit |
| Error `131026` / `131030` / `131047` | 24-hour window closed → use a test number, or send an approved template |
| Error `131021` / `131049` / `132000` | Recipient not reachable in development mode → register it as a test number |
| Error `190` | Access token expired or lacks permissions → regenerate |
| Webhook never fires | URL must be HTTPS and publicly reachable; check **App Dashboard → Webhook → Recent callbacks** |
| Replies arrive but no confirmation is recorded | The inbound number did not match any shipment — send the prompt first so the conversation is linked |

Logs are on the Render service page under **Logs**; inbound/outbound messages
are also stored in the `WhatsAppMessage` table and shown in the thread panel.

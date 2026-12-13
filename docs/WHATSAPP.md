# StatusGuard × delivery messaging (SMS & WhatsApp)

StatusGuard uses SMS and WhatsApp for **outbound delivery messages only**:
the doorstep OTP and handover updates. There is no chatbot and no automated
reply handling — inbound consignee messages are verified, recorded against the
last shipment conversation and shown to operations as a read-only message log.

Two providers are supported behind one interface:

| | **Twilio** (recommended to start) | **Meta Cloud API** |
|---|---|---|
| Accounts needed | Twilio only | Facebook developer + WhatsApp Business |
| Verification | Recipient joins a sandbox | Business verification for production |
| Good for | Demo / pilot | Production |

Twilio wins when both are configured. The active provider is chosen from the
environment variables.

```
Last-mile handover
        │
        ▼
deliverOtp()  ──1. SMS──► Twilio ──► consignee's phone
        │
        └────────2. WhatsApp──► Twilio / Meta ──► consignee's WhatsApp
        │
        ▼
Shipment.otpChannel / otpSentAt / otpError
        │
        ▼
Customer tracking page reveals the real OTP while OUT_FOR_DELIVERY,
so a failed carrier message never blocks the doorstep handover.

Consignee replies ──► /api/whatsapp/webhook ──► WhatsAppMessage log (ops only)
```

The OTP is generated per order at checkout and stored on the shipment. Delivery
is attempted automatically when the hub hands the parcel to the last-mile
associate. The customer tracking page (`/track/<orderNumber>`) also shows the
code and offers a **Resend code** button while the parcel is out for delivery.

---

## Path A — Twilio (fastest)

### A1. Create the account

1. Sign up at <https://www.twilio.com/try-twilio> (free trial).
2. Open the **Console** and copy from the dashboard:
   - **Account SID** → `TWILIO_ACCOUNT_SID`
   - **Auth Token** (click *Show*) → `TWILIO_AUTH_TOKEN`

### A2. Join the WhatsApp sandbox

1. Console → **Messaging → Try WhatsApp → Sandbox**.
2. Note the sandbox sender (e.g. `+1 415 523 8886`) → `WHATSAPP_FROM`
   (optional — the app defaults to `whatsapp:+14155238886`).
3. From **your own WhatsApp**, send `join <code>` to that number. The code is
   shown in the sandbox panel. Your number is now allowed to receive messages.

> Trial accounts can only message numbers that have joined the sandbox, and
> can only **send pre-approved templates** — free-form text is rejected with
> `21654`. Production sending requires a WhatsApp Business number (Path B, or
> a Twilio-attached WABA).

### A3. Point the inbound webhook at StatusGuard

In the same sandbox panel, set **"When a message comes in"** to:

| Field | Value |
|---|---|
| URL | `https://statusguard.onrender.com/api/whatsapp/webhook` |
| Method | `HTTP POST` |

Save. Twilio signs every callback with `X-Twilio-Signature`; the app verifies
it with your Auth Token, so forged messages are rejected with `401`. Inbound
messages are recorded for operations — the app never auto-replies.

### A4. Choose the OTP template (`TWILIO_OTP_CONTENT_SID`)

Trial accounts must send WhatsApp as a **Content Template**. The trial panel
(**Messaging → Try WhatsApp**) lists ten templates; the OTP path needs one with
a single variable. The built-in **2FA** template is the recommended choice:

| Template | SID | Reads |
|---|---|---|
| `2fa` | `HX25161c213d71bb75e073ead06f38fbbd` | "Your verification code is 482913…" |

Set `TWILIO_OTP_CONTENT_SID` to that `HX…` SID. The app fills variable `1`
with the real delivery OTP. The generic `TWILIO_CONTENT_SID` template is **not**
used for OTPs.

On a full Twilio account, leave the variable unset and the app sends plain
`Body` text instead.

### A5. SMS sender

Twilio WhatsApp senders cannot send SMS. Set `TWILIO_SMS_FROM` to an
SMS-capable Twilio number (E.164, e.g. `+12025550123`). On a trial account the
recipient must also be a **verified caller ID** (Phone Numbers → Verified
Caller IDs), otherwise Twilio rejects the SMS with `21608`.

If `TWILIO_SMS_FROM` is not set, the app falls back to the digits of
`WHATSAPP_FROM` — useful when that number is SMS-capable, otherwise leave it
unset and rely on WhatsApp or the tracking-page reveal.

### A6. Environment variables (Render → statusguard → Environment)

| Variable | Required | Notes |
|---|---|---|
| `TWILIO_ACCOUNT_SID` | ✅ | Starts with `AC` |
| `TWILIO_AUTH_TOKEN` | ✅ | Also used to verify inbound signatures |
| `WHATSAPP_FROM` | optional | Defaults to `whatsapp:+14155238886` |
| `TWILIO_OTP_CONTENT_SID` | trial ✅ | `HX…` 2FA/OTP template used for WhatsApp OTP delivery |
| `TWILIO_SMS_FROM` | optional | SMS-capable Twilio number for the primary OTP channel |
| `WEBHOOK_BASE_URL` | optional | Public base URL used to verify inbound signatures when the proxy hides it (e.g. `https://statusguard.onrender.com`); Render's `RENDER_EXTERNAL_HOSTNAME` is used automatically |

Saving redeploys the service.

---

## Path B — Meta WhatsApp Cloud API

Needed for production: approved templates and sending to anyone rather than
sandbox participants.

### B1. Create the app

1. <https://developers.facebook.com/apps> → **Create App** → type **Business**.
2. Dashboard → **Add products** → **WhatsApp** → **Set up**.

### B2. Credentials

From **WhatsApp → API Setup**:

| Value | Where it goes |
|---|---|
| **Phone number ID** | `WHATSAPP_PHONE_NUMBER_ID` |
| **Access token** (temporary; mint a permanent System User token for real use) | `WHATSAPP_TOKEN` |
| **Test phone numbers** (up to 5) | — |

Permanent token: Business Settings → **System users** → add user → assign the
app + WhatsApp account → generate with `whatsapp_business_messaging` and
`whatsapp_business_management`.

### B3. Webhook

**WhatsApp → Configuration → Webhook**:

| Field | Value |
|---|---|
| Callback URL | `https://statusguard.onrender.com/api/whatsapp/webhook` |
| Verify token | Any random string → `WHATSAPP_VERIFY_TOKEN` |
| Subscriptions | Tick **messages** |

**Settings → Basic → App Secret** → `WHATSAPP_APP_SECRET` (enables
`x-hub-signature-256` verification — strongly recommended).

### B4. Environment variables

| Variable | Required | Notes |
|---|---|---|
| `WHATSAPP_TOKEN` | ✅ | System User token |
| `WHATSAPP_PHONE_NUMBER_ID` | ✅ | From API Setup |
| `WHATSAPP_VERIFY_TOKEN` | ✅ | Must match B3 |
| `WHATSAPP_APP_SECRET` | ✅ | Webhook signature verification |
| `WHATSAPP_OTP_TEMPLATE` | optional | Approved authentication/OTP template name; used when the 24-hour session is closed |

> If both providers are configured, **Twilio wins**. Remove the Twilio
> variables to fall back to Meta.

---

## How the OTP is delivered

1. The customer places an order at `/store`; an OTP is generated and stored on
   the linked shipment.
2. The supplier dispatches, the hub receives and then hands the parcel to the
   last-mile associate (`partner/action`). That handover calls
   `queueOtpDelivery()`.
3. `deliverOtp()` normalises the consignee number and tries **SMS first**, then
   **WhatsApp** (free-form inside the session window, or the approved OTP
   template).
4. The result is stored on the shipment: `otpChannel`, `otpSentAt` or `otpError`.
5. While the order is `OUT_FOR_DELIVERY`, the public tracking page shows the
   real code and a **Resend code** button (`POST /api/track/:orderNumber/otp`,
   rate-limited). This is the guaranteed demo path when carrier delivery fails.
6. The rider enters the code at the doorstep; `/api/status` verifies it through
   the validation pipeline before the delivery is applied.

Legacy seeded shipments (not linked to a marketplace order) keep their demo OTP
hint in the rider console. Order-linked shipments never expose the OTP to the
rider.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Invalid signature` (Twilio) | `TWILIO_AUTH_TOKEN` wrong, or the configured webhook URL differs from the URL requests arrive on. On Render `request.url` is the container bind address (`https://0.0.0.0:10000/...`), so the app also accepts the forwarded host, `RENDER_EXTERNAL_HOSTNAME` and `WEBHOOK_BASE_URL` — set `WEBHOOK_BASE_URL` if the URL still does not match |
| `403 Verification token mismatch` (Meta) | `WHATSAPP_VERIFY_TOKEN` ≠ the string entered in the Meta dialog |
| Twilio `21610` | Recipient opted out — they must message the sandbox number again |
| Twilio `21654` (ContentSid Required) | Trial account tried to send free-form text — set `TWILIO_OTP_CONTENT_SID` to the `HX…` 2FA template (A4) |
| Twilio `21655` (invalid ContentSid) | `TWILIO_OTP_CONTENT_SID` is not a template on this account — copy a fresh `HX…` SID from the trial panel |
| Twilio `21608` (unverified number) | Trial SMS recipient must be a verified caller ID, or use a full account |
| Twilio `63016` / `63024` | Sent outside the 24-hour window — recipient must message the Twilio number first, or use the approved OTP template |
| Twilio `572002` / `572003` | Trial numbers are assigned per verified recipient — `WHATSAPP_FROM` must be the WhatsApp-enabled number on Console → Messaging → Try WhatsApp, and the recipient must be verified or have joined the sandbox |
| Twilio `21211` / `21614` | Number not reachable, or has not joined the sandbox |
| Meta `131026` / `131047` | 24-hour window closed → use a test number or an approved template |
| Meta `190` | Access token expired or lacks permissions |
| OTP not received | Check `otpError` on the shipment / the tracking page banner. SMS is tried first; WhatsApp second. The code is always revealed on the tracking page while out for delivery. |
| Inbound messages not linked | The number must match the shipment's consignee phone, or have received an outbound message first. |

Logs: Render → **Logs**. Message history: the `WhatsAppMessage` table and the
**Delivery messages** panel on the shipment detail page.

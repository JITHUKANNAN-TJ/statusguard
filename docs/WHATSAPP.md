# StatusGuard × WhatsApp

The customer-confirmation chatbot can run **inside real WhatsApp**, in
addition to the web chatbot at `/confirm/[trackingId]`. Two providers are
supported behind one interface — pick whichever you have credentials for:

| | **Twilio** (recommended to start) | **Meta Cloud API** |
|---|---|---|
| Accounts needed | Twilio only | Facebook developer + WhatsApp Business |
| Verification | Recipient joins a sandbox | Business verification for production |
| Reply buttons | No — numbered replies (`1` / `2` / `3`) | Yes — interactive quick-reply buttons |
| Good for | Demo / pilot | Production |

Both share the same endpoints, the same confirmation rules and the same
thread panel; the active provider is chosen from the environment variables.

```
Ops console ──POST /api/whatsapp/send──► Twilio / Meta ──► consignee's WhatsApp
                                                                    │
Consignee replies ("1", "2", "3" or a button)                       │
                                                                    ▼
Ops console ◄── confirmation + exception ◄── /api/whatsapp/webhook ◄────┘
```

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
> `21654`. That is exactly what a demo needs; production sending requires a
> WhatsApp Business number (Path B, or a Twilio-attached WABA).

### A3. Point the inbound webhook at StatusGuard

In the same sandbox panel, set **"When a message comes in"** to:

| Field | Value |
|---|---|
| URL | `https://statusguard.onrender.com/api/whatsapp/webhook` |
| Method | `HTTP POST` |

Save. Twilio signs every callback with `X-Twilio-Signature`; the app verifies
it with your Auth Token, so forged replies are rejected with `401`.

### A4. Pick a template (`TWILIO_CONTENT_SID`)

Trial accounts must send WhatsApp as a **Content Template**, so the app needs
the SID of one to use. The trial panel (**Messaging → Try WhatsApp**) lists the
ten templates Twilio provides on trial accounts — all fixed text, no
variables. Copy the `HX…` SID of the one you want:

| Template | SID | Reads |
|---|---|---|
| `delivery_updates` | `HXa9d0fd6215858003e64aae6f151ea1e7` | "Your package is out for delivery, arriving by 5 PM today…" |
| `customer_support` | `HX7cf5a23fe00549e2ed931e272889fb49` | "Hi, this is Support. We received your message…" |
| `order_confirmation` | `HXac51c61af94371da7904a767b414c2fc` | "Thank you! Order #ORD87254 confirmed…" |
| `feedback_surveys` | `HX9c7d19f29439078cadf810b1ab49ad83` | "Thank you for your visit! Please rate…" |
| `appointment_reminders` | `HXfe5ab5f00277942d4d4200328b4d403c` | "Reminder: Appt Tue Oct 29, 3:00 PM…" |
| `2fa` | `HX25161c213d71bb75e073ead06f38fbbd` | "Your verification code is 482913…" |
| `account_alerts` | `HXb131895de71a093156d1062e878de57c` | "Alert: Your account balance is below $100…" |
| `internal_alerts` | `HX6a0f411e81d092c214c00d5e2727cc36` | "Alert: System downtime detected…" |
| `event_notifications` | `HX8dc9eea84231541b091557c47cc2a342` | "Reminder: Your event starts tonight at 7 PM…" |
| `marketing_promotions` | `HXd3d932e8cb4598189831c97250c43d17` | "FLASH SALE: 25% off today only!…" |

Leave the variable **unset** on a full account and the app sends plain `Body`
text instead — the numbered `1` / `2` / `3` prompt intact.

### A5. Environment variables (Render → statusguard → Environment)

| Variable | Required | Notes |
|---|---|---|
| `TWILIO_ACCOUNT_SID` | ✅ | Starts with `AC` |
| `TWILIO_AUTH_TOKEN` | ✅ | Also used to verify inbound signatures |
| `WHATSAPP_FROM` | optional | Defaults to `whatsapp:+14155238886` |
| `TWILIO_CONTENT_SID` | trial ✅ | `HX…` template for the outbound prompt |
| `TWILIO_REPLY_CONTENT_SID` | optional | `HX…` template for in-thread replies; falls back to `TWILIO_CONTENT_SID` |
| `WEBHOOK_BASE_URL` | optional | Public base URL used to verify inbound signatures when the proxy hides it (e.g. `https://statusguard.onrender.com`); Render's `RENDER_EXTERNAL_HOSTNAME` is used automatically |

Saving redeploys the service. The panel header then flips to **Connected**.

---

## Path B — Meta WhatsApp Cloud API

Needed for production: interactive buttons, approved templates, and sending
to anyone rather than sandbox participants.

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
| `WHATSAPP_TEMPLATE_NAME` | optional | Used to re-open a closed 24h window |

> If both providers are configured, **Twilio wins**. Remove the Twilio
> variables to fall back to Meta.

---

## Sending a confirmation

1. Sign in at `/login` (`admin` / `StatusGuard@2026`).
2. **Shipments → any shipment** → **WhatsApp confirmation** panel.
3. Set the destination number and press **Send prompt**.
4. The consignee replies `1`, `2` or `3` (Meta also offers buttons).
5. The reply appears in the thread, is recorded under **Customer
   confirmations**, and raises an exception if it contradicts the scan.

Without any provider configured the panel shows **Not configured** and the
web chatbot keeps working — nothing else breaks.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Invalid signature` (Twilio) | `TWILIO_AUTH_TOKEN` wrong, or the configured webhook URL differs from the URL requests arrive on. On Render `request.url` is the container bind address (`https://0.0.0.0:10000/...`), so the app also accepts the forwarded host, `RENDER_EXTERNAL_HOSTNAME` and `WEBHOOK_BASE_URL` — set `WEBHOOK_BASE_URL` if the URL still does not match |
| `403 Verification token mismatch` (Meta) | `WHATSAPP_VERIFY_TOKEN` ≠ the string entered in the Meta dialog |
| Twilio `21610` | Recipient opted out — they must message the sandbox number again |
| Twilio `21654` (ContentSid Required) | Trial account tried to send free-form text — set `TWILIO_CONTENT_SID` to an `HX…` template (A4) |
| Twilio `21655` (invalid ContentSid) | `TWILIO_CONTENT_SID` is not a template on this account — copy a fresh `HX…` SID from the trial panel |
| Twilio `63016` | Sent outside the 24-hour window — recipient must message the Twilio number first |
| Twilio `63024` | 24-hour session expired — recipient must message first |
| Twilio `572002` / `572003` | Trial numbers are assigned per verified recipient — `WHATSAPP_FROM` must be the WhatsApp-enabled number on Console → Messaging → Try WhatsApp, and the recipient must be verified or have joined the sandbox |
| Twilio `21211` / `21614` | Number not reachable, or has not joined the sandbox |
| Meta `131026` / `131047` | 24-hour window closed → use a test number or an approved template |
| Meta `190` | Access token expired or lacks permissions |
| Replies arrive but no confirmation recorded | The inbound number matched no shipment — send the prompt first so the conversation is linked |

Logs: Render → **Logs**. Message history: the `WhatsAppMessage` table and
the thread panel on the shipment page.

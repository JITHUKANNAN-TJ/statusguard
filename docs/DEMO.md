# StatusGuard — 7-minute demo script

A rehearsed walkthrough for reviewers. Everything below is real application
behaviour — no slides, no mockups.

The story follows one parcel through the whole chain:

```
Public customer → main provider → intermediate hub → last-mile associate → customer
      /store         /partner        /partner             /rider          /track
```

---

## 0. Pre-demo setup (do this *before* your audience arrives)

```bash
npm install
npm run db:setup      # migrations + fresh seed
npm run dev           # http://localhost:3000
```

Open these windows:

| Window | URL | Sign in as |
|---|---|---|
| Storefront | `http://localhost:3000/store` | — |
| Partner portal | `http://localhost:3000/partner` | `SUP-01` / `2468`, then `HUB-01` / `2468` |
| Ops console | `http://localhost:3000/login` | `admin` / `StatusGuard@2026` |
| Rider portal | `http://localhost:3000/rider` | `BD-1001` / `1234` |

Seeded orders:

| Order | State | Use it to show |
|---|---|---|
| `ORD-1042` | `PLACED`, low risk | full supplier → hub → rider chain |
| `ORD-1043` | `PREFLIGHT_HOLD`, high risk | ops release before dispatch |
| `ORD-1044` | `OUT_FOR_DELIVERY`, OTP `482915` | live tracking + doorstep OTP |
| `ORD-1041` | `DELIVERED` | completed chain and audit history |

> ⚠️ Keep the ops tab **focused** while demonstrating live alerts. React gates
> streamed-`Suspense` hydration on `requestAnimationFrame`; a backgrounded tab
> can render streamed content without making it interactive. Production builds
> (`npm run build && npm start`) do not show this — it is an upstream
> dev-mode behaviour, not an app bug.

---

## Scene 1 — Order from the storefront (0:00 – 1:15)

In the **storefront** window:

1. Add two products to the cart and open checkout.
2. Fill in a name, phone, address, city and PIN code.
3. Press **Check delivery risk** (the pre-flight preview).
4. Point out the findings panel — clean orders show *no findings*; deliberately
   wrong details (e.g. city Bengaluru with a Chennai PIN) produce a **HIGH**
   risk score before the order is placed.
5. Place the order.

**Expected:** the confirmation shows the new order number and links to its
tracking page. The chain appears as three pending legs: supplier → hub →
last-mile. The order is either `PLACED` or, when risk is HIGH,
`PREFLIGHT_HOLD`.

**Say:**

> "The customer orders like on any storefront. The difference is the pre-flight
> check: address, PIN code, landmark, order value and parcel profile are scored
> *before* anything is dispatched. High-risk orders are held, not silently
> accepted."

---

## Scene 2 — Pre-flight hold and ops release (1:15 – 2:15)

In the **ops** window → **Orders** → open `ORD-1043`:

1. Show the **Pre-flight hold** banner and the findings: city/PIN mismatch,
   missing house number, no landmark, high-value order.
2. Write a short resolution note (e.g. *"Called the customer, corrected the PIN
   and added a landmark."*) and press **Release to supplier**.
3. Open the same order's **customer tracking** link.

**Expected:** the hold clears, the order becomes `PLACED`, the note appears on
the customer tracking page, and the supplier's dispatch button is now available.

**Say:**

> "The supplier physically cannot dispatch while the hold is open. A human
> resolves the data with the customer, writes down what changed, and only then
> releases it. The audit trail records who released it and why."

---

## Scene 3 — Supplier → hub → last-mile (2:15 – 3:45)

In the **partner portal** window, sign in as `SUP-01` / `2468`:

1. Open `ORD-1042` and press **Dispatch parcel**.
2. Sign out, sign in as `HUB-01` / `2468`.
3. Press **Receive at hub**, then **Hand to last-mile**.

**Expected after each step:** the order status changes (`PLACED` →
`DISPATCHED` → `AT_INTERMEDIARY` → `OUT_FOR_DELIVERY`), the leg badges update,
and the customer tracking page reflects the same chain. On the handover the
shipment is assigned to rider `BD-1001` and the OTP delivery is attempted.

**Say:**

> "Every handover has an owner and a timestamp: the supplier fleet, the hub
> intake, the last-mile associate. The customer sees the same chain we do — no
> support call required to find out where the parcel is."

---

## Scene 4 — Live tracking and the doorstep OTP (3:45 – 5:00)

Open `http://localhost:3000/track/ORD-1044` (already out for delivery):

1. Show the chain timeline, activity log, pre-flight panel and the delivery
   code card. The code is revealed because the parcel is out for delivery.
2. Point out **Resend code** — it tries SMS first, then WhatsApp, and the result
   is written to the shipment.
3. In the **rider** window, sign in as `BD-1001` / `1234`, open the order-linked
   shipment, press **Simulate: at doorstep**, attach a photo and enter `482915`.
4. Press **Mark delivered**.

**Expected:** verdict **ACCEPTED**, the OTP is verified, the order flips to
`DELIVERED`, and the tracking page updates to *Verified*.

**Say:**

> "The OTP is generated per order and sent in real time — SMS first, WhatsApp as
> the fallback. The rider cannot close the delivery without it, and the customer
> sees the same code on the live tracking page."

---

## Scene 5 — The block + live alert (5:00 – 6:00) ★ the money shot

Leave the ops window on **Overview** — it updates itself as alerts arrive.

In the **rider** window:

1. Open a legacy shipment (try `BD-1005` for the low-reliability story).
2. Press **Simulate: 2.4 km away**.
3. Press **Mark delivered**.

**Expected — rider window:**

- Verdict **BLOCKED**, anomaly **70**, status **not applied**
- Red check: *"Associate is 3042 m from the delivery address — far outside the
  service area."*
- The rider's **reliability score visibly drops** (e.g. `62% → 55%`)

**Expected — ops window, instantly, no refresh:**

- A toast slides in: **"New alert · out of geofence"** with the tracking ID
- The KPI counts update on their own (SSE → `router.refresh()`)

**Say:**

> "Two windows, no refresh, no polling. The instant that scan was rejected the
> operations console knew about it — and the associate's reliability score
> dropped seven points. This is the difference between *finding out next week*
> and *finding out now*."

---

## Scene 6 — The evidence base (6:00 – 7:00)

In the **ops** window:

1. **Exceptions** → resolve the alert you just raised. The card flips
   `OPEN → RESOLVED`, and the decision appears in **Audit trail** with actor,
   before/after and source IP.
2. **Analytics** → scans, block rate, verdict mix, associate performance,
   shipment status, exception categories.
3. Back on **Orders**, open `ORD-1041` to show a completed chain with an
   OTP-verified handover.

**Say:**

> "Nothing is deleted and nothing is overwritten. Every decision is an
> append-only audit record, and every chart is produced by the pipeline itself —
> we're counting decisions, not guesses."

---

## Backup lines (if someone pushes back)

| Question | Answer |
|---|---|
| *"GPS can be spoofed."* | True — the device fingerprint check is the second layer, and production would swap the simulated fingerprint for platform attestation (Play Integrity / App Attest). The design is layered, not GPS-dependent. |
| *"What about offline scans?"* | The timestamp window (−5 min / +30 min) exists precisely for queued offline scans; anything older is treated as a replay and blocked. |
| *"What if the OTP message fails?"* | The delivery attempt is recorded (`otpChannel` / `otpError`), the customer sees the code on the live tracking page while the parcel is out for delivery, and can resend it. The doorstep handover is never blocked by a carrier outage. |
| *"Why SQLite?"* | Demo scope. The Prisma layer is provider-agnostic — swapping to Postgres is a `datasource` change. |
| *"Does it scale?"* | The validation pipeline is a pure function and horizontally safe. The live bus is single-process by design; swap `src/lib/events.ts` for Redis pub/sub (identical interface) for multi-node. |
| *"Is this just rules?"* | The rules are the deterministic floor. The anomaly score, reliability score and exception history are the dataset a model would learn from later — and they're already being captured per event. |

---

## Contingency

- **Live alert doesn't appear** → make sure the ops tab is focused and the
  top-right toast area is visible. Reload the tab.
- **Buttons seem dead after a hard refresh in dev** → focus the tab, or run
  the production server (`npm run build && npm start`), which does not have
  the dev-mode rAF quirk.
- **OTP message not received** → expected on a Twilio trial without a verified
  sender. The code is revealed on `/track/<orderNumber>` while the parcel is
  out for delivery; the demo does not depend on carrier delivery.
- **Database looks wrong** → `npm run db:seed` resets it, then sign in again
  (reseeding invalidates sessions).
- **Port in use** → `npm run dev -- -p 3005` and update the URLs above.

# StatusGuard — 5-minute demo script

A rehearsed walkthrough for reviewers. Everything below is real application
behaviour — no slides, no mockups.

---

## 0. Pre-demo setup (do this *before* your audience arrives)

```bash
npm install
npm run db:setup      # migrations + fresh seed
npm run dev           # http://localhost:3000
```

Open **two browser windows side by side**:

| Window | URL | Role |
|---|---|---|
| Left | `http://localhost:3000/rider` | Associate — sign in `BD-1001` / `1234` |
| Right | `http://localhost:3000/login` | Ops — sign in `admin` / `StatusGuard@2026` |

From the ops window also open in a third tab (or a phone):
`http://localhost:3000/confirm/<trackingId>` — copy any tracking ID from
**Shipments**.

> ⚠️ Keep the ops tab **focused** while demonstrating live alerts. React gates
> streamed-`Suspense` hydration on `requestAnimationFrame`; a backgrounded tab
> can render streamed content without making it interactive. Production builds
> (`npm run build && npm start`) do not show this — it is an upstream
> dev-mode behaviour, not an app bug.

---

## Scene 1 — The problem (0:00 – 0:45)

**Say:**

> "Today a delivery associate taps *Delivered* and it goes straight to the
> database. Nobody checks where the device was, whether there's proof, or
> whether the consignee agrees. That's how a package 2.4 km away gets marked
> delivered — and it's the root cause of the wrong status codes we are
> eliminating."

**Show:** the landing page → *Validation pipeline* section (the seven checks).

---

## Scene 2 — Happy path, everything green (0:45 – 1:45)

In the **left (rider)** window:

1. Sign in `BD-1001` / `1234`.
2. Tap the first shipment card in **YOUR SHIPMENTS** — its scan page opens.
3. Click **Simulate: at doorstep**.
4. Click **Attach delivery photo** (any image) and enter the OTP shown in the
   grey demo hint under the field.
5. Click **Mark delivered**.

**Expected result panel:** verdict **ACCEPTED**, anomaly **0**, and **all seven
checks green** — device authentication, geofence (`~30 m`), timestamp, proof of
delivery, consignee OTP match.

**Say:**

> "Same tap as before — but now it's *evidenced*. GPS inside the 100 m
> doorstep geofence, enrolled device, fresh timestamp, photo plus a matching
> consignee OTP. The status is applied because it earned it."

---

## Scene 3 — The block + live alert (1:45 – 3:00) ★ the money shot

Leave the ops window open on **Overview** (watch the green **Live** pill).

In the **left (rider)** window:

1. Open a shipment from the home list (try `BD-1005` for the low-reliability
   story).
2. Click **Simulate: 2.4 km away**.
3. Click **Mark delivered**.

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

## Scene 4 — Supervisor closes the loop (3:00 – 4:00)

In the **ops** window → **Exceptions** tab:

1. Find the exception you just raised (top of the severity-ranked queue).
2. Click **Resolve**.

**Expected:** toast **"Exception resolved"**, the card flips
`OPEN → RESOLVED` by itself, and an entry appears in **Audit trail**:

```
EXCEPTION_RESOLVE   before {"status":"OPEN"}   after {"status":"RESOLVED"}   + IP
```

Optional: click **Add note** or **Escalate** to show the other audited
transitions.

**Say:**

> "Nothing is deleted and nothing is overwritten. Every decision is an
> append-only audit record with the actor, the before/after diff and the
> source IP — which is what makes the system defensible in a dispute."

---

## Scene 5 — The customer gets a vote (4:00 – 4:45)

Open the customer chatbot tab (`/confirm/<trackingId>` for a shipment marked
**DELIVERED**) and answer:

> **"❌ No, I didn't"**

**Expected:** the chatbot acknowledges, and a **severity-85
`CUSTOMER_MISMATCH` exception** is raised and pushed live to the ops console —
the customer's story now contradicts the recorded status, and a human has to
reconcile it.

**Say:**

> "Status isn't just asserted by the field — the consignee can contradict it
> through a WhatsApp-style chat, and that contradiction becomes an exception
> instead of a silent disagreement."

---

## Scene 6 — The evidence base (4:45 – 5:30)

Ops → **Analytics**:

- **Scans · 7 days** and **block rate** KPIs
- **Validation verdicts · last 7 days** — stacked ACCEPTED / REVIEW / BLOCKED
- **Associate performance** — accepted vs held vs blocked per rider
- **Shipment status mix** donut and **Exceptions by category** bars

**Say:**

> "Every one of these numbers is produced by the pipeline itself — we're not
> counting guesses, we're counting decisions. That's what lets you see *which*
> check is catching *which* associate, and tune the thresholds with evidence
> instead of anecdotes."

---

## Backup lines (if someone pushes back)

| Question | Answer |
|---|---|
| *"GPS can be spoofed."* | True — the device fingerprint check is the second layer, and production would swap the simulated fingerprint for platform attestation (Play Integrity / App Attest). The design is layered, not GPS-dependent. |
| *"What about offline scans?"* | The timestamp window (−5 min / +30 min) exists precisely for queued offline scans; anything older is treated as a replay and blocked. |
| *"Why SQLite?"* | Demo scope. The Prisma layer is provider-agnostic — swapping to Postgres is a `datasource` change. |
| *"Does it scale?"* | The validation pipeline is a pure function and horizontally safe. The live bus is single-process by design; swap `src/lib/events.ts` for Redis pub/sub (identical interface) for multi-node. |
| *"Is this just rules?"* | The rules are the deterministic floor. The anomaly score, reliability score and exception history are the dataset a model would learn from later — and they're already being captured per event. |

---

## Contingency

- **Live alert doesn't appear** → make sure the ops tab is focused and the
  **Live** pill is green (not *Reconnecting*). Reload the tab.
- **Buttons seem dead after a hard refresh in dev** → focus the tab, or run
  the production server (`npm run build && npm start`), which does not have
  the dev-mode rAF quirk.
- **Database looks wrong** → `npm run db:seed` resets it, then sign in again
  (reseeding invalidates sessions).
- **Port in use** → `npm run dev -- -p 3005` and update the URLs above.

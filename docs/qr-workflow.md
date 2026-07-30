# DaboRewards — QR Workflow

---

## QR Code Format

```
DABO-000001
DABO-000002
DABO-000999
DABO-099999
DABO-100000
```

- Prefix: `DABO-`
- Sequence: 6-digit zero-padded integer
- Sequential, server-generated, globally unique
- **QR codes are neutral** — they contain no merchant, campaign, or reward information at generation time

---

## PIN Format

- 6 digits, zero-padded string (e.g. `847231`, `000912`)
- Generated server-side via Postgres at batch creation time
- Weak PINs rejected (see Weak PIN List below)
- PIN is paired with QR code in `qr_security` table
- PIN is **never returned** to any client API — only to admin CSV export

---

## Weak PIN List

The following PINs are rejected at generation time. A new PIN is generated until a valid one is produced.

```
000000  111111  222222  333333  444444
555555  666666  777777  888888  999999
123456  234567  345678  456789  654321
012345  987654  000123  999000
```

Validation utility: `isWeakPIN(pin: string): boolean` — see `figma-export/src/utils/pin.ts`.
This logic is also replicated inside the `generate_qr_batch` and `regenerate_pin` Postgres RPCs.

---

## QR Generation Flow

### Batch Sizes

| Size | Generation Strategy | Response |
|---|---|---|
| 100 – 1,000 | Synchronous Edge Function | Wait, then download |
| 5,000 – 10,000 | Async Edge Function | Returns immediately, poll for status |
| 50,000 – 100,000 | Chunked async (1,000/chunk) | Background job, Realtime notification on complete |

### Step-by-Step

```
1.  Admin selects batch size in QR Management
2.  Admin clicks Generate
3.  generate_qr_batch(size, admin_id) RPC fires:
      a. Reads current MAX sequence from qr_master
      b. INSERTs qr_batches row (status: 'pending')
      c. Bulk INSERTs `size` rows into qr_master (sequential codes)
      d. For each code: generates 6-digit PIN (loops until isWeakPIN = FALSE)
      e. Bulk INSERTs into qr_security (code → pin pairs)
      f. Returns batch_id immediately
4.  RPC triggers generate-qr-images Edge Function via pg_net
5.  Edge Function:
      a. UPDATE qr_batches SET status = 'generating'
      b. Fetch codes for batch in chunks of 1,000
      c. For each chunk:
           Generate ECL-H QR SVG (clean, no overlay)
           Assemble print template (QR + PIN scratch strip guide)
           Render PNG from SVG
           Add to zip buffer
      d. Upload PNG zip → Supabase Storage → png_zip_url
      e. Upload SVG zip → Supabase Storage → svg_zip_url
      f. Generate CSV (qr_code, pin, batch_id, status) → csv_url
      g. UPDATE qr_batches SET status='complete', urls, completed_at
6.  Admin UI receives Supabase Realtime update
7.  Download buttons activate
```

---

## QR Visual Specification

### Error Correction

All QR codes use **ECL-H (Error Correction Level H — 30% damage tolerance)**.

Rationale: stickers are physical, handled by many people, and may suffer wear. ECL-H maximises scan reliability over the lifetime of the sticker.

### Sticker Layout

```
┌───────────────────────────────┐
│                               │
│       ████████████████        │
│       ██  ██████  ██          │
│       ██  ██████  ██          │   QR code area
│       ████████████████        │   Fully visible
│       ██   ████    ██         │   No obstruction
│       ████████████████        │   No overlay
│       ██  ██████  ██          │
│       ████████████████        │
│                               │
├───────────────────────────────┤
│  PIN: [ ░░░░░░░░░░░░░░░ ]     │   Scratch foil covers PIN only
└───────────────────────────────┘
```

- QR is printed clean with no text, no logo, no center overlay
- Scratch foil is a separate strip covering the PIN field only
- Finder patterns (three corner squares) are never obstructed
- SVG export includes a named `scratch-zone` guide layer for print shop registration

### Export Formats

| Format | Contents | Use Case |
|---|---|---|
| PNG zip | 300 DPI, print-ready, one per code | Print shop production |
| SVG zip | Vector, scalable, scratch zone as named guide layer | Professional / flexo print |
| CSV | `qr_code, pin, batch_id, status` | Record-keeping, mail merge, reprint reference |

---

## Print Workflow

```
1.  Admin generates batch (e.g. 10,000 codes)
2.  Downloads SVG zip + CSV
3.  SVG zip sent to print shop:
      - Each SVG contains the QR + PIN text element
      - Scratch zone layer indicates foil placement position
      - Print shop applies scratch foil over PIN area only
4.  Admin retains CSV:
      - Maps code → PIN for internal records
      - Used for reprint reference if PIN is damaged
5.  Stickers distributed to merchant outlets
6.  Merchant mapping is applied separately via CSV import (see merchant-binding.md)
```

---

## Merchant Binding

QR codes are distributed neutral. Merchant, campaign, and reward assignment is applied
separately via the `qr_merchant_mapping` table (see `merchant-binding.md`).

The `claim_qr` RPC looks up the mapping at claim time:
- If a mapping exists → uses `token_reward` from mapping × user tier multiplier
- If no mapping exists → credits default reward (1 token, 1 stamp) — unattributed

---

## Claim Flow

### Full Step-by-Step

```
1.  User opens DaboRewards consumer app
2.  Taps Scan button
3.  Camera opens, user points at QR code on sticker
4.  App reads QR → extracts code (DABO-000001)

5.  App calls: GET /qr/lookup?code=DABO-000001
      Returns: exists, is_used status, lock status
      If not found  → state: not-found ("QR code not recognised")
      If is_used    → state: already-redeemed ("This QR has already been claimed")

6.  State: pin-entry
      User scratches sticker foil to reveal 6-digit PIN
      User types PIN into app

7.  App calls: preview_qr_with_pin(code, pin)
      RPC checks locked_until — if locked → state: pin-locked
      RPC validates PIN:
        Incorrect → state: pin-invalid ("Incorrect PIN. X attempts remaining")
                    If 5th failure → locked_until set, state: pin-locked
        Correct   → returns { token_reward, stamp_reward: 1, merchant_name, campaign_name }
                    locked_until cleared

8.  State: preview
      Shows reward card: "+N Token  +1 Stamp"
      Shows "Claim Reward" button

9.  If user is not authenticated:
      State: login-required
      OTPLoginModal opens (overlay)
      User enters phone → receives OTP → verifies
      If new user → register_new_user RPC fires → welcome ticket credited
      Modal closes, flow resumes automatically

10. State: claiming
      App calls: claim_qr(user_id, code, pin)
      RPC:
        a. SELECT qr_master FOR UPDATE
        b. Re-validates is_used (guard against race condition)
        c. Re-validates locked_until
        d. Re-validates PIN
        e. Looks up qr_merchant_mapping
        f. Calculates final_tokens = token_reward × get_tier_multiplier(user_id)
           (always ×1.0 in MVP)
        g. UPDATE qr_master SET is_used=TRUE, used_by, used_at
        h. UPDATE wallet: tokens += final_tokens, stamps += 1
        i. UPDATE users: total_stamps += 1
        j. INSERT claim_history
        k. INSERT analytics event
        l. UPDATE mission_progress for scan_qr missions
        m. RETURN success

11. State: claimed
      Wallet updated in UI (React Query invalidates wallet query)
      Confetti animation
      "You earned N Token + 1 Stamp!"
```

### State Machine

```
scanning
  → qr-lookup
      → not-found
      → already-redeemed
      → pin-entry
           → pin-invalid (retry allowed, attempts_remaining shown)
           → pin-locked  (countdown to locked_until)
           → preview
                → login-required (OTPLoginModal, auto-resumes on success)
                → claiming
                     → claimed
                     → already-redeemed (race condition)
```

---

## PIN Security

### Brute Force Protection

| Setting | Default | Configurable |
|---|---|---|
| `pin_max_attempts` | 5 | Yes — `system_config` table |
| `pin_lockout_minutes` | 15 | Yes — `system_config` table |

### Lock Logic (inside RPCs)

```
On each failed PIN attempt:
  1. INCREMENT qr_security.failed_attempt_count
  2. SET qr_security.last_attempt_at = NOW()
  3. IF failed_attempt_count >= pin_max_attempts:
       SET qr_security.locked_until = NOW() + interval pin_lockout_minutes

On successful PIN:
  1. SET qr_security.locked_until = NULL  (lock cleared)
  2. failed_attempt_count is NOT reset — preserved as audit trail

On any RPC call with locked QR:
  1. Check locked_until > NOW() → return 'pin_locked' + locked_until timestamp
  2. Consumer app shows countdown timer
```

### Lock applies to both RPCs

- `preview_qr_with_pin` — first validation (non-destructive)
- `claim_qr` — final validation (atomic claim)

Lockout cannot be bypassed by skipping the preview step.

### Admin Controls

**Reset PIN Lock**
- Clears: `failed_attempt_count = 0`, `last_attempt_at = NULL`, `locked_until = NULL`
- Available for any QR in any state
- Logged to analytics as `admin_action: pin_lock_reset`

**Regenerate PIN**
- Generates a new 6-digit PIN (weak PIN rejected)
- Only allowed if `qr_master.is_used = FALSE`
- Resets lock state simultaneously
- Logged to analytics as `admin_action: pin_regenerated`
- Warning: invalidates any already-printed sticker for that QR code
- New PIN shown once in admin modal — not retrievable after close (re-export CSV)

---

## Admin QR Management UI

### Batch Generation Panel

```
Size:     [100] [500] [1k] [5k] [10k] [50k] [100k]
[Generate Batch]

Batch History:
  #008  100,000 codes  ● Generating...
  #007  5,000 codes    ✓ Complete   [Download PNG] [Download SVG] [CSV]
  #006  1,000 codes    ✓ Complete   [Download PNG] [Download SVG] [CSV]
```

### QR Code Table Columns

| QR Code | Merchant | Status | Used By | Lock | Attempts | Actions |
|---|---|---|---|---|---|---|
| DABO-000001 | AG | ACTIVE | — | Unlocked | 0/5 | Edit / Reset Lock / Regen PIN |
| DABO-000002 | Pizza Hut | USED | user_id | Unlocked | 2/5 | View |
| DABO-000003 | — | ACTIVE | — | Locked 12m | 5/5 | Reset Lock |

# DaboRewards — Merchant Binding

---

## Concept

QR codes are generated neutral. They contain no merchant information, no campaign reference,
and no reward configuration. This separation allows:

- QR batches to be printed before merchant assignment is decided
- QR codes to be reassigned between merchants (for unused codes)
- Reward values to be updated without reprinting
- Campaign linkage to be added or removed independently

Merchant association is applied through the `qr_merchant_mapping` table.

---

## MVP: CSV Import

### CSV Structure

```csv
qr_code,merchant,campaign,token_reward,stamp_reward,status
DABO-000001,AG,June Launch,1,1,ACTIVE
DABO-000002,AG,June Launch,1,1,ACTIVE
DABO-000003,AG,,1,1,ACTIVE
DABO-000004,Pizza Hut,Summer Promo,1,1,ACTIVE
DABO-000005,Pizza Hut,,1,1,ACTIVE
DABO-000006,KFC,,1,1,INACTIVE
```

### Field Rules

| Field | Required | Rules |
|---|---|---|
| `qr_code` | Yes | Must match an existing `qr_master.code`; format `DABO-XXXXXX` |
| `merchant` | Yes | Must match an existing `merchants.name` (case-insensitive) |
| `campaign` | No | If provided, must match an existing `campaigns.title`; leave blank for unlinked QR |
| `token_reward` | Yes | Integer ≥ 1 |
| `stamp_reward` | Yes | Must be `1` — any other value fails validation |
| `status` | Yes | `ACTIVE` or `INACTIVE` |

### Import Process

```
1.  Admin opens QR Management → Merchant Mapping tab
2.  Admin uploads CSV file
3.  Validation pass (client-side preview):
      - Checks all qr_code values exist in qr_master
      - Checks all merchant names resolve to a merchant row
      - Checks all campaign titles (if provided) resolve to a campaign row
      - Checks stamp_reward = 1 on all rows
      - Reports errors by row number before any write
4.  Admin reviews validation summary
5.  Admin confirms import
6.  importMerchantMappingCSV() service call:
      - Resolves merchant name → merchant_id
      - Resolves campaign title → campaign_id (or NULL)
      - Bulk UPSERT into qr_merchant_mapping
        (existing rows updated; new rows inserted)
      - Records imported_by = admin user_id, imported_at = NOW()
7.  Success summary: X rows inserted, Y rows updated, Z errors
```

### Validation Error Examples

```
Row 3: qr_code DABO-999999 does not exist in qr_master
Row 7: merchant "Burger King" not found — did you mean "Burger Barn"?
Row 12: stamp_reward is 2 — must be 1
Row 15: campaign "Winter Sale" not found or not active
```

---

## Mapping Behaviour at Claim Time

When a user claims a QR, the `claim_qr` RPC looks up `qr_merchant_mapping`:

```
QR has a mapping (status = ACTIVE)
  → token_reward from mapping × tier_multiplier (×1.0 in MVP)
  → stamp_reward = 1 (always, regardless of mapping value)
  → merchant_id and campaign_id logged to claim_history and analytics

QR has no mapping (unmapped or status = INACTIVE)
  → Default reward: 1 token, 1 stamp
  → claim_history: merchant_id = NULL, campaign_id = NULL
  → Still valid — QR is claimed and marked USED
```

An unmapped QR is claimable. The absence of a mapping does not block the claim — it only
means the reward is unattributed.

---

## Updating an Existing Mapping

Re-import the CSV with updated values. The `UPSERT` on `qr_code` replaces the existing row.

Rules for updates:
- Mapping can be updated for **UNUSED** QR codes at any time
- Mapping for a **USED** QR code can still be updated (for reporting accuracy), but
  has no effect on future claims (the QR is already spent)
- Setting `status = INACTIVE` on a mapping disables the merchant attribution without
  deleting the mapping record

---

## Remapping (Reassigning QR to Different Merchant)

A QR code can be remapped to a different merchant as long as it is **UNUSED**.

```
DABO-000010 was mapped to: AG / June Launch
QR is unused → re-import with new merchant:
DABO-000010 → Pizza Hut / Summer Promo
```

This updates the `qr_merchant_mapping` row. The QR code itself (`qr_master`) is unchanged.

---

## Future Phase: Google Sheets Sync

Google Sheets sync is a later-phase enhancement. It replaces the manual CSV upload step
with a live connection to a shared Google Sheet maintained by the operations team.

### Planned Behaviour

```
1.  Admin links a Google Sheet URL in QR Management settings
2.  Sheet must follow the same column structure as the CSV format
3.  A sync can be triggered manually (button) or on a schedule (cron)
4.  The sync fetches the sheet, runs the same validation pass as CSV import,
    and applies the UPSERT
5.  Sync history log shows: timestamp, rows synced, errors, triggered by
```

### Planned Sheet Structure (same as CSV)

```
Column A: qr_code
Column B: merchant
Column C: campaign
Column D: token_reward
Column E: stamp_reward
Column F: status
```

The operations team can maintain merchant assignments in Google Sheets without accessing
the admin dashboard. The sync pulls their changes on demand.

### Not in MVP

Google Sheets sync requires:
- OAuth 2.0 Google API integration
- Supabase Edge Function for server-side sheet fetch (avoids CORS)
- Scheduled sync configuration in admin settings
- Conflict resolution (sheet vs DB divergence)

These are deferred to a later phase. CSV import is the only mapping method in MVP.

---

## Mapping Layer Summary

| Layer | Responsibility |
|---|---|
| `qr_master` | Code existence, global used/unused state |
| `qr_security` | PIN, attempt count, lock state |
| `qr_merchant_mapping` | Merchant, campaign, token reward, status |
| `claim_history` | Immutable record of what was credited and to whom |

The mapping layer is the only place merchant information touches the QR system.
The QR code itself remains merchant-agnostic throughout its lifetime.

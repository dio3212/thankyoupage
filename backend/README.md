# Q3 receiver integration

Deploy the receiver **before** publishing the three-question pages. Otherwise
the new entry answer will be rejected and the form will show a retry prompt.

1. Freshly read and privately back up the live `客戶來源問卷後端` Apps Script
   source and deployed version. Do not substitute the older Downloads source.
2. Add `purchase-entry.gs` to that same project. It uses the existing `SHEET_ID`
   and `jsonOk` helper. Confirm those names against the fresh live source.
3. Immediately after the JSON parse in the existing `doPost`, and before the
   existing webhook / survey branches, insert:

   ```js
   if (data.kind === 'purchase_entry') return handlePurchaseEntry(data);
   ```

   Preserve every existing routing branch and all CAPI/payment code. In
   particular, `purchase_entry` must never carry a top-level `trade_no`.
4. Ensure the existing Q1/Q2 allowlists, if any, accept the new displayed values.
   Q1: `FB IG 贊助廣告`, `忘記／不確定`; Q2: `Instagram 一般貼文`,
   `FB IG 贊助廣告`, `忘記／不確定`. Existing Facebook answer values remain
   `Facebook`; only their visible label is clarified. Old answers are unchanged.
5. Update the existing deployment, retaining its URL, then verify Q3 replies
   with `ok:true,type:purchase_entry` and writes one row to `課程頁入口`.
   Only use explicitly labelled test data, exclude it from analysis, and check
   retry idempotency. Q1 and Q2 still go to their original tabs. Do not overwrite
   old rows or add Q3 to the legacy purchase-assist column.
6. Only after receiver read-back succeeds, publish and GET-compare all five
   pages. Test at mobile/desktop widths with analytics/network requests isolated
   from production. Run `npm test` before publishing.

The Q3 handler accepts an empty order reference so feedback can be retained when
checkout supplies no valid tradeNo. Such rows cannot be matched to a purchase
and must remain unmatched; they are not evidence of additional paid orders.
Nonempty malformed references are rejected. A script lock and order check make
valid-order retries idempotent. First confirmed Q3 wins; corrections need an
explicit audited workflow rather than silent overwriting.

The original Apps Script deployment was updated to version 7 on 2026-10-18.
All three answers were verified in their respective tabs with explicitly
marked synthetic data; the Q3 retry added no duplicate row. Existing Q1/Q2
history was read back and found unchanged.

## Current simplified candidate

Q2 and Q3 no longer collect free text. Their payloads omit assist_detail and
entry_detail. Keep existing storage columns/history for compatibility; the
Q3 detail column will be blank for these submissions. The Q3 allowlist now
contains the 10 short answer values in purchase-entry.gs. It excludes Google
ads, friend links, and direct/bookmark entry per the owner's instruction.
Keep `其他` and `忘記／不確定`; never infer SEO from those responses.

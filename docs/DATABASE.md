# Database

The database is Cloudflare D1 (SQLite). The schema is in `migrations/0001_schema.sql`, and the integrity rules are in `migrations/0002_integrity_triggers.sql`.

Conventions:

- Money is an integer in minor units (`*_minor`). Timestamps are UTC ISO-8601 text.
- `is_demo = 1` marks sample data. Demo rows can be removed. Real rows are protected by the triggers below.
- Columns named `order_no`, `txn_no`, `expense_no`, `receipt_no` are generated from a `seq` number (for example `ORD-1001`). They are not stored.

## users

| | |
| --- | --- |
| Purpose | The owner account. The app is built for a single owner. |
| Key columns | `id`, `email` (unique, case-insensitive), `name`, `password_hash`, `password_salt`, `role` (default `owner`) |
| Relations | Referenced by `sessions.user_id`, and by `created_by` / `uploaded_by` on orders, transactions, expenses and files. |

`password_hash` is empty until the owner is set up. Setup and password reset are described in [BACKUP.md](BACKUP.md#forgotten-password).

## sessions

| | |
| --- | --- |
| Purpose | Signed-in sessions. Only a hash of the cookie token is stored. |
| Key columns | `token_hash` (primary key), `user_id`, `created_at`, `expires_at` |
| Relations | `user_id` references `users(id)` and is deleted with the user. |

## login_attempts

| | |
| --- | --- |
| Purpose | Counts failed sign-ins per bucket (client IP, email, or user) so that repeated guesses are blocked for 15 minutes. |
| Key columns | `bucket`, `at` |
| Relations | None. Rows older than the window are deleted as new attempts are checked. |

## settings

| | |
| --- | --- |
| Purpose | The business details printed on receipts. Always one row, `id = 1`. |
| Key columns | `business_name`, `business_phone`, `business_email`, `business_address`, `receipt_footer`, `currency` (default `PKR`), `timezone` (default `Asia/Karachi`) |
| Relations | None. |

## payment_methods

| | |
| --- | --- |
| Purpose | The list of ways money can be received or paid out (Cash, Bank transfer, JazzCash, Easypaisa, Card, Cheque at setup). |
| Key columns | `id`, `name` (unique), `is_active` |
| Relations | Referenced by `transactions.payment_method_id` and `expenses.payment_method_id`. Deactivate instead of deleting. |

## expense_categories

| | |
| --- | --- |
| Purpose | The categories for expenses (Inventory, Supplies, Shipping and so on at setup). |
| Key columns | `id`, `name` (unique), `is_active` |
| Relations | Referenced by `expenses.category_id`. |

## customers

| | |
| --- | --- |
| Purpose | The people or businesses who place orders. |
| Key columns | `id`, `name`, `phone`, `email`, `address`, `is_demo` |
| Relations | Referenced by `orders.customer_id` and `transactions.customer_id`. |

## orders

| | |
| --- | --- |
| Purpose | A sale. Holds the totals and the amounts received so far. |
| Key columns | `id`, `seq` (unique, gives `order_no`), `customer_id`, `customer_name` (snapshot), `order_date`, `status` (`pending`, `processing`, `completed`, `cancelled`, `refunded`), `status_before_refund` (the status a fully refunded order returns to if that refund is voided), `subtotal_minor`, `discount_minor`, `charges_minor`, `received_minor`, `refunded_minor`, `completed_at`, `deleted_at` |
| Generated | `total_minor`, `balance_minor` (0 when cancelled or refunded), `payment_status` (`unpaid`, `partial`, `paid`, `refunded`) |
| Relations | `customer_id` references `customers(id)`. Referenced by `order_items`, `transactions`, `receipts` and `file_attachments`. |

`customer_*` columns are a snapshot, so old receipts keep the details that were true at the time. `received_minor` and `refunded_minor` are kept up to date only by the triggers. Orders are never deleted (see the triggers).

## order_items

| | |
| --- | --- |
| Purpose | The lines of an order. |
| Key columns | `id`, `order_id`, `position`, `name`, `description`, `quantity` (above 0), `unit_price_minor`, `line_total_minor` (generated) |
| Relations | `order_id` references `orders(id)` and is deleted with the order. |

## transactions

| | |
| --- | --- |
| Purpose | Every movement of money: payments, partial and final payments, refunds, and manual adjustments. |
| Key columns | `id`, `seq` (gives `txn_no`), `order_id` (null only for adjustments), `customer_id`, `kind` (`payment`, `partial_payment`, `final_payment`, `refund`, `adjustment`), `direction` (1 money in, -1 money out), `amount_minor` (above 0), `status` (`completed`, `pending`, `voided`), `payment_method_id`, `occurred_at`, `void_reason` |
| Relations | `order_id` references `orders(id)`. `customer_id` references `customers(id)`. Referenced by `receipts` and `file_attachments`. |

A refund always has direction -1. Every other kind has direction 1, except adjustments, which may be either. A `pending` transaction is a payment that has been recorded but not yet confirmed. Only `completed` transactions count toward received or refunded amounts. A mistake is handled by voiding the transaction and recording it again.

## expenses

| | |
| --- | --- |
| Purpose | Money the business spends. Kept apart from sales. |
| Key columns | `id`, `seq` (gives `expense_no`), `name`, `category_id`, `amount_minor` (above 0), `occurred_at`, `payment_method_id`, `vendor`, `deleted_at` |
| Relations | `category_id` references `expense_categories(id)`. `payment_method_id` references `payment_methods(id)`. Referenced by `receipts` and `file_attachments`. |

Expenses are archived with `deleted_at`, not removed (see the triggers).

## receipts

| | |
| --- | --- |
| Purpose | A numbered receipt document (`RCP-1001` and up). Each receipt points at exactly one record. |
| Key columns | `id`, `seq` (gives `receipt_no`), `kind` (`order`, `payment`, `refund`, `expense`), `order_id`, `transaction_id`, `expense_id` |
| Relations | Each of `order_id`, `transaction_id` and `expense_id` is unique and references its table. A CHECK constraint requires exactly one to be set. |

## file_attachments

| | |
| --- | --- |
| Purpose | Metadata for an uploaded file (payment proof, receipt, invoice, other). The file bytes are in R2 under `r2_key`. |
| Key columns | `id`, `r2_key` (unique), `file_name`, `mime_type` (PNG, JPEG, WebP or PDF, read from the file's own bytes), `size_bytes`, `category`, `order_id`, `transaction_id`, `expense_id`, `deleted_at` |
| Relations | Exactly one of `order_id`, `transaction_id`, `expense_id` must be set (CHECK). Each references its table. |

Deleting a file sets `deleted_at`. The object stays in R2.

## audit_logs

| | |
| --- | --- |
| Purpose | A history of what was created, changed, paid, refunded, voided or removed, with who did it. |
| Key columns | `id` (auto-increment), `at`, `event` (for example `order_created`, `payment_received`, `refund_issued`), `entity_type`, `entity_id`, `order_id`, `ref`, `party`, `amount_minor`, `user_name`, `details` (JSON text) |
| Relations | None by foreign key. `order_id` and `entity_id` point at the record by value. |

Rows can be added but never changed. Demo rows can be removed; real rows cannot (see the triggers).

## revenue_events (view)

| | |
| --- | --- |
| Purpose | The only definition of revenue. Every total and chart reads from it. |
| Columns | `id`, `occurred_at`, `kind`, `order_id`, `signed_minor` (`amount_minor * direction`) |
| Rule | Completed transactions where the order is `processing`, `completed` or `refunded`, plus completed adjustments with no order. Pending orders and cancelled orders are excluded. |

---

## Integrity triggers

These rules are in the database, so no code path can break them.

| Trigger | When it fires | What it prevents |
| --- | --- | --- |
| `txn_no_overpayment_insert` | Before a completed incoming payment is inserted | A payment larger than the order's remaining balance (`OVERPAYMENT`) |
| `txn_no_overpayment_confirm` | Before a pending payment is confirmed | The same overpayment, when a pending payment becomes completed |
| `txn_totals_insert` | After a transaction is inserted | Stale totals. Recalculates the order's `received_minor` and `refunded_minor` |
| `txn_totals_update` | After a transaction's status changes | Stale totals, when a payment is confirmed or voided |
| `txn_immutable` | Before `amount_minor`, `direction`, `kind`, `order_id`, `occurred_at` or `seq` is changed | Editing recorded money (`IMMUTABLE_TRANSACTION`) |
| `txn_void_is_final` | Before a voided transaction's status changes | Un-voiding, or voiding twice (`ALREADY_VOIDED`) |
| `txn_no_delete` | Before a real (not demo) transaction is deleted | Deleting recorded money (`IMMUTABLE_TRANSACTION`) |
| `order_no_delete` | Before a real (not demo) order is deleted | Deleting a sale. Orders are cancelled or archived instead (`ORDERS_ARE_ARCHIVED_NOT_DELETED`) |
| `expense_no_delete` | Before a real (not demo) expense is deleted | Deleting an expense. Expenses are archived with `deleted_at` (`EXPENSES_ARE_ARCHIVED_NOT_DELETED`) |
| `audit_append_only_update` | Before any audit row is updated | Changing the history (`AUDIT_LOG_IS_APPEND_ONLY`) |
| `audit_append_only_delete` | Before a real (not demo) audit row is deleted | Erasing the history (`AUDIT_LOG_IS_APPEND_ONLY`) |

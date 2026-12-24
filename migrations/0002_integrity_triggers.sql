-- These rules live in the database so that no code path can break them.

CREATE TRIGGER txn_no_overpayment_insert BEFORE INSERT ON transactions
WHEN NEW.status = 'completed' AND NEW.direction = 1 AND NEW.order_id IS NOT NULL
  AND NEW.amount_minor > (SELECT balance_minor FROM orders WHERE id = NEW.order_id)
BEGIN
  SELECT RAISE(ABORT, 'OVERPAYMENT');
END;

CREATE TRIGGER txn_no_overpayment_confirm BEFORE UPDATE OF status ON transactions
WHEN NEW.status = 'completed' AND OLD.status = 'pending' AND NEW.direction = 1 AND NEW.order_id IS NOT NULL
  AND NEW.amount_minor > (SELECT balance_minor FROM orders WHERE id = NEW.order_id)
BEGIN
  SELECT RAISE(ABORT, 'OVERPAYMENT');
END;

CREATE TRIGGER txn_totals_insert AFTER INSERT ON transactions WHEN NEW.order_id IS NOT NULL
BEGIN
  UPDATE orders SET
    received_minor = (SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE order_id = NEW.order_id AND status = 'completed' AND direction = 1),
    refunded_minor = (SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE order_id = NEW.order_id AND status = 'completed' AND direction = -1)
  WHERE id = NEW.order_id;
END;

CREATE TRIGGER txn_totals_update AFTER UPDATE OF status ON transactions WHEN NEW.order_id IS NOT NULL
BEGIN
  UPDATE orders SET
    received_minor = (SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE order_id = NEW.order_id AND status = 'completed' AND direction = 1),
    refunded_minor = (SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE order_id = NEW.order_id AND status = 'completed' AND direction = -1)
  WHERE id = NEW.order_id;
END;

-- Money that has been recorded is never rewritten: a mistake is voided and recorded again.
CREATE TRIGGER txn_immutable BEFORE UPDATE OF amount_minor, direction, kind, order_id, occurred_at, seq ON transactions
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_TRANSACTION');
END;

CREATE TRIGGER txn_void_is_final BEFORE UPDATE OF status ON transactions WHEN OLD.status = 'voided'
BEGIN
  SELECT RAISE(ABORT, 'ALREADY_VOIDED');
END;

CREATE TRIGGER txn_no_delete BEFORE DELETE ON transactions WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_TRANSACTION');
END;

CREATE TRIGGER order_no_delete BEFORE DELETE ON orders WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'ORDERS_ARE_ARCHIVED_NOT_DELETED');
END;

CREATE TRIGGER expense_no_delete BEFORE DELETE ON expenses WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'EXPENSES_ARE_ARCHIVED_NOT_DELETED');
END;

CREATE TRIGGER audit_append_only_update BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOG_IS_APPEND_ONLY');
END;

CREATE TRIGGER audit_append_only_delete BEFORE DELETE ON audit_logs WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOG_IS_APPEND_ONLY');
END;

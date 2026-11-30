BEGIN;

ALTER TABLE project_expenses ADD COLUMN archived_at TIMESTAMPTZ;

-- Logged expenses must never be deleted by removing their expense type.
ALTER TABLE user_expenses DROP CONSTRAINT user_expenses_project_expense_id_fkey;
ALTER TABLE user_expenses ADD CONSTRAINT user_expenses_project_expense_id_fkey
  FOREIGN KEY (project_expense_id) REFERENCES project_expenses(id) ON DELETE NO ACTION;

COMMIT;

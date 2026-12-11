alter table public.trainer_coaching_logs
  add column if not exists forwarded_to_qa boolean not null default false,
  add column if not exists forwarded_at timestamptz,
  add column if not exists qa_validation_status text,
  add column if not exists intervention_required boolean not null default false,
  add column if not exists intervention_notes text;

alter table public.qa_audit_tickets
  add column if not exists qa_validation_status text,
  add column if not exists intervention_required boolean not null default false,
  add column if not exists intervention_notes text;

create index if not exists trainer_coaching_logs_forwarded_idx
  on public.trainer_coaching_logs (forwarded_to_qa);
create index if not exists qa_audit_tickets_validation_idx
  on public.qa_audit_tickets (qa_validation_status);

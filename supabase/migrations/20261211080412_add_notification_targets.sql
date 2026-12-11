alter table public.qa_notifications
  add column if not exists target_role text,
  add column if not exists actor_name text;

create index if not exists qa_notifications_target_role_idx
  on public.qa_notifications (target_role);

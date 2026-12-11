alter table public.qa_notifications
  add column if not exists read_by_user_ids jsonb not null default '[]'::jsonb;

create index if not exists qa_notifications_readers_idx
  on public.qa_notifications using gin (read_by_user_ids);

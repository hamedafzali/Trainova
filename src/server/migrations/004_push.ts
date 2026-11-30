// Web push: one row per browser that allowed notifications, one-off pushes waiting to go out (the rest timer), and
// each browser's workout reminder.
export const sql = `
create table if not exists push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references users (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on push_subscriptions (user_id);

create table if not exists push_jobs (
  id       bigserial primary key,
  endpoint text not null references push_subscriptions (endpoint) on delete cascade,
  kind     text not null,
  send_at  timestamptz not null,
  payload  jsonb not null
);
create index if not exists push_jobs_send_at on push_jobs (send_at);
create unique index if not exists push_jobs_one_rest on push_jobs (endpoint) where kind = 'rest';

create table if not exists push_reminders (
  endpoint     text primary key references push_subscriptions (endpoint) on delete cascade,
  days         smallint[] not null,
  minute       smallint not null check (minute between 0 and 1439),
  tz           text not null,
  last_sent_on date
);
`;

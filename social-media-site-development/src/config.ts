// ╔══════════════════════════════════════════════════════════╗
// ║  НАСТРОЙКА SUPABASE (для онлайн-режима)                  ║
// ║                                                          ║
// ║  1. Зайди на https://supabase.com → "Start your project" ║
// ║  2. Создай бесплатный проект (2 мин)                     ║
// ║  3. В настройках проекта найди:                          ║
//     • Project URL  (вида https://xxx.supabase.co)          ║
//     • anon/public key (начинается с eyJ...)                ║
// ║  4. Вставь их ниже вместо пустых строк                   ║
// ║                                                          ║
// ║  5. Зайди в SQL Editor и вставь SQL из комментария внизу ║
// ╚══════════════════════════════════════════════════════════╝

export const SUPABASE_URL = ""; // Вставь сюда Project URL
export const SUPABASE_ANON_KEY = ""; // Вставь сюда anon key

// ══════════════════════════════════════════════════════════════
// SQL для создания таблиц (вставь в Supabase → SQL Editor):
//
// create table users (
//   id uuid default gen_random_uuid() primary key,
//   username text unique not null,
//   password_hash text not null,
//   bio text default '',
//   avatar text default '',
//   created_at timestamptz default now()
// );
//
// create table posts (
//   id uuid default gen_random_uuid() primary key,
//   user_id uuid references users(id) on delete cascade,
//   username text not null,
//   content text not null,
//   created_at timestamptz default now(),
//   edited_at timestamptz,
//   likes text[] default '{}',
//   reactions jsonb default '{}',
//   views int default 0,
//   quotes jsonb default '[]'
// );
//
// create table comments (
//   id uuid default gen_random_uuid() primary key,
//   post_id uuid references posts(id) on delete cascade,
//   user_id uuid references users(id) on delete cascade,
//   username text not null,
//   content text not null,
//   created_at timestamptz default now(),
//   likes text[] default '{}',
//   parent_id uuid references comments(id) on delete cascade
// );
//
// create table follows (
//   follower_id uuid references users(id) on delete cascade,
//   following_id uuid references users(id) on delete cascade,
//   primary key (follower_id, following_id)
// );
//
// create table bookmarks (
//   user_id uuid references users(id) on delete cascade,
//   post_id uuid references posts(id) on delete cascade,
//   primary key (user_id, post_id)
// );
//
// create table notifications (
//   id uuid default gen_random_uuid() primary key,
//   user_id uuid references users(id) on delete cascade,
//   type text not null,
//   from_user_id uuid references users(id) on delete cascade,
//   from_username text not null,
//   target_id text not null,
//   target_type text not null,
//   created_at timestamptz default now(),
//   read bool default false
// );
//
// -- Включить Realtime
// alter publication supabase_realtime add table posts;
// alter publication supabase_realtime add table comments;
// alter publication supabase_realtime add table notifications;
//
// -- RLS (Row Level Security) — открыто для чтения
// alter table users enable row level security;
// alter table posts enable row level security;
// alter table comments enable row level security;
// alter table follows enable row level security;
// alter table bookmarks enable row level security;
// alter table notifications enable row level security;
//
// create policy "all can read users" on users for select using (true);
// create policy "all can insert users" on users for insert with check (true);
// create policy "all can update own users" on users for update using (true);
//
// create policy "all can read posts" on posts for select using (true);
// create policy "all can insert posts" on posts for insert with check (true);
// create policy "all can update posts" on posts for update using (true);
// create policy "all can delete posts" on posts for delete using (true);
//
// create policy "all can read comments" on comments for select using (true);
// create policy "all can insert comments" on comments for insert with check (true);
// create policy "all can update comments" on comments for update using (true);
// create policy "all can delete comments" on comments for delete using (true);
//
// create policy "all can read follows" on follows for select using (true);
// create policy "all can insert follows" on follows for insert with check (true);
// create policy "all can delete follows" on follows for delete using (true);
//
// create policy "all can read bookmarks" on bookmarks for select using (true);
// create policy "all can insert bookmarks" on bookmarks for insert with check (true);
// create policy "all can delete bookmarks" on bookmarks for delete using (true);
//
// create policy "all can read notifications" on notifications for select using (true);
// create policy "all can insert notifications" on notifications for insert with check (true);
// create policy "all can update notifications" on notifications for update using (true);

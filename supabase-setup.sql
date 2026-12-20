-- ===== Gyeol Log: Supabase 준비 =====
-- Supabase 화면 왼쪽 "SQL Editor"에 이 파일 내용을 통째로 붙여 넣고 "Run"을 누르세요.
-- 여러 번 실행해도 괜찮아요.
--
-- 만드는 것
-- 1) vanity_data  : 화장품·루틴·체크·시술·날씨 설정 (계정마다 한 줄)
-- 2) vanity_photos: 사진 일지의 날짜·컨디션·막대·요약 (사진마다 한 줄)
-- 3) photos 보관함: 사진 파일 (비공개)
-- 그리고 "로그인한 본인 것만 읽고 쓸 수 있다"는 규칙(RLS)을 붙여요.


-- 1) 기록 표
create table if not exists public.vanity_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  version bigint not null default 1,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.vanity_data enable row level security;
grant select, insert, update on public.vanity_data to authenticated;

drop policy if exists "own data select" on public.vanity_data;
drop policy if exists "own data insert" on public.vanity_data;
drop policy if exists "own data update" on public.vanity_data;

create policy "own data select" on public.vanity_data
  for select to authenticated using (auth.uid() = user_id);
create policy "own data insert" on public.vanity_data
  for insert to authenticated with check (auth.uid() = user_id);
create policy "own data update" on public.vanity_data
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- 2) 사진 정보 표
create table if not exists public.vanity_photos (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  rev text not null,
  deleted boolean not null default false,
  meta jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.vanity_photos enable row level security;
grant select, insert, update on public.vanity_photos to authenticated;

drop policy if exists "own photos select" on public.vanity_photos;
drop policy if exists "own photos insert" on public.vanity_photos;
drop policy if exists "own photos update" on public.vanity_photos;

create policy "own photos select" on public.vanity_photos
  for select to authenticated using (auth.uid() = user_id);
create policy "own photos insert" on public.vanity_photos
  for insert to authenticated with check (auth.uid() = user_id);
create policy "own photos update" on public.vanity_photos
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- 3) 사진 파일 보관함 (public = false: 주소를 알아도 로그인한 본인만 볼 수 있음)
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

-- 파일 이름 맨 앞 폴더가 내 계정 번호일 때만 허용 (예: "내계정번호/사진id.jpg")
drop policy if exists "own photo files select" on storage.objects;
drop policy if exists "own photo files insert" on storage.objects;
drop policy if exists "own photo files update" on storage.objects;
drop policy if exists "own photo files delete" on storage.objects;

create policy "own photo files select" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photo files insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photo files update" on storage.objects
  for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photo files delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

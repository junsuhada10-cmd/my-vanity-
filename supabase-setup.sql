-- ===== Gyeol Log: Supabase 준비 =====
-- Supabase 화면 왼쪽 "SQL Editor"에 이 파일 내용을 통째로 붙여 넣고 "Run"을 누르세요.
-- 여러 번 실행해도 괜찮아요.
--
-- 만드는 것
-- 1) vanity_data  : 화장품·루틴·체크·시술·날씨 설정·공식 판매처·세일 일정 (계정마다 한 줄)
-- 2) vanity_photos: 사진 일지의 날짜·컨디션·막대·요약 (사진마다 한 줄)
-- 3) photos 보관함: 사진 파일 (비공개)
-- 4) ai_usage     : AI 요약을 하루에 몇 번 불렀는지 (하루 20번까지)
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


-- 4) AI 요약 하루 횟수 (모든 사람·기기를 합쳐 하루 20번, 우리나라 날짜 기준)
create table if not exists public.ai_usage (
  day date primary key,
  used integer not null default 0
);

-- 규칙을 하나도 안 붙여서 표는 아무도 직접 읽거나 고칠 수 없음. 아래 함수로만 셈
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- 부를 때마다 하나를 쓰고 남은 횟수를 돌려줌. 다 썼으면 세지 않고 -1
-- 횟수를 바꾸려면 아래 20을 고쳐서 다시 실행 (api/analyze.js 안내 글의 20도 함께)
create or replace function public.take_ai_call()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  daily_limit constant integer := 20;
  used_now integer;
begin
  insert into public.ai_usage as u (day, used)
  values ((now() at time zone 'Asia/Seoul')::date, 1)
  on conflict (day) do update set used = u.used + 1 where u.used < daily_limit
  returning u.used into used_now;

  if used_now is null then
    return -1;
  end if;
  return daily_limit - used_now;
end;
$$;

revoke all on function public.take_ai_call() from public;
grant execute on function public.take_ai_call() to anon, authenticated;

-- 새로 만든 함수를 Supabase가 바로 알아보게 함
notify pgrst, 'reload schema';

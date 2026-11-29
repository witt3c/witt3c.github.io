begin;
create schema if not exists trip_private;
revoke all on schema trip_private from public, anon, authenticated;
create table if not exists trip_private.books (
  key_hash bytea primary key,
  version bigint not null,
  book jsonb not null
);
-- 邀請連結內的 256 位元隨機密鑰是讀寫旅程的憑證。
create or replace function public.trip_book(secret text, expected bigint default null, proposed jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare h bytea; result jsonb;
begin
  if secret is null or secret !~ '^[0-9a-f]{64}$' then raise exception 'invalid link'; end if;
  h := sha256(convert_to(secret,'UTF8'));
  if proposed is not null then
    if jsonb_typeof(proposed) <> 'object' or length(proposed::text) > 1500000
       or jsonb_typeof(proposed->'members') is distinct from 'array'
       or jsonb_typeof(proposed->'expenses') is distinct from 'array'
       or jsonb_typeof(proposed->'title') is distinct from 'string' then raise exception 'invalid book'; end if;
    if expected = 0 then
      insert into trip_private.books values(h,1,proposed) on conflict do nothing;
    else
      update trip_private.books set book=proposed, version=version+1 where key_hash=h and version=expected;
    end if;
    if not found then return jsonb_build_object('conflict',true); end if;
  end if;
  select jsonb_build_object('book',b.book,'version',b.version) into result from trip_private.books b where key_hash=h;
  return result;
end $$;
revoke all on function public.trip_book(text,bigint,jsonb) from public;
grant execute on function public.trip_book(text,bigint,jsonb) to anon, authenticated;
commit;

create schema shopping_private;
revoke all on schema shopping_private from public,anon,authenticated;
create table shopping_private.members(email text primary key);
insert into shopping_private.members
select distinct m[1] from pg_policies cross join lateral regexp_matches(qual,'''([^'']+@[^'']+)''','g') m
where schemaname='public' and tablename='products' and policyname='family_access';
do $$ begin if (select count(*) from shopping_private.members)<>2 then raise exception 'unexpected family size'; end if; end $$;
create function shopping_private.allow_registration() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from shopping_private.members where email=lower(new.email)) then raise exception 'registration restricted'; end if;
 return new;
end $$;
create trigger shopping_family_only before insert or update of email on auth.users for each row execute function shopping_private.allow_registration();

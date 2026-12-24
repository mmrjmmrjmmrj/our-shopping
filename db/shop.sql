alter table public.products add brand text, add barcode text unique, add photo text, add archived boolean default false, add prices jsonb default '[]';
alter table public.shopping_items add estimate numeric;
alter table public.purchases add receipt text unique, add estimate numeric;
create table public.trip(singleton boolean primary key default true check(singleton), revision bigint default 0, ready boolean default false);
insert into public.trip default values;
alter table public.trip enable row level security;
revoke all on public.trip from public,anon,authenticated;
grant select,update on public.trip to authenticated;
do $$
declare rule text;
begin
 select qual into strict rule from pg_policies where schemaname='public' and tablename='products' and policyname='family_access';
 execute format('create policy family_access on public.trip for all to authenticated using (%s) with check (%s)',rule,rule);
end $$;

create function public.shop_read() returns jsonb language sql stable security invoker set search_path=public as $$
 select jsonb_build_object('revision',revision,'ready',ready,
 'products',array(select p from products p order by name),
 'cart',array(select c from shopping_items c order by name),
 'needs',array(select n from weekly_needs n where not resolved order by created_at desc),
 'history',array(select h from purchases h order by purchased_at desc))
 from trip;
$$;

create function public.shop_write(ver bigint, changes jsonb) returns void language plpgsql security invoker set search_path=public as $$
declare x jsonb; p products; c shopping_items; n weekly_needs; h purchases;
begin
 update trip set revision=revision+1,ready=coalesce((changes->>'ready')::boolean,ready) where revision=ver;
 if not found then raise exception 'stale'; end if;
 for x in select jsonb_array_elements(changes->'products') loop
 p:=jsonb_populate_record(null::products,x);
 insert into products as old(id,name,brand,category,unit,barcode,photo,archived,price,price_date)
 values(p.id,p.name,p.brand,p.category,coalesce(p.unit,'יחידה'),p.barcode,p.photo,coalesce(p.archived,false),p.price,p.price_date)
 on conflict(id) do update set name=p.name,brand=p.brand,category=p.category,barcode=p.barcode,photo=p.photo,archived=p.archived,
 prices=case when old.price is not null and old.price is distinct from p.price then old.prices||jsonb_build_array(jsonb_build_array(old.price_date,old.price)) else old.prices end,
 price=p.price,price_date=p.price_date;
 end loop;
 for x in select jsonb_array_elements(changes->'cart') loop
 c:=jsonb_populate_record(null::shopping_items,x);
 if x->>'remove'='true' then delete from shopping_items where id=c.id;
 else
 insert into shopping_items values(c.*) on conflict(id) do update set name=c.name,category=c.category,quantity=c.quantity,unit_price=c.unit_price,bought=c.bought,estimate=c.estimate;
 end if;
 end loop;
 for x in select jsonb_array_elements(changes->'needs') loop
 n:=jsonb_populate_record(null::weekly_needs,x);
 insert into weekly_needs values(n.*) on conflict(id) do update set resolved=n.resolved;
 end loop;
 if changes ? 'purchase' then
 h:=jsonb_populate_record(null::purchases,changes->'purchase');
 insert into purchases values(h.*);
 end if;
end $$;
revoke execute on function public.shop_read(), public.shop_write(bigint,jsonb) from public,anon;
grant execute on function public.shop_read(), public.shop_write(bigint,jsonb) to authenticated;

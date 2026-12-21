-- Smartbuz: run once in Supabase > SQL Editor
create table sb_profiles (
  id uuid primary key references auth.users on delete cascade,
  business text not null,
  phone text not null,
  role text not null check (role in ('supplier','buyer'))
);
create table sb_products (
  id bigint generated always as identity primary key,
  supplier_id uuid not null default auth.uid() references sb_profiles,
  supplier_name text,
  name text not null,
  unit text not null,
  price numeric not null check (price > 0),
  min_qty int not null check (min_qty > 0),
  active boolean not null default true
);
create table sb_orders (
  id bigint generated always as identity primary key,
  product_id bigint not null references sb_products,
  buyer_id uuid not null default auth.uid() references sb_profiles,
  supplier_id uuid, buyer_name text, buyer_phone text,
  product_name text, unit text, price numeric,
  qty int not null check (qty > 0),
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','delivered')),
  created_at timestamptz not null default now()
);

create function sb_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into sb_profiles values (new.id, new.raw_user_meta_data->>'business',
    new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'role');
  return new;
end $$;
create trigger sb_on_signup after insert on auth.users for each row execute function sb_new_user();

create function sb_fill_product() returns trigger language plpgsql security definer set search_path = public as $$
begin
  select business into new.supplier_name from sb_profiles where id = new.supplier_id;
  return new;
end $$;
create trigger sb_product_fill before insert or update on sb_products for each row execute function sb_fill_product();

-- Prices and names come from the database, never from the browser
create function sb_fill_order() returns trigger language plpgsql security definer set search_path = public as $$
declare p sb_products;
begin
  select * into p from sb_products where id = new.product_id and active;
  if p.id is null then raise exception 'Product not available'; end if;
  if new.qty < p.min_qty then raise exception 'Minimum order is %', p.min_qty; end if;
  new.supplier_id := p.supplier_id; new.product_name := p.name;
  new.unit := p.unit; new.price := p.price; new.status := 'pending';
  select business, phone into new.buyer_name, new.buyer_phone from sb_profiles where id = new.buyer_id;
  return new;
end $$;
create trigger sb_order_fill before insert on sb_orders for each row execute function sb_fill_order();

create function sb_check_status() returns trigger language plpgsql as $$
begin
  if not ((old.status = 'pending' and new.status in ('accepted','rejected'))
       or (old.status = 'accepted' and new.status = 'delivered'))
  then raise exception 'That status change is not allowed'; end if;
  return new;
end $$;
create trigger sb_order_status before update on sb_orders for each row execute function sb_check_status();

alter table sb_profiles enable row level security;
alter table sb_products enable row level security;
alter table sb_orders enable row level security;

create policy own_profile on sb_profiles for select using (id = auth.uid());
create policy see_products on sb_products for select using (active or supplier_id = auth.uid());
create policy add_products on sb_products for insert with check (
  supplier_id = auth.uid() and exists (select 1 from sb_profiles where id = auth.uid() and role = 'supplier'));
create policy edit_products on sb_products for update using (supplier_id = auth.uid());
create policy see_orders on sb_orders for select using (auth.uid() in (buyer_id, supplier_id));
create policy add_orders on sb_orders for insert with check (
  buyer_id = auth.uid() and exists (select 1 from sb_profiles where id = auth.uid() and role = 'buyer'));
create policy manage_orders on sb_orders for update using (supplier_id = auth.uid());

revoke all on sb_profiles, sb_products, sb_orders from anon, authenticated;
grant select on sb_products to anon, authenticated;
grant select on sb_profiles, sb_orders to authenticated;
grant insert (name, unit, price, min_qty) on sb_products to authenticated;
grant update (price, min_qty, active) on sb_products to authenticated;
grant insert (product_id, qty) on sb_orders to authenticated;
grant update (status) on sb_orders to authenticated;

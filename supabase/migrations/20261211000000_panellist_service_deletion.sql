-- Orders keep their recorded product title and amount after a service is removed.
alter table public.panellist_sale_orders
  alter column product_key drop not null,
  drop constraint panellist_sale_orders_product_key_fkey;

alter table public.panellist_sale_orders
  add constraint panellist_sale_orders_product_key_fkey
  foreign key (product_key) references public.panellist_sale_catalog(fact_key) on delete set null;

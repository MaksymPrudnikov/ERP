-- Сервер ERP на Supabase, этап 4 задания «База» (docs/journal/решения-из-заданий.md,
-- «База» → «Серверный контракт»). Запуск: Supabase → SQL Editor → вставить файл →
-- Run. Повторный запуск безопасен: таблицы не пересоздаются, функции
-- заменяются.
--
-- Одна модель записей: строка таблицы ERP (tbl, id) с JSON-данными. Читать и
-- писать — только функциями ниже; прямого доступа к таблицам нет ни у кого,
-- кроме владельца базы. Каждая функция сначала проверяет, что вошедший
-- человек есть в erp_member и не отключён.

create table if not exists public.erp_record (
  tbl text not null,
  id text not null,
  data jsonb,
  cold boolean not null default false,          -- архив (этап 3)
  month text not null default '',               -- месяц архива, YYYY-MM
  ver bigint not null,                          -- rev последней записи
  deleted boolean not null default false,       -- удалённая — строка остаётся, data пустая
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (tbl, id)
);
create index if not exists erp_record_cold on public.erp_record (cold, tbl);
-- Порядок строки в таблице ERP (seq): строки встают на своё место у всех.
-- Дробный: строка, вставленная между двумя, получает seq между ними
-- (bigint отказывал всей команде, 23.10.2026).
alter table public.erp_record add column if not exists seq double precision not null default 0;
alter table public.erp_record alter column seq type double precision;
-- Архив: заказы, к которым относится строка (склад cold ERP ищет по ним).
alter table public.erp_record add column if not exists owners jsonb not null default '[]'::jsonb;

-- Курсор изменений: каждая запись строки — новая строка журнала по порядку.
create table if not exists public.erp_log (
  rev bigserial primary key,
  tbl text not null,
  id text not null,
  at timestamptz not null default now()
);

-- Команда с номером: повтор (ответ потерялся, команда ушла снова) получает
-- прежний ответ и ничего не пишет второй раз.
create table if not exists public.erp_command (
  id text primary key,
  user_id uuid not null,
  device text not null default '',
  build text not null default '',
  at timestamptz not null default now(),
  result jsonb not null
);

-- Счётчики: заказы, счета, PS — по одному подряд внутри команды;
-- внутренние номера (стёкла, юниты, сканы, обрезки) — блоками.
create table if not exists public.erp_counter (
  name text primary key,
  next bigint not null default 1
);

-- Люди: вход Supabase Auth + запись здесь. Без записи (или отключённый) —
-- ни чтения, ни записи. admin заводит и отключает других.
create table if not exists public.erp_member (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  admin boolean not null default false,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
-- Галочки разделов человека — те же ключи, что USER_SECTIONS в erp/access.js.
alter table public.erp_member add column if not exists sections text[] not null default '{}';

-- Какие таблицы ERP закрыты разделом (пусто — открыто всем участникам).
-- Деньги — Finance, комиссии — Commissions, закупки — Purchasing, люди —
-- Users (журнал входов пишут все, читает Users). Остальное общее: заказ
-- читают и меняют и офис, и станции. Цены внутри заказа — erp_money_keys.
-- Условия оплаты заказа (financeTerms) пишет Save заказа, журнал денег
-- (financeEvent) — смена клиента заказа: офис без Finance их пишет, а
-- условия и читает (ключ — заказ: не видя их, офис спорил бы с сервером).
-- Без этого Save заказа офисом без Finance отказывал целиком (24.10.2026).
-- Раздел правила — один или несколько через запятую («finance,sales»).
-- Оплаты и возвраты Sales читает, но не пишет (владелец, 24.10.2026: при
-- выдаче продавец должен видеть, что оплачено 20 или 50 %).
create table if not exists public.erp_table_rule (
  tbl text primary key,
  read_section text,
  write_section text
);
insert into public.erp_table_rule (tbl, read_section, write_section) values
  ('receipt','finance,sales,commissions','finance'), ('refund','finance,sales,commissions','finance'), ('financeEvent','finance',null),
  ('financeExport','finance','finance'), ('financeExportBatch','finance','finance'),
  ('referrer','commissions','commissions'), ('referrerPayout','commissions','commissions'),
  ('supplier','purchasing','purchasing'), ('purchasingEvent','purchasing','purchasing'), ('purchaseOrder','purchasing,inventory','purchasing'),
  ('purchaseReceipt','purchasing,inventory','purchasing'), ('purchaseDeliveryRequest','purchasing,inventory','purchasing'),
  ('purchaseInvoice','purchasing','purchasing'), ('purchasePayment','purchasing','purchasing'),
  ('user',null,'users'), ('authEvent','users',null), ('costSetup','cost','cost')
on conflict (tbl) do nothing;
-- Правила меняют в ERP (Users → Cloud → Access, erp_rules_set): повторный
-- запуск файла их не трогает. Один раз — правки v5.259 поверх правил
-- прежних запусков; отметка — строка erp_counter.
do $$ begin
  if not exists (select 1 from public.erp_counter where name = 'rules-v5259') then
    update public.erp_table_rule set read_section = 'finance,sales' where tbl in ('receipt','refund');
    update public.erp_table_rule set write_section = null where tbl = 'financeEvent';
    delete from public.erp_table_rule where tbl = 'financeTerms';
    insert into public.erp_counter (name, next) values ('rules-v5259', 1);
  end if;
  -- v5.263 (аудит 25.10.2026, A-5): склад считает остаток и On order по
  -- приёмкам и заказам поставщику, комиссии — по оплатам. Правило, которое
  -- уже поменяли в ERP, не трогается.
  if not exists (select 1 from public.erp_counter where name = 'rules-v5263') then
    update public.erp_table_rule set read_section = 'purchasing,inventory'
      where tbl in ('purchaseOrder','purchaseReceipt','purchaseDeliveryRequest') and read_section = 'purchasing';
    update public.erp_table_rule set read_section = 'finance,sales,commissions'
      where tbl in ('receipt','refund') and read_section = 'finance,sales';
    insert into public.erp_counter (name, next) values ('rules-v5263', 1);
  end if;
  -- v5.375 (8.12.2026): накладные и цель маржи (costSetup) — только Cost & margin.
  if not exists (select 1 from public.erp_counter where name = 'rules-v5375') then
    insert into public.erp_table_rule (tbl, read_section, write_section) values ('costSetup', 'cost', 'cost') on conflict (tbl) do nothing;
    insert into public.erp_counter (name, next) values ('rules-v5375', 1);
  end if;
  -- v5.445 (25.12.2026): прайсы клиентов — тем, кому видны цены продажи (erp_sees_list). Правило из ERP не трогается.
  if not exists (select 1 from public.erp_counter where name = 'rules-v5445') then
    insert into public.erp_table_rule (tbl, read_section, write_section)
      values ('priceList', 'sales,finance,commissions,masterdata,customers', 'sales,finance,commissions,masterdata,customers') on conflict (tbl) do nothing;
    insert into public.erp_counter (name, next) values ('rules-v5445', 1);
  end if;
end $$;

alter table public.erp_record enable row level security;
alter table public.erp_log enable row level security;
alter table public.erp_command enable row level security;
alter table public.erp_counter enable row level security;
alter table public.erp_member enable row level security;
alter table public.erp_table_rule enable row level security;
revoke all on public.erp_record, public.erp_log, public.erp_command, public.erp_counter, public.erp_member, public.erp_table_rule from public, anon, authenticated;
revoke all on sequence public.erp_log_rev_seq from public, anon, authenticated;

-- Кто вошёл: ошибка, если не участник.
create or replace function public.erp_me() returns public.erp_member
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.erp_member;
begin
  select * into m from public.erp_member where user_id = auth.uid() and active;
  if not found then raise exception 'Not a member of this shop.' using errcode = '42501'; end if;
  return m;
end $$;

-- Может ли человек раздел: администратор — всё; пустой раздел — все.
create or replace function public.erp_can(m public.erp_member, section text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select section is null or m.admin or string_to_array(section, ',') && m.sections
$$;
create or replace function public.erp_can_read(m public.erp_member, t text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select public.erp_can(m, (select read_section from public.erp_table_rule where tbl = t))
$$;
-- Отметку Upload (_upload) пишет только администратор: Download ей верит
-- (аудит Codex 09.11.2026, F07). Не правилом таблицы — erp_rules_set
-- переписывает их все.
create or replace function public.erp_can_write(m public.erp_member, t text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select (t <> '_upload' or m.admin) and public.erp_can(m, (select write_section from public.erp_table_rule where tbl = t))
$$;
-- Деньги заказов (владелец, 22.10.2026: «цены не должны доходить до пользователя»; 25.12.2026 — на сервере): цены и суммы заказа видит
-- тот, у кого Sales, Finance или Commissions (им же открыты оплаты); цены продажи каталога — ещё Data и Customers (прайс в карточке).
create or replace function public.erp_sees_price(m public.erp_member) returns boolean
language sql stable set search_path = public, pg_temp as $$ select public.erp_can(m, 'sales,finance,commissions') $$;
create or replace function public.erp_sees_list(m public.erp_member) returns boolean
language sql stable set search_path = public, pg_temp as $$ select public.erp_can(m, 'sales,finance,commissions,masterdata,customers') $$;
-- Строка архива (_archive) читается ещё и по правилу своей таблицы: выписка
-- `L:<таблица>:<id>` — как та таблица (оплата — как оплата), указатель Sales
-- — как заказ (аудит 25.10.2026, A-6). Пишется так же — по правилу записи
-- своей таблицы: с одним Production архив оплат переписывали с планшета
-- (аудит 24.11.2026, В4).
create or replace function public.erp_can_read_row(m public.erp_member, t text, id text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select public.erp_can_read(m, t) and (t <> '_archive' or public.erp_can_read(m,
    case when id like 'L:%:%' then split_part(id, ':', 2) else 'salesOrder' end) and (id not like 'L:salesOrder:%' or public.erp_sees_price(m)))
$$;
create or replace function public.erp_can_write_row(m public.erp_member, t text, id text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select public.erp_can_write(m, t) and (t <> '_archive' or public.erp_can_write(m,
    case when id like 'L:%:%' then split_part(id, ':', 2) else 'salesOrder' end))
$$;

-- Закупочные цены и себестоимость (владелец, 07.12.2026: «не все должны
-- иметь доступ»; 08.12.2026 — закрыть и на сервере, не только на экране).
-- Без Cost & margin и без Purchasing строка приходит с null вместо закупочной
-- цены и фрахта карточек Data, цены строк заказа поставщику и приёмки (их
-- читает и Inventory) и «было → стало» этих полей в журнале Data. Без Cost &
-- margin — ещё Cost, Margin $ и Margin % строки архива заказа. Ключи — те же,
-- что прячет экран (MD_COST_FIELDS в erp/views/masterdata.js). Копия строки
-- в архиве (`L:<таблица>:<id>`) — по своей таблице.
-- 25.12.2026: без цен заказа (erp_sees_price) — Total, Receipts и Balance строки архива и суммы в журнале заказа; без цен продажи
-- (erp_sees_list) — «было → стало» журнала Data. Сами цены заказа и каталога — erp_money_keys.
create or replace function public.erp_secret_keys(m public.erp_member, t text, id text, d jsonb) returns text[]
language plpgsql stable set search_path = public, pg_temp as $$
declare k text[] := '{}'; o jsonb; src text := case when t = '_archive' and id like 'L:%:%' then split_part(id, ':', 2) else t end;
begin
  if d is null or jsonb_typeof(d) = 'null' or src = 'salesOrder' and t <> '_archive' then return k; end if;
  if not public.erp_can(m, 'cost,purchasing') then
    if src in ('purchaseOrder','purchaseReceipt','purchaseDeliveryRequest') then k := array['price','purchasePrice','freightPct'];
    elsif src = 'masterDataEvent' then
      o := case when jsonb_typeof(d) = 'string' then (d #>> '{}')::jsonb else d end;
      if o->>'field' in ('purchasePrice','freightPct','supply','priceDate','currency') then k := array['was','now']; end if;
      -- Удалённая точка поставки хранит свою строку (data) — её цена тоже закрыта.
      k := k || array['purchasePrice','freightPct'];
    else k := array['purchasePrice','freightPct'];
    end if;
  end if;
  if src = 'masterDataEvent' and not public.erp_sees_list(m) then k := k || array['was','now']; end if;
  if not public.erp_sees_price(m) then
    if t = '_archive' and id not like 'L:%:%' then k := k || array['total','receipts','balance']; end if;
    if src = 'orderEvent' and (case when jsonb_typeof(d) = 'string' then d #>> '{}' else d::text end) ~ '"what"\s*:\s*"(Price by hand|Adjustments|Surcharge|Cancellation charge|Released with balance due)"|"note"\s*:\s*"[^"]*\$ ?[0-9]'
      then k := k || array['note']; end if;
  end if;
  if t = '_archive' and id not like 'L:%:%' and not public.erp_can(m, 'cost') then k := k || array['cost','profit','margin']; end if;
  return k;
end $$;
-- Цены продажи, которых человек не видит, — имена полей (часть регулярного выражения); пусто — видит. Заказ: ручные цены, ставки работ,
-- сборы, поправки, отмены и цены снимка priceBook; вес, площадь, рецепт и единицы снимка остаются — по ним цех считает вес и размеры.
-- Остальные таблицы — цены карточек Data. Приходят нулём, а не null: пустую цену стекла ERP заполняет заводской (glassApplySalePrices).
create or replace function public.erp_money_keys(m public.erp_member, t text) returns text[]
language sql stable set search_path = public, pg_temp as $$
  select case when t = 'salesOrder' and public.erp_sees_price(m) is not true
      then array['priceOverride','priceManual','catalogRate','orderRate','rate','amount','value','charge','chargeOverride','snap:surcharges',
        '(?:glass|interlayer|item|minCharge|svcMin):[^"\\]*']
    when t not in ('salesOrder','_archive') and public.erp_sees_list(m) is not true
      then array['salePrice','salePriceAnnealed','salePriceTempered','minCharge'] || case when t = 'serviceRate' then array['price'] else '{}' end
    else '{}' end
$$;
-- Чтение: значения закрытых ключей в тексте строки — null (текст журналов — пустая строка); порядок ключей ERP остаётся прежним.
drop function if exists public.erp_secret_text(text, text[], jsonb);
create or replace function public.erp_secret_text(txt text, keys text[]) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if cardinality(keys) = 0 then return txt; end if;
  txt := regexp_replace(txt, '("(?:' || array_to_string(keys, '|') || ')"\s*:\s*)(-?[0-9][0-9.eE+-]*|"(?:[^"\\]|\\.)*"|true|false)', '\1null', 'g');
  if keys && array['was','now','note'] then txt := regexp_replace(txt, '("(?:was|now|note)"\s*:\s*)null', '\1""', 'g'); end if;
  return txt;
end $$;
-- Числа цен — 0.
create or replace function public.erp_money_text(txt text, keys text[]) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when cardinality(keys) = 0 then txt
    else regexp_replace(txt, '("(?:' || array_to_string(keys, '|') || ')"\s*:\s*)-?[0-9][0-9.eE+-]*', '\10', 'g') end
$$;
-- Заказ без цен: надбавки сняты, в снимке цен — отметка «snap:hidden»: по ней ERP не считает сумм заказа и говорит, что цены скрыты
-- (salesPricesHidden, erp/sales/data), а сервер не верит нулям при записи.
create or replace function public.erp_money_mark(txt text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  txt := regexp_replace(txt, '("snap:surcharges"\s*:\s*)"(?:[^"\\]|\\.)*"', '\1"[]"', 'g');
  if txt ~ '"priceBook"\s*:\s*\{\s*\}' then return regexp_replace(txt, '("priceBook"\s*:\s*\{)\s*\}', '\1"snap:hidden":"1"}'); end if;
  if txt ~ '"priceBook"\s*:\s*\{' then return regexp_replace(txt, '("priceBook"\s*:\s*\{)', '\1"snap:hidden":"1",'); end if;
  return regexp_replace(txt, '("orderCharges"\s*:)', '"priceBook":{"snap:hidden":"1"},\1');
end $$;
-- Где в строке лежат ключи key (регулярное выражение): путь (элемент списка — по id, без id — по месту, в конце сам ключ) и значение.
create or replace function public.erp_secret_paths(d jsonb, key text) returns table (path text, val jsonb)
language sql immutable set search_path = public, pg_temp as $$
  with recursive w(path, v) as (
    select '', d
    union all
    select w.path || x.step, x.v from w cross join lateral (
      select '/' || e.key as step, e.value as v from jsonb_each(case when jsonb_typeof(w.v) = 'object' then w.v else '{}'::jsonb end) e
      union all
      select '#' || coalesce(case when jsonb_typeof(a.value) = 'object' then a.value->>'id' end, a.ordinality::text), a.value
        from jsonb_array_elements(case when jsonb_typeof(w.v) = 'array' then w.v else '[]'::jsonb end) with ordinality a
    ) x where jsonb_typeof(x.v) in ('object', 'array')
  )
  select w.path || '/' || e.key, e.value from w cross join lateral jsonb_each(w.v) e where jsonb_typeof(w.v) = 'object' and e.key ~ ('^(?:' || $2 || ')$')
$$;
-- Запись: значения закрытых ключей — из записанной строки old, каждое со своего места. Раньше искались только в корне строки, а у
-- приёмки и заказа поставщику цены лежат в lines: заметка склада стирала цены прихода (аудит 22.12.2026, №21). Новая строка — null.
-- Все ключи — одним проходом: у заказа на 500 строк цен тысячи, и станция пишет его каждым сканом (25.12.2026).
-- distinct on: два элемента списка с одним id давали место дважды, и строка выходила битой (аудит 28.12.2026).
create or replace function public.erp_secret_keep(txt text, keys text[], old jsonb) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare rk text := array_to_string(keys, '|'); rx text; parts text[]; names text[]; marked text;
begin
  if cardinality(keys) = 0 then return txt; end if;
  rx := '"(' || rk || ')"\s*:\s*(?:-?[0-9][0-9.eE+-]*|"(?:[^"\\]|\\.)*"|true|false|null)';
  parts := regexp_split_to_array(txt, rx);
  if cardinality(parts) < 2 then return txt; end if;
  select array_agg(x.m[1] order by x.i) into names from regexp_matches(txt, rx, 'g') with ordinality x(m, i);
  -- Вместо значений — их номера по порядку: по номеру видно, какому месту строки принадлежит каждое.
  select string_agg(a.p || coalesce('"' || b.k || '":' || a.i, ''), '' order by a.i) into marked
    from unnest(parts) with ordinality a(p, i) left join unnest(names) with ordinality b(k, i) on b.i = a.i;
  return (select string_agg(a.p || coalesce('"' || b.k || '":' || coalesce(v.was, 'null'::jsonb)::text, ''), '' order by a.i)
    from unnest(parts) with ordinality a(p, i) left join unnest(names) with ordinality b(k, i) on b.i = a.i
    left join (select distinct on (1) (n.val #>> '{}')::int as i, o.val as was from public.erp_secret_paths(marked::jsonb, rk) n
      join public.erp_secret_paths(old, rk) o on o.path = n.path where jsonb_typeof(n.val) = 'number') v on v.i = a.i);
end $$;

-- Пароль и PIN людей (аудит 22.12.2026, №20): отпечаток пароля получает только тот, у кого Users (со входом сервера он никому не нужен),
-- PIN — ещё компьютеры станций (Production, Shipping). Остальным вместо отпечатка — нули: «пароль есть», но не подходит никакой.
create or replace function public.erp_user_lock(m public.erp_member, txt text) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare lock text := '\1{"algo":"sha256-salt","salt":"' || repeat('0', 32) || '","hash":"' || repeat('0', 64) || '"}';
begin
  if public.erp_can(m, 'users') then return txt; end if;
  txt := regexp_replace(txt, '("password"\s*:\s*)\{[^{}]*\}', lock, 'g');
  if not public.erp_can(m, 'production,shipping') then txt := regexp_replace(txt, '("pin"\s*:\s*)\{[^{}]*\}', lock, 'g'); end if;
  return txt;
end $$;
-- Запись строки с нулями не меняет пароль и PIN: значение — из записанной строки.
create or replace function public.erp_user_keep(txt text, old jsonb) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare k text;
begin
  foreach k in array array['password','pin'] loop
    txt := regexp_replace(txt, '("' || k || '"\s*:\s*)\{[^{}]*"0{64}"[^{}]*\}', '\1' || replace(coalesce(old->k, 'null'::jsonb)::text, '\', '\\'), 'g');
  end loop;
  return txt;
end $$;
create or replace function public.erp_redact(m public.erp_member, t text, id text, d jsonb) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare k text[] := public.erp_secret_keys(m, t, id, d); txt text; money text[] := public.erp_money_keys(m, t);
begin
  if d is null or jsonb_typeof(d) = 'null' or cardinality(k) = 0 and t <> 'user' and cardinality(money) = 0 then return d; end if;
  txt := public.erp_secret_text(case when jsonb_typeof(d) = 'string' then d #>> '{}' else d::text end, k);
  txt := public.erp_money_text(txt, money);
  if t = 'salesOrder' and cardinality(money) > 0 then txt := public.erp_money_mark(txt); end if;
  if t = 'user' then txt := public.erp_user_lock(m, txt); end if;
  return case when jsonb_typeof(d) = 'string' then to_jsonb(txt) else txt::jsonb end;
end $$;

-- Запись: change-set целиком или ничего.
--   expect  — [{tbl,id,ver}]: ver строки сейчас; 0 — строки ещё нет.
--             Не совпал хоть один — конфликт, ничего не записано.
--   changes — [{tbl,id,data,cold?,month?,owners?,number?,blind?}]; data null — удалить.
--             blind — у компьютера нет цен этой строки (cloudPricesLate в erp/cloud-sync): цены остаются записанными, кто бы ни вошёл.
--             data не JSON — отказ всей команды (аудит 28.12.2026: битая строка останавливала остальные компьютеры).
--             number {name, value, prefix, pad} — новая строка с номером
--             документа (заказ, счёт, PS): value — номер, который дал
--             компьютер (prefix + цифры). Сервер ставит следующий номер
--             счётчика name, но не меньше value: так счётчик начинается с
--             уже выданных номеров. Номер занят — строка получает
--             следующий, и value меняется на него во всех строках команды
--             — только в полях номера и ссылок на документ (no, order, ps…)
--             и в строке списка (рейс — список PS); PO клиента, Mark и Notes
--             с тем же текстом не меняются (аудит 25.10.2026, A-4). Так же
--             меняет очередь ERP — cloudRenumber в erp/cloud-sync.js.
--   grp     — {id, part, total}: один Save, разбитый ERP на части (больше 500
--             строк или 1 МБ). Части до последней ждут в erp_stage и ничего
--             не пишут ({ok, staged}); последняя сверяет и пишет все части
--             вместе — конфликт в любой отклоняет Save целиком (аудит Codex
--             08.11.2026, C3). Части нет (пропала) — отказ всего Save.
-- Ответ: {ok, rev, vers:{"tbl|id":ver}, numbers:{"tbl|id":"номер"}} или
--        {ok:false, conflict:[{tbl,id,ver,now}]}.
create table if not exists public.erp_stage (
  grp text not null,
  part int not null,
  total int not null,
  user_id uuid not null,
  expect jsonb not null,
  changes jsonb not null,
  at timestamptz not null default now(),
  primary key (grp, part)
);
alter table public.erp_stage enable row level security;
revoke all on public.erp_stage from public, anon, authenticated;
drop function if exists public.erp_apply(text, text, text, jsonb, jsonb);
create or replace function public.erp_apply(command_id text, build text, device text, expect jsonb, changes jsonb, grp jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  me public.erp_member := public.erp_me();
  prev jsonb; e jsonb; c jsonb; cur bigint; bad jsonb := '[]'::jsonb;
  r bigint; d jsonb; n bigint; vers jsonb; nums jsonb := '{}'::jsonb; res jsonb;
  v text; pre text; t text; swap jsonb := '[]'::jsonb; i int; txt text; keys text;
  g text; g_part int; g_total int; st record; sk text[]; od jsonb; hid boolean;
begin
  if coalesce(command_id, '') = '' then raise exception 'Command id is required.'; end if;
  if jsonb_typeof(coalesce(changes, 'null')) <> 'array' or jsonb_typeof(coalesce(expect, '[]')) <> 'array' then
    raise exception 'Changes and expect must be arrays.';
  end if;
  -- Одна запись за раз: rev в журнале идут в порядке записи.
  perform pg_advisory_xact_lock(7240001);
  -- Повтор — только своей команды: чужой id не отдаёт чужой ответ (Н6).
  select result into prev from public.erp_command where id = command_id and user_id = me.user_id;
  if found then return prev; end if;
  if exists (select 1 from public.erp_command where id = command_id) then raise exception 'Command id is taken.'; end if;

  -- Save частями: до последней — в erp_stage; последняя забирает все.
  if grp is not null and coalesce((grp->>'total')::int, 1) > 1 then
    g := grp->>'id'; g_part := (grp->>'part')::int; g_total := (grp->>'total')::int;
    if coalesce(g, '') = '' or g_part is null or g_part < 0 or g_part >= g_total then raise exception 'Bad command group.'; end if;
    if g_part < g_total - 1 then
      delete from public.erp_stage where at < now() - interval '2 days';
      insert into public.erp_stage (grp, part, total, user_id, expect, changes)
        values (g, g_part, g_total, me.user_id, coalesce(expect, '[]'::jsonb), changes) on conflict on constraint erp_stage_pkey do nothing;
      res := jsonb_build_object('ok', true, 'staged', true);
      insert into public.erp_command (id, user_id, device, build, result)
        values (command_id, me.user_id, coalesce(device, ''), coalesce(build, ''), res);
      return res;
    end if;
    if (select count(*) from public.erp_stage s where s.grp = g and s.user_id = me.user_id and s.total = g_total) <> g_total - 1 then
      delete from public.erp_stage s where s.grp = g;
      res := jsonb_build_object('ok', false, 'conflict', '[]'::jsonb, 'lost', true);
      insert into public.erp_command (id, user_id, device, build, result)
        values (command_id, me.user_id, coalesce(device, ''), coalesce(build, ''), res);
      return res;
    end if;
    e := '[]'::jsonb; c := '[]'::jsonb;
    for st in select s.expect, s.changes from public.erp_stage s where s.grp = g order by s.part loop
      e := e || st.expect; c := c || st.changes;
    end loop;
    delete from public.erp_stage s where s.grp = g;
    expect := e || coalesce(expect, '[]'::jsonb); changes := c || changes;
  end if;

  -- Таблица чужого раздела — отказ всей команды, ничего не записано.
  select coalesce(jsonb_agg(distinct x->>'tbl'), '[]'::jsonb) into bad
    from jsonb_array_elements(changes) x where not public.erp_can_write_row(me, x->>'tbl', x->>'id');
  if jsonb_array_length(bad) > 0 then
    res := jsonb_build_object('ok', false, 'denied', bad);
    insert into public.erp_command (id, user_id, device, build, result)
      values (command_id, me.user_id, coalesce(device, ''), coalesce(build, ''), res);
    return res;
  end if;

  -- Сверка версий — одним запросом: перебор строк по очереди рос в квадрате, Save на 5 000 строк держал остальные ПК до 16 с (аудит
  -- 22.12.2026, №25).
  select coalesce(jsonb_agg(jsonb_build_object('tbl', x.tbl, 'id', x.id, 'ver', x.ver, 'now', coalesce(r.ver, 0)) order by x.n), '[]'::jsonb) into bad
    from (select y.value->>'tbl' as tbl, y.value->>'id' as id, (y.value->>'ver')::bigint as ver, y.ordinality as n
            from jsonb_array_elements(coalesce(expect, '[]')) with ordinality y) x
    left join public.erp_record r on r.tbl = x.tbl and r.id = x.id and not r.deleted
    where coalesce(r.ver, 0) <> coalesce(x.ver, 0);
  -- Строка есть на сервере, а версии команда не знает — не затирать вслепую:
  -- конфликт, ERP возьмёт серверную копию (аудит 24.11.2026, С5). Upload
  -- администратора (команды up-…) пишет базу целиком и продолжает прерванный.
  if not (me.admin and command_id like 'up-%') then
    select bad || coalesce(jsonb_agg(jsonb_build_object('tbl', x.tbl, 'id', x.id, 'ver', null, 'now', r.ver) order by x.n), '[]'::jsonb) into bad
      from (select y.value->>'tbl' as tbl, y.value->>'id' as id, y.ordinality as n from jsonb_array_elements(changes) with ordinality y) x
      join public.erp_record r on r.tbl = x.tbl and r.id = x.id and not r.deleted
      where (x.tbl, x.id) not in (select coalesce(z->>'tbl', ''), coalesce(z->>'id', '') from jsonb_array_elements(coalesce(expect, '[]')) z);
  end if;

  if jsonb_array_length(bad) > 0 then
    res := jsonb_build_object('ok', false, 'conflict', bad);
  else
    -- Номера документов — сначала все, затем запись: замена идёт по всей команде.
    for c in select * from jsonb_array_elements(changes) loop
      if coalesce(c->>'tbl', '') = '' or coalesce(c->>'id', '') = '' then raise exception 'Each change needs tbl and id.'; end if;
      if c ? 'number' and jsonb_typeof(c->'data') is distinct from 'null' then
        v := c->'number'->>'value'; pre := coalesce(c->'number'->>'prefix', '');
        if pre !~ '^[A-Za-z-]{0,8}$' or v is null or left(v, length(pre)) <> pre or substr(v, length(pre) + 1) !~ '^[0-9]{1,15}$' then
          raise exception 'Bad document number.';
        end if;
        -- Счётчик — только из CLOUD_NUMBER (erp/cloud-sync), скачок — как у erp_take: одна строка с номером 999999999999999 оставляла
        -- цех без номеров заказов (аудит 28.12.2026).
        if coalesce(c->'number'->>'name', '') not in ('order','quote','receipt','refund','shipment','ncr','po','pi','pp','gr','dr','customer')
          or substr(v, length(pre) + 1)::bigint > coalesce((select k.next from public.erp_counter k where k.name = c->'number'->>'name'), 1) + 100000000 then
          raise exception 'Bad document number.';
        end if;
        insert into public.erp_counter as k (name, next) values (c->'number'->>'name', substr(v, length(pre) + 1)::bigint + 1)
          on conflict (name) do update set next = greatest(k.next, substr(v, length(pre) + 1)::bigint) + 1
          returning next - 1 into n;
        -- pad — до 12 знаков: 100 000 000 клал сервер по памяти (С4).
        i := least(greatest(coalesce((c->'number'->>'pad')::int, 0), 0), 12);
        t := pre || case when length(n::text) >= i then n::text else lpad(n::text, i, '0') end;
        nums := nums || jsonb_build_object((c->>'tbl') || '|' || (c->>'id'), t);
        if t <> v then swap := swap || jsonb_build_array(jsonb_build_array(v, t)); end if;
      end if;
    end loop;
    for c in select * from jsonb_array_elements(changes) loop
      d := case when jsonb_typeof(c->'data') = 'null' or c->'data' is null then null else c->'data' end;
      -- Строка приходит текстом JSON (порядок ключей как у ERP) или объектом.
      -- Замена в два шага: новый номер одной пары бывает старым у другой.
      if d is not null and jsonb_array_length(swap) > 0 then
        txt := case when jsonb_typeof(d) = 'string' then d #>> '{}' else d::text end;
        keys := 'businessNumber|number|no|order|orderNumber|ps|doc|before|after' || case c->>'tbl' when 'orderEvent' then '|note' when 'customer' then '|code' else '' end;
        for i in 0 .. jsonb_array_length(swap) - 1 loop
          txt := regexp_replace(txt, '("(?:' || keys || ')"\s*:\s*|[\[,]\s*)"' || (swap->i->>0) || '"(?=\s*[,\]}])',
                                '\1"' || chr(1) || i || chr(1) || '"', 'g');
        end loop;
        for i in 0 .. jsonb_array_length(swap) - 1 loop
          txt := replace(txt, '"' || chr(1) || i || chr(1) || '"', '"' || (swap->i->>1) || '"');
        end loop;
        d := case when jsonb_typeof(d) = 'string' then to_jsonb(txt) else txt::jsonb end;
      end if;
      -- Человек без доступа к ценам их не меняет и не стирает: строка пришла
      -- к нему с null (erp_redact). Значение — из записанной строки.
      if d is not null then
        -- Строка без цен узнаётся по отметке компьютера (blind), заказ — и по самой строке: вошёл человек с Sales, а здесь ещё копия с нулями.
        hid := coalesce(c->>'blind', '') = 'true' or c->>'tbl' = 'salesOrder' and position('"snap:hidden' in (d #>> '{}')) > 0;
        sk := public.erp_secret_keys(me, c->>'tbl', c->>'id', d) || public.erp_money_keys(case when hid then null else me end, c->>'tbl');
        if cardinality(sk) > 0 or c->>'tbl' = 'user' then
          select x.data into od from public.erp_record x where x.tbl = c->>'tbl' and x.id = c->>'id' and not x.deleted;
          od := case when jsonb_typeof(od) = 'string' then (od #>> '{}')::jsonb else od end;
          txt := case when jsonb_typeof(d) = 'string' then d #>> '{}' else d::text end;
          -- Имя поля буквами \u0061 проходило мимо поиска цен; ERP так не пишет (JSON.stringify оставляет латиницу как есть).
          if txt ~ '(^|[^\\])(\\\\)*\\u00[2-7][0-9A-Fa-f]' then raise exception 'Bad row text.'; end if;
          txt := public.erp_secret_keep(txt, sk, od);
          if c->>'tbl' = 'user' then txt := public.erp_user_keep(txt, od); end if;
          -- Отметка уходит с одной запятой: последняя в списке оставляла «…,}» — не JSON.
          if hid then txt := regexp_replace(txt, ',\s*"snap:hidden"\s*:\s*"1"|"snap:hidden"\s*:\s*"1"\s*,?\s*', '', 'g'); end if;
          d := case when jsonb_typeof(d) = 'string' then to_jsonb(txt) else txt::jsonb end;
        end if;
        if jsonb_typeof(d) = 'string' then perform (d #>> '{}')::json; end if;
      end if;
      insert into public.erp_log (tbl, id) values (c->>'tbl', c->>'id') returning rev into r;
      insert into public.erp_record as x (tbl, id, data, cold, month, owners, ver, seq, deleted, updated_at, updated_by)
        values (c->>'tbl', c->>'id', d, coalesce((c->>'cold')::boolean, false), coalesce(c->>'month', ''),
          case when jsonb_typeof(c->'owners') = 'array' then c->'owners' else '[]'::jsonb end, r, coalesce((c->>'seq')::float8, 0), d is null, now(), me.user_id)
        on conflict (tbl, id) do update set data = excluded.data, cold = excluded.cold, month = excluded.month, owners = excluded.owners, seq = excluded.seq,
          ver = excluded.ver, deleted = excluded.deleted, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
    end loop;
    select coalesce(jsonb_object_agg(r2.tbl || '|' || r2.id, r2.ver), '{}'::jsonb) into vers
      from (select distinct x->>'tbl' as tbl, x->>'id' as id from jsonb_array_elements(changes) x) k join public.erp_record r2 on r2.tbl = k.tbl and r2.id = k.id;
    res := jsonb_build_object('ok', true, 'rev', (select coalesce(max(rev), 0) from public.erp_log), 'vers', vers, 'numbers', nums);
  end if;

  insert into public.erp_command (id, user_id, device, build, result)
    values (command_id, me.user_id, coalesce(device, ''), coalesce(build, ''), res);
  return res;
end $$;

-- Команда ERP пишет набор целиком (большой Save и пачка архива — частями,
-- последняя часть пишет все): 8 с Supabase по умолчанию на это не хватало
-- (первый архив новой базы, 09.11.2026). Действует на новые соединения.
alter role authenticated set statement_timeout = '60s';

-- Блок внутренних номеров: первый номер блока из n подряд, не меньше from_n
-- (следующий за уже выданными в базе). Пропуски допустимы (решение
-- владельца 22.10.2026).
drop function if exists public.erp_take(text, int);
create or replace function public.erp_take(counter text, n int, from_n bigint default 0)
returns bigint language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); first bigint;
begin
  -- Блоки — только внутренних номеров (CLOUD_BLOCK в erp/cloud-sync.js): номера заказов, PS и счетов выдаёт одна запись (erp_apply).
  -- Раньше любой участник мог сдвинуть и их (аудит 22.12.2026, №38).
  if coalesce(counter, '') not in ('glass','unit','scan','offcut','batch','journal') then raise exception 'Unknown number block.'; end if;
  if from_n > coalesce((select k.next from public.erp_counter k where k.name = counter), 1) + 100000000 then raise exception 'Number block starts too far ahead.'; end if;
  if n is null or n < 1 or n > 10000 then raise exception 'Block size must be 1–10000.'; end if;
  insert into public.erp_counter as k (name, next) values (counter, greatest(coalesce(from_n, 0), 1) + n)
    on conflict (name) do update set next = greatest(k.next, coalesce(from_n, 0)) + n
    returning next - n into first;
  return first;
end $$;

-- Версия программы в отметке Upload (cloudVersionCheck в erp/cloud-sync): поднимает любой участник и только вверх. Раньше её писал
-- один администратор, и пока он не откроет новую версию, старые вкладки стирали новые поля (аудит 28.12.2026).
create or replace function public.erp_version(v int)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); d jsonb; r bigint;
begin
  perform pg_advisory_xact_lock(7240001);
  select case when jsonb_typeof(x.data) = 'string' then (x.data #>> '{}')::jsonb else x.data end into d
    from public.erp_record x where x.tbl = '_upload' and x.id = 'state' and not x.deleted;
  if d is null or v is null or v > 1000000 or v <= coalesce((d->>'ver')::int, 0) then return; end if;
  insert into public.erp_log (tbl, id) values ('_upload', 'state') returning rev into r;
  update public.erp_record set data = to_jsonb((d || jsonb_build_object('ver', v))::text), ver = r, updated_at = now(), updated_by = me.user_id
    where tbl = '_upload' and id = 'state';
end $$;

-- Изменения после rev since (горячее; архив — erp_cold_of). Удалённые приходят
-- с deleted = true. last — rev, с которого спрашивать дальше.
create or replace function public.erp_changes(since bigint, lim int default 2000)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); rows jsonb; last bigint;
begin
  with l as (
    select tbl, id, max(rev) as rev from (
      select tbl, id, rev from public.erp_log where rev > coalesce(since, 0) order by rev limit greatest(1, least(coalesce(lim, 2000), 10000))
    ) s group by tbl, id
  )
  -- Строки чужого раздела не приходят, но курсор last идёт дальше.
  select coalesce(jsonb_agg(jsonb_build_object('tbl', r.tbl, 'id', r.id, 'ver', r.ver, 'seq', r.seq, 'deleted', r.deleted,
           'cold', r.cold, 'data', case when r.cold then null else public.erp_redact(me, r.tbl, r.id, r.data) end) order by l.rev)
           filter (where public.erp_can_read_row(me, r.tbl, r.id)), '[]'::jsonb),
         max(l.rev)
    into rows, last
    from l join public.erp_record r on r.tbl = l.tbl and r.id = l.id;
  return jsonb_build_object('rows', rows, 'last', coalesce(last, since, 0));
end $$;

-- Архивные строки по ключам: опрос и Download приносят их без данных, данные
-- — отсюда, пачками.
create or replace function public.erp_cold(keys jsonb)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('tbl', r.tbl, 'id', r.id, 'ver', r.ver, 'seq', r.seq, 'month', r.month, 'owners', r.owners, 'data', public.erp_redact(me, r.tbl, r.id, r.data)))
    from jsonb_array_elements(coalesce(keys, '[]')) k
    join public.erp_record r on r.tbl = k->>'tbl' and r.id = k->>'id' and r.cold and not r.deleted
    where public.erp_can_read_row(me, r.tbl, r.id)), '[]'::jsonb);
end $$;

-- Архив заказов owners: все их записи. Браузер спрашивает при открытии заказа.
create index if not exists erp_record_owners on public.erp_record using gin (owners) where cold;
create or replace function public.erp_cold_of(owners jsonb)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('tbl', r.tbl, 'id', r.id, 'ver', r.ver, 'seq', r.seq, 'month', r.month, 'owners', r.owners, 'data', public.erp_redact(me, r.tbl, r.id, r.data)))
    from public.erp_record r
    where r.cold and not r.deleted
      and r.owners ?| array(select jsonb_array_elements_text(coalesce(erp_cold_of.owners, '[]')))
      and public.erp_can_read_row(me, r.tbl, r.id)), '[]'::jsonb);
end $$;

-- Строки, как они на сервере сейчас: после отказа (конфликт, нет раздела)
-- устройство возвращает свои строки к серверным. Нет строки — пустой ответ.
create or replace function public.erp_get(keys jsonb)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('tbl', r.tbl, 'id', r.id, 'ver', r.ver, 'seq', r.seq, 'deleted', r.deleted,
      'cold', r.cold, 'data', case when r.cold then null else public.erp_redact(me, r.tbl, r.id, r.data) end))
    from jsonb_array_elements(coalesce(keys, '[]')) k
    join public.erp_record r on r.tbl = k->>'tbl' and r.id = k->>'id'
    where public.erp_can_read_row(me, r.tbl, r.id)), '[]'::jsonb);
end $$;

-- Размер базы — в индикатор места (Free: 500 МБ).
create or replace function public.erp_size()
returns bigint language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.erp_me();
  return pg_database_size(current_database());
end $$;

-- Кто я: имя и права для экрана. schema — версия этого файла (CLOUD_SCHEMA в erp/cloud-sync.js): меняешь файл — поменяй обе, и ERP
-- скажет администратору, что его надо запустить на сервере.
create or replace function public.erp_whoami()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me();
begin
  return jsonb_build_object('user_id', me.user_id, 'name', me.name, 'admin', me.admin, 'sections', to_jsonb(me.sections), 'schema', '5.447');
end $$;

-- Администратор заводит, переименовывает и отключает людей. Сам вход
-- (почта и пароль) создаётся в Supabase → Authentication → Users.
drop function if exists public.erp_member_set(text, text, boolean, boolean);
create or replace function public.erp_member_set(email text, name text, admin boolean, active boolean, sections text[] default '{}')
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); uid uuid;
begin
  if not me.admin then raise exception 'Only an administrator can change people.' using errcode = '42501'; end if;
  select id into uid from auth.users u where lower(u.email) = lower(erp_member_set.email);
  if uid is null then raise exception 'No login with this email. Create it in Authentication first.'; end if;
  if uid = me.user_id and (not admin or not active) then raise exception 'You cannot remove your own administrator access.'; end if;
  insert into public.erp_member as m (user_id, name, admin, active, sections, updated_at)
    values (uid, coalesce(name, ''), admin, active, coalesce(sections, '{}'), now())
    on conflict (user_id) do update set name = excluded.name, admin = excluded.admin, active = excluded.active,
      sections = excluded.sections, updated_at = now();
  return jsonb_build_object('user_id', uid);
end $$;

-- Экран Users: люди сервера (только администратор) и правила таблиц.
create or replace function public.erp_members()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me();
begin
  if not me.admin then raise exception 'Only an administrator can see people.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email', lower(u.email), 'name', m.name, 'admin', m.admin,
      'active', m.active, 'sections', to_jsonb(m.sections)) order by lower(u.email))
    from public.erp_member m join auth.users u on u.id = m.user_id), '[]');
end $$;
create or replace function public.erp_rules()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.erp_me();
  return coalesce((select jsonb_agg(jsonb_build_object('tbl', tbl, 'read', read_section, 'write', write_section) order by tbl)
    from public.erp_table_rule), '[]');
end $$;
-- Все правила разом (Users → Cloud → Access → Save): чего нет в списке —
-- открыто всем. Раздел — ключи через запятую, пусто — все.
create or replace function public.erp_rules_set(rules jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); r jsonb; t text; rd text; wr text;
begin
  if not me.admin then raise exception 'Only an administrator can change access.' using errcode = '42501'; end if;
  if jsonb_typeof(rules) <> 'array' then raise exception 'Rules must be a list.'; end if;
  delete from public.erp_table_rule where true;
  for r in select * from jsonb_array_elements(rules) loop
    t := r->>'tbl'; rd := nullif(r->>'read', ''); wr := nullif(r->>'write', '');
    if coalesce(t, '') !~ '^[A-Za-z_][A-Za-z0-9_]*$' then raise exception 'Bad table name: %', t; end if;
    if rd !~ '^[a-z]+(,[a-z]+)*$' or wr !~ '^[a-z]+(,[a-z]+)*$' then raise exception 'Bad sections for %', t; end if;
    insert into public.erp_table_rule (tbl, read_section, write_section) values (t, rd, wr)
      on conflict (tbl) do update set read_section = excluded.read_section, write_section = excluded.write_section;
  end loop;
  return public.erp_rules();
end $$;

-- Журнал «кто что записал» (Users → Cloud → Journal, план «до 10», этап 3,
-- 12.11.2026): каждая команда сервера — когда, кто, с какого ПК, сколько строк
-- каких таблиц записала, или отказ (чужой раздел, конфликт). Берётся из
-- erp_command — новых таблиц нет. Видит только администратор: в журнале
-- почты людей и названия таблиц денег. before_at — для «Older».
create index if not exists erp_command_at on public.erp_command (at desc);
create or replace function public.erp_journal(before_at timestamptz default null, n int default 200)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me();
begin
  if not me.admin then raise exception 'Only an administrator can read the journal.' using errcode = '42501'; end if;
  if n is null or n < 1 or n > 1000 then raise exception 'Rows must be 1–1000.'; end if;
  return coalesce((select jsonb_agg(q.j order by q.at desc, q.id desc) from (
    select c.at, c.id, jsonb_build_object('at', c.at, 'email', coalesce(lower(u.email), ''), 'name', coalesce(m.name, ''),
      'device', c.device, 'build', c.build,
      'result', case when c.result ? 'denied' then 'denied' when c.result ? 'conflict' then 'conflict'
                     when c.result ? 'staged' then 'part' else 'ok' end,
      'denied', coalesce(c.result->'denied', '[]'::jsonb),
      'tables', coalesce((select jsonb_object_agg(k.t, k.n) from (
          select split_part(key, '|', 1) t, count(*) n from jsonb_object_keys(
            case when jsonb_typeof(c.result->'vers') = 'object' then c.result->'vers' else '{}'::jsonb end) key group by 1) k), '{}'::jsonb)) j
    from public.erp_command c
      left join public.erp_member m on m.user_id = c.user_id
      left join auth.users u on u.id = c.user_id
    where before_at is null or c.at < before_at
    order by c.at desc, c.id desc limit n) q), '[]'::jsonb);
end $$;

revoke all on function public.erp_me(), public.erp_apply(text, text, text, jsonb, jsonb, jsonb), public.erp_take(text, int, bigint), public.erp_version(int),
  public.erp_changes(bigint, int), public.erp_cold(jsonb), public.erp_cold_of(jsonb), public.erp_get(jsonb), public.erp_size(), public.erp_whoami(),
  public.erp_member_set(text, text, boolean, boolean, text[]), public.erp_members(), public.erp_rules(), public.erp_rules_set(jsonb), public.erp_journal(timestamptz, int)
  from public, anon;
revoke all on function public.erp_me() from authenticated;
revoke all on function public.erp_can(public.erp_member, text), public.erp_can_read(public.erp_member, text),
  public.erp_can_write(public.erp_member, text), public.erp_can_read_row(public.erp_member, text, text),
  public.erp_can_write_row(public.erp_member, text, text), public.erp_secret_keys(public.erp_member, text, text, jsonb),
  public.erp_sees_price(public.erp_member), public.erp_sees_list(public.erp_member), public.erp_money_keys(public.erp_member, text), public.erp_money_text(text, text[]), public.erp_money_mark(text),
  public.erp_secret_text(text, text[]), public.erp_secret_paths(jsonb, text), public.erp_secret_keep(text, text[], jsonb),
  public.erp_user_lock(public.erp_member, text), public.erp_user_keep(text, jsonb), public.erp_redact(public.erp_member, text, text, jsonb)
  from public, anon, authenticated;
-- Один раз: строки людей приходят на все компьютеры заново — отпечатки, которые они уже получили, сменяются нулями (№20).
do $$ declare u record; n bigint; begin
  if not exists (select 1 from public.erp_counter where name = 'user-lock-v5417') then
    for u in select id from public.erp_record where tbl = 'user' and not deleted loop
      insert into public.erp_log (tbl, id) values ('user', u.id) returning rev into n;
      update public.erp_record set ver = n where tbl = 'user' and id = u.id;
    end loop;
    insert into public.erp_counter (name, next) values ('user-lock-v5417', 1);
  end if;
end $$;
grant execute on function public.erp_apply(text, text, text, jsonb, jsonb, jsonb), public.erp_take(text, int, bigint), public.erp_version(int),
  public.erp_changes(bigint, int), public.erp_cold(jsonb), public.erp_cold_of(jsonb), public.erp_get(jsonb), public.erp_size(), public.erp_whoami(),
  public.erp_member_set(text, text, boolean, boolean, text[]), public.erp_members(), public.erp_rules(), public.erp_rules_set(jsonb), public.erp_journal(timestamptz, int)
  to authenticated;

-- Отчёты: закрытые месяцы архива (владелец, 04.11.2026). Строки отчёта за
-- месяц ушедших заказов считает один компьютер, остальные берут готовое.
-- Ключ 'g|<источник>|<месяц>' — как склад facts в браузере; stamp — версия
-- правил подсчёта и отпечаток заказов месяца; data — столбцы (gzip, base64),
-- их собирает и читает ERP (reports/archive-facts.js). Читает и пишет тот,
-- у кого Reports и кто видит все таблицы: иначе строки месяца были бы без
-- оплат или показали бы оплаты тому, кому их видеть нельзя.
create table if not exists public.erp_report_month (
  key text primary key,
  stamp text not null,
  data text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.erp_report_month enable row level security;
revoke all on public.erp_report_month from public, anon, authenticated;

create or replace function public.erp_facts_full(m public.erp_member) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select public.erp_can(m, 'reports') and public.erp_sees_price(m) and not exists (select 1 from public.erp_table_rule r where not public.erp_can(m, r.read_section))
$$;
-- Месяцы по ключам: {full, rows:[{key, stamp, data}]}; with_data false —
-- только метки (что уже лежит на сервере).
create or replace function public.erp_facts_get(keys jsonb, with_data boolean default true)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); is_full boolean := public.erp_facts_full(me);
begin
  if not is_full then return jsonb_build_object('full', false, 'rows', '[]'::jsonb); end if;
  return jsonb_build_object('full', true, 'rows', coalesce((select jsonb_agg(jsonb_build_object('key', f.key, 'stamp', f.stamp,
      'data', case when with_data then f.data end))
    from public.erp_report_month f where f.key in (select jsonb_array_elements_text(coalesce(keys, '[]')))), '[]'::jsonb));
end $$;
-- Записать месяцы: [{key, stamp, data}], тот же ключ — заменить.
create or replace function public.erp_facts_put(items jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); n int;
begin
  if not public.erp_facts_full(me) then raise exception 'Report months need Reports and access to all tables.' using errcode = '42501'; end if;
  insert into public.erp_report_month as f (key, stamp, data, updated_at, updated_by)
    select r->>'key', r->>'stamp', r->>'data', now(), me.user_id from jsonb_array_elements(coalesce(items, '[]')) r
    where coalesce(r->>'key', '') ~ '^g\|[a-z]+\|[0-9a-z-]+$' and r->>'stamp' is not null and r->>'data' is not null
  on conflict (key) do update set stamp = excluded.stamp, data = excluded.data, updated_at = now(), updated_by = excluded.updated_by;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;
revoke all on function public.erp_facts_full(public.erp_member) from public, anon, authenticated;
revoke all on function public.erp_facts_get(jsonb, boolean), public.erp_facts_put(jsonb) from public, anon;
grant execute on function public.erp_facts_get(jsonb, boolean), public.erp_facts_put(jsonb) to authenticated;

-- День архива (аудит 24.11.2026, Н5): уход в архив делает один ПК. Его
-- занимает тот, кто может писать все таблицы (архив переносит строки всех
-- разделов); пачки он продлевает тем же вызовом. Другой ПК получает false и
-- ждёт; ПК пропал на 30 минут — день берёт следующий.
create table if not exists public.erp_archive_lock (
  day text primary key,
  device text not null,
  at timestamptz not null default now()
);
alter table public.erp_archive_lock enable row level security;
revoke all on public.erp_archive_lock from public, anon, authenticated;
create or replace function public.erp_archive_take(day text, device text)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me public.erp_member := public.erp_me(); got text;
begin
  if coalesce(day, '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(device, '') = '' then raise exception 'Bad archive day.'; end if;
  -- Без цен заказа долг не виден: такой компьютер в архив ничего не уносит.
  if not public.erp_sees_price(me) or exists (select 1 from public.erp_table_rule r where not public.erp_can(me, r.write_section)) then return false; end if;
  delete from public.erp_archive_lock l where l.day < to_char(now() - interval '7 days', 'YYYY-MM-DD');
  insert into public.erp_archive_lock as l (day, device, at) values (erp_archive_take.day, erp_archive_take.device, now())
    on conflict on constraint erp_archive_lock_pkey do update set device = excluded.device, at = now()
    where l.device = excluded.device or l.at < now() - interval '30 minutes'
    returning l.device into got;
  return got is not null;
end $$;
revoke all on function public.erp_archive_take(text, text) from public, anon;
grant execute on function public.erp_archive_take(text, text) to authenticated;

-- Первый администратор: на пустом сервере — вход владельца, если он один. Сначала создайте его в Authentication → Add user, потом запускайте файл.
-- Почта в файле не стоит: он лежит в открытом репозитории, и вписанный сюда адрес на новом сервере мог занять кто угодно (аудит 28.12.2026).
-- Входов уже несколько — назначьте администратора сами, со своей почтой:
--   insert into public.erp_member (user_id, name, admin) select id, 'Admin', true from auth.users where lower(email) = 'you@example.com';
insert into public.erp_member (user_id, name, admin)
  select id, 'Admin', true from auth.users
  where not exists (select 1 from public.erp_member) and (select count(*) from auth.users) = 1
  on conflict (user_id) do nothing;

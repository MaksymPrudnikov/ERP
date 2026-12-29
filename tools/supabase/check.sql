-- Проверка schema.sql на своём Postgres (после local-stub.sql и schema.sql).
-- Каждая проверка — assert; первая же неудача останавливает прогон.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@glass-erp.test'),
  ('00000000-0000-0000-0000-00000000000b', 'office@glass-erp.test'),
  ('00000000-0000-0000-0000-00000000000c', 'stranger@glass-erp.test');
-- schema.sql назначает администратором единственный вход пустого сервера (test/first-login.js); здесь входов три — назначаем сами.
insert into public.erp_member (user_id, name, admin)
  select id, 'Admin', true from auth.users where lower(email) = 'admin@glass-erp.test'
  on conflict (user_id) do nothing;

create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false)
$$;
create or replace function pg_temp.fails(sql text, pattern text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return sqlerrm like pattern; end $$;
grant execute on function pg_temp.fails(text, text) to authenticated;

-- Нет входа и чужой вход: ничего.
reset role;
select pg_temp.as_user('');
do $$ begin assert pg_temp.fails('select public.erp_changes(0)', 'Not a member%'), 'без входа читает'; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert pg_temp.fails('select public.erp_apply(''c0'',''b'',''d'',''[]'',''[{"tbl":"x","id":"1","data":{}}]'')', 'Not a member%'), 'чужой пишет'; end $$;
do $$ begin assert pg_temp.fails('select * from public.erp_record', 'permission denied%'), 'таблица открыта напрямую'; end $$;

-- Администратор заводит офис.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true);
do $$ begin assert pg_temp.fails('select public.erp_member_set(''admin@glass-erp.test'', ''A'', false, true)', 'You cannot remove%'), 'админ снял себя'; end $$;

-- Офис: запись, номер заказа подряд, повтор команды, конфликт.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert pg_temp.fails('select public.erp_member_set(''office@glass-erp.test'', ''O'', true, true)', 'Only an administrator%'), 'офис сделал себя админом'; end $$;
do $$
declare a jsonb; b jsonb; c jsonb; d jsonb; ch jsonb;
begin
  a := public.erp_apply('cmd-1', 'b1', 'pc1', '[{"tbl":"salesOrder","id":"SO-1","ver":0}]',
        '[{"tbl":"salesOrder","id":"SO-1","data":{"id":"SO-1","no":"76002"},"number":{"name":"order","value":"76002"}}]');
  assert (a->>'ok')::boolean, 'запись не прошла: ' || a;
  assert a->'numbers'->>'salesOrder|SO-1' = '76002', 'первый номер — с компьютера: ' || a;
  b := public.erp_apply('cmd-1', 'b1', 'pc1', '[]', '[{"tbl":"salesOrder","id":"SO-1","data":{"id":"SO-1","x":1}}]');
  assert b = a, 'повтор команды записал снова';
  c := public.erp_apply('cmd-2', 'b1', 'pc2', '[{"tbl":"salesOrder","id":"SO-1","ver":0}]', '[{"tbl":"salesOrder","id":"SO-1","data":{"id":"SO-1"}}]');
  assert not (c->>'ok')::boolean and c->'conflict'->0->>'id' = 'SO-1', 'конфликт не пойман: ' || c;
  d := public.erp_apply('cmd-3', 'b1', 'pc1', '[]',
        '[{"tbl":"salesOrder","id":"SO-2","data":{"id":"SO-2","no":"76002","customerPo":"76002","notes":"76002","lines":[{"mark":"76002"}]},"number":{"name":"order","value":"76002"}},{"tbl":"orderEvent","id":"E-1","data":{"id":"E-1","no":"76002","detail":"76002","note":"x76002"}}]');
  assert d->'numbers'->>'salesOrder|SO-2' = '76003', 'занятый номер не сдвинут: ' || d;
  ch := public.erp_changes(0);
  assert jsonb_array_length(ch->'rows') = 3, 'изменений не 3: ' || ch;
  assert ch->'rows'->0->'data'->>'no' = '76002' and ch->'rows'->1->'data'->>'no' = '76003', 'номер не в данных: ' || ch;
  -- Номер меняется в полях номера и ссылок; PO клиента, Notes, Mark и прочий текст — нет (A-4).
  assert ch->'rows'->1->'data' = '{"id":"SO-2","no":"76003","customerPo":"76002","notes":"76002","lines":[{"mark":"76002"}]}', 'текст заказа с номером: ' || ch::text;
  assert ch->'rows'->2->'data' = '{"id":"E-1","no":"76003","detail":"76002","note":"x76002"}', 'ссылка на номер в команде: ' || ch;
  assert pg_temp.fails($q$select public.erp_apply('cmd-bad', 'b1', 'pc1', '[]', '[{"tbl":"salesOrder","id":"R-9","data":{},"number":{"name":"receipt","value":"X-1","prefix":"R-"}}]')$q$, 'Bad document number%'), 'чужой номер';
  -- Удаление приходит пометкой; повтор чтения с last — пусто.
  d := public.erp_apply('cmd-4', 'b1', 'pc1', format('[{"tbl":"salesOrder","id":"SO-2","ver":%s},{"tbl":"orderEvent","id":"E-1","ver":%s}]', d->'vers'->>'salesOrder|SO-2', d->'vers'->>'orderEvent|E-1')::jsonb,
        '[{"tbl":"salesOrder","id":"SO-2","data":null},{"tbl":"orderEvent","id":"E-1","data":null}]');
  assert (d->>'ok')::boolean, 'удаление не прошло: ' || d;
  ch := public.erp_changes((ch->>'last')::bigint);
  assert jsonb_array_length(ch->'rows') = 2 and (ch->'rows'->0->>'deleted')::boolean, 'удаление не пришло: ' || ch;
  assert jsonb_array_length(public.erp_changes((ch->>'last')::bigint)->'rows') = 0, 'после last не пусто';
  -- Блоки номеров не пересекаются.
  assert public.erp_take('glass', 100) = 1 and public.erp_take('glass', 100) = 101, 'блоки номеров';
  assert public.erp_take('scan', 10, 500) = 500 and public.erp_take('scan', 10, 3) = 510, 'блок — после уже выданных';
  -- Архив по запросу.
  perform public.erp_apply('cmd-5', 'b1', 'pc1', '[]', '[{"tbl":"stationScan","id":"S-1","seq":4,"data":{"id":"S-1"},"cold":true,"month":"2025-01","owners":["SO-9"]}]');
  assert (public.erp_changes(0)->'rows'->-1->'data') = 'null', 'архив пришёл с данными в горячем';
  assert public.erp_cold('[{"tbl":"stationScan","id":"S-1"}]')->0->'data'->>'id' = 'S-1', 'архив по ключу';
  assert public.erp_cold('[{"tbl":"stationScan","id":"S-1"}]')->0 @> '{"seq":4,"month":"2025-01","owners":["SO-9"]}', 'архив: seq, месяц, заказы';
  assert public.erp_cold_of('["SO-9"]')->0->'data'->>'id' = 'S-1', 'архив по заказу';
  assert public.erp_cold_of('["SO-0"]') = '[]', 'архив чужого заказа пуст';
  assert pg_temp.fails('select public.erp_take(''glass'', 0)', 'Block size%'), 'пустой блок';
  -- Save частями (C3): первая часть ждёт и ничего не пишет; конфликт в
  -- последней — не записано ничего, и первой части тоже.
  a := public.erp_apply('g-1', 'b1', 'pc1', '[{"tbl":"salesOrder","id":"SO-G","ver":0}]', '[{"tbl":"salesOrder","id":"SO-G","data":{"id":"SO-G"}}]', '{"id":"G1","part":0,"total":2}');
  assert (a->>'ok')::boolean and (a->>'staged')::boolean, 'часть не ждёт: ' || a;
  assert public.erp_get('[{"tbl":"salesOrder","id":"SO-G"}]') = '[]', 'часть записалась до последней';
  b := public.erp_apply('g-2', 'b1', 'pc1', '[{"tbl":"salesOrder","id":"SO-1","ver":999}]', '[{"tbl":"glassPiece","id":"SO-G|L1","data":{"key":"SO-G|L1"}}]', '{"id":"G1","part":1,"total":2}');
  assert not (b->>'ok')::boolean and jsonb_array_length(b->'conflict') = 1, 'конфликт последней части: ' || b;
  assert public.erp_get('[{"tbl":"salesOrder","id":"SO-G"},{"tbl":"glassPiece","id":"SO-G|L1"}]') = '[]', 'после конфликта что-то записано';
  -- Без конфликта — обе части одной записью, версии всех строк в ответе.
  perform public.erp_apply('g-3', 'b1', 'pc1', '[{"tbl":"salesOrder","id":"SO-G","ver":0}]', '[{"tbl":"salesOrder","id":"SO-G","data":{"id":"SO-G"}}]', '{"id":"G2","part":0,"total":2}');
  c := public.erp_apply('g-4', 'b1', 'pc1', '[]', '[{"tbl":"glassPiece","id":"SO-G|L1","data":{"key":"SO-G|L1"}}]', '{"id":"G2","part":1,"total":2}');
  assert (c->>'ok')::boolean and c->'vers' ? 'salesOrder|SO-G' and c->'vers' ? 'glassPiece|SO-G|L1', 'Save частями не записан: ' || c;
  -- Последняя часть без первой — отказ.
  d := public.erp_apply('g-5', 'b1', 'pc1', '[]', '[{"tbl":"glassPiece","id":"SO-G|L2","data":{}}]', '{"id":"G3","part":1,"total":2}');
  assert not (d->>'ok')::boolean and (d->>'lost')::boolean, 'часть пропала, а Save прошёл: ' || d;
end $$;

-- Права по разделам: офис с Sales не пишет и не читает оплаты, пишет журнал
-- входов, но не читает его, людей не меняет; с Finance — читает оплаты.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{sales}');
do $$
declare r jsonb;
begin
  r := public.erp_apply('adm-1', 'b1', 'pc1', '[]', '[{"tbl":"receipt","id":"R-1","data":{"id":"R-1","amount":100}}]');
  assert (r->>'ok')::boolean, 'админ не записал оплату: ' || r;
  r := public.erp_apply('adm-up', 'b1', 'pc1', '[]', '[{"tbl":"_upload","id":"state","data":"{\"done\":true}"}]');
  assert (r->>'ok')::boolean, 'админ не записал отметку Upload: ' || r;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare r jsonb; ch jsonb;
begin
  assert public.erp_whoami()->'sections' = '["sales"]', 'whoami без разделов';
  r := public.erp_apply('off-1', 'b1', 'pc2', '[]', '[{"tbl":"salesOrder","id":"SO-9","data":{"id":"SO-9"}},{"tbl":"receipt","id":"R-2","data":{"id":"R-2"}}]');
  assert not (r->>'ok')::boolean and r->'denied' = '["receipt"]', 'оплата без Finance: ' || r;
  assert public.erp_apply('off-1', 'b1', 'pc2', '[]', '[]') = r, 'повтор отказа — другой ответ';
  assert not exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'id' = 'SO-9'), 'отказ записал заказ';
  assert exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'id' = 'R-1'), 'Sales не видит оплату';
  -- Save заказа пишет условия оплаты и журнал денег — офис без Finance тоже.
  r := public.erp_apply('off-1b', 'b1', 'pc2', '[]', '[{"tbl":"salesOrder","id":"SO-8","data":{"id":"SO-8"}},{"tbl":"financeTerms","id":"SO-8","data":{"orderId":"SO-8"}},{"tbl":"financeEvent","id":"FE-1","data":{"id":"FE-1"}}]');
  assert (r->>'ok')::boolean, 'Save заказа офисом без Finance: ' || r;
  assert exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'tbl' = 'financeTerms')
     and not exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'tbl' = 'financeEvent'), 'условия видны, журнал денег — нет';
  r := public.erp_apply('off-2', 'b1', 'pc2', '[]', '[{"tbl":"authEvent","id":"A-1","data":{"id":"A-1"}}]');
  assert (r->>'ok')::boolean, 'журнал входов не пишется: ' || r;
  assert not exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'tbl' = 'authEvent'), 'журнал входов виден без Users';
  r := public.erp_apply('off-3', 'b1', 'pc2', '[]', '[{"tbl":"user","id":"U-1","data":{"id":"U-1"}}]');
  assert r->'denied' = '["user"]', 'люди без Users: ' || r;
  -- Отметку Upload — только админ (F07): Download ей верит.
  r := public.erp_apply('off-up', 'b1', 'pc2', '[]', '[{"tbl":"_upload","id":"state","data":"{\"done\":false}"}]');
  assert r->'denied' = '["_upload"]', 'отметка Upload без админа: ' || r;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{sales,finance}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'tbl' = 'receipt'), 'с Finance оплата не видна';
end $$;

-- Порядок строки (seq) хранится и приходит; erp_get — строки как сейчас.
do $$
declare r jsonb; g jsonb;
begin
  r := public.erp_apply('off-4', 'b1', 'pc2', '[]', '[{"tbl":"customer","id":"C-1","seq":7,"data":{"id":"C-1"}}]');
  r := public.erp_apply('off-4b', 'b1', 'pc2', '[]', '[{"tbl":"customer","id":"C-2","seq":7.5,"data":{"id":"C-2"}}]');
  assert (r->>'ok')::boolean and exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'id' = 'C-2' and (x->>'seq')::float8 = 7.5), 'дробный seq: ' || r;
  assert (r->>'ok')::boolean, 'клиент не записан: ' || r;
  assert exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'id' = 'C-1' and (x->>'seq')::int = 7), 'seq не пришёл';
  g := public.erp_get('[{"tbl":"customer","id":"C-1"},{"tbl":"customer","id":"C-404"},{"tbl":"salesOrder","id":"SO-2"}]');
  assert jsonb_array_length(g) = 2, 'erp_get: ' || g;
  assert g @> '[{"id":"C-1","seq":7,"deleted":false,"data":{"id":"C-1"}}]' and g @> '[{"id":"SO-2","deleted":true}]', 'erp_get: ' || g;
  -- Строка текстом JSON (так шлёт ERP): номер встаёт в текст, текст остаётся текстом.
  r := public.erp_apply('off-5', 'b1', 'pc2', '[]', '[{"tbl":"salesOrder","id":"SO-3","data":"{\"id\":\"SO-3\",\"no\":\"R-0001\",\"ref\":\"R-0001\"}","number":{"name":"receipt","value":"R-0001","prefix":"R-","pad":4}}]');
  r := public.erp_apply('off-6', 'b1', 'pc2', '[]', '[{"tbl":"salesOrder","id":"SO-4","data":"{\"id\":\"SO-4\",\"no\":\"R-0001\",\"po\":\"R-0001\",\"stops\":[\"R-0001\",\"PS-1\"]}","number":{"name":"receipt","value":"R-0001","prefix":"R-","pad":4}}]');
  g := public.erp_get('[{"tbl":"salesOrder","id":"SO-3"},{"tbl":"salesOrder","id":"SO-4"}]');
  assert jsonb_typeof(g->0->'data') = 'string' and g->0->>'data' = '{"id":"SO-3","no":"R-0001","ref":"R-0001"}', 'номер в тексте: ' || g;
  -- Тот же номер с другого компьютера — следующий, с нулями.
  assert g->1->>'data' = '{"id":"SO-4","no":"R-0002","po":"R-0001","stops":["R-0002","PS-1"]}' and r->'numbers'->>'salesOrder|SO-4' = 'R-0002', 'второй в команде: ' || r::text || g::text;
end $$;
-- Аудит 24.11.2026: строка есть, а версии команда не знает — конфликт (С5);
-- pad номера — до 12 знаков (С4).
do $$ declare r jsonb; begin
  r := public.erp_apply('c5-1', 'b1', 'pc2', '[]', '[{"tbl":"salesOrder","id":"SO-1","data":{"id":"SO-1","blind":1}}]');
  assert not (r->>'ok')::boolean and r->'conflict'->0->>'id' = 'SO-1', 'запись без версии затёрла строку: ' || r::text;
  r := public.erp_apply('c4-1', 'b1', 'pc2', '[]', '[{"tbl":"salesOrder","id":"SO-PAD","data":{"id":"SO-PAD","no":"P-1"},"number":{"name":"dr","value":"P-1","prefix":"P-","pad":100000000}}]');
  assert r->'numbers'->>'salesOrder|SO-PAD' = 'P-000000000001', 'pad: ' || r::text;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{production}');
do $$ declare r jsonb; begin
  r := public.erp_apply('adm-arch', 'b1', 'pc1', '[]', '[{"tbl":"_archive","id":"SO-77","data":{"number":"76077"}},{"tbl":"_archive","id":"L:receipt:R-7","data":{"amount":5}},{"tbl":"purchaseReceipt","id":"GR-1","data":{"id":"GR-1"}}]');
  assert (r->>'ok')::boolean, 'админ не записал архив: ' || r::text;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert public.erp_get('[{"tbl":"receipt","id":"R-1"}]') = '[]', 'erp_get отдаёт оплату без Finance и Sales';
  -- Архив — по правилу своей таблицы: указатель заказа виден, выписка оплаты — нет (A-6).
  assert public.erp_get('[{"tbl":"_archive","id":"SO-77"},{"tbl":"_archive","id":"L:receipt:R-7"}]') @> '[{"id":"SO-77"}]'
     and jsonb_array_length(public.erp_get('[{"tbl":"_archive","id":"SO-77"},{"tbl":"_archive","id":"L:receipt:R-7"}]')) = 1, 'архив оплаты без Finance';
  assert not exists (select 1 from jsonb_array_elements(public.erp_changes(0)->'rows') x where x->>'id' = 'L:receipt:R-7'), 'опрос отдаёт архив оплаты';
  assert public.erp_get('[{"tbl":"purchaseReceipt","id":"GR-1"}]') = '[]', 'приёмка без Inventory и Purchasing';
end $$;
-- Архив пишется по правилу своей таблицы: Production не переписывает
-- архив оплаты (В4); чужой id команды не отдаёт чужой ответ (Н6).
do $$ declare r jsonb; begin
  r := public.erp_apply('b4-1', 'b1', 'pc2', '[]', '[{"tbl":"_archive","id":"L:receipt:R-7","data":{"amount":0}}]');
  assert r->'denied' = '["_archive"]', 'Production переписал архив оплаты: ' || r::text;
  r := public.erp_apply('b4-2', 'b1', 'pc2', '[]', '[{"tbl":"_archive","id":"L:receipt:R-8","data":{"amount":1}}]');
  assert r->'denied' = '["_archive"]', 'Production подделал архив оплаты: ' || r::text;
  assert pg_temp.fails($q$select public.erp_apply('adm-arch', 'b1', 'pc2', '[]', '[]')$q$, 'Command id is taken%'), 'чужой id команды отдал ответ';
end $$;
-- День архива (Н5): Production не занимает; администратор занял — другой ПК
-- ждёт, тот же ПК продлевает. День — сегодняшний, как у приложения: дни старше
-- недели сервер забывает, и вписанное число через неделю делало проверку красной.
do $$ begin assert not public.erp_archive_take(to_char(now(), 'YYYY-MM-DD'), 'pc2'), 'Production занял день архива'; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert public.erp_archive_take(to_char(now(), 'YYYY-MM-DD'), 'pc1'), 'день архива не занят';
  assert not public.erp_archive_take(to_char(now(), 'YYYY-MM-DD'), 'pc3'), 'второй ПК занял тот же день';
  assert public.erp_archive_take(to_char(now(), 'YYYY-MM-DD'), 'pc1'), 'свой ПК не продлил день';
  assert pg_temp.fails($q$select public.erp_archive_take('bad', 'pc1')$q$, 'Bad archive day%'), 'день без формата';
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
-- Склад читает приёмки (остаток листов и расходников), комиссии — оплаты (A-5).
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{inventory,commissions}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert public.erp_get('[{"tbl":"purchaseReceipt","id":"GR-1"}]') <> '[]', 'склад не видит приёмку';
  assert public.erp_get('[{"tbl":"receipt","id":"R-1"}]') <> '[]', 'комиссии не видят оплату';
  assert public.erp_get('[{"tbl":"_archive","id":"L:receipt:R-7"}]') <> '[]', 'комиссии не видят архив оплаты';
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{production}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');

-- Экран Users: люди сервера и правила — только администратор меняет.
do $$ begin
  assert pg_temp.fails('select public.erp_members()', 'Only an administrator%'), 'офис видит людей сервера';
  assert pg_temp.fails('select public.erp_rules_set(''[]'')', 'Only an administrator%'), 'офис меняет правила';
  assert exists (select 1 from jsonb_array_elements(public.erp_rules()) x where x->>'tbl' = 'receipt' and x->>'read' = 'finance,sales,commissions'), 'правила не видны';
  assert exists (select 1 from jsonb_array_elements(public.erp_rules()) x where x->>'tbl' = 'costSetup' and x->>'read' = 'cost' and x->>'write' = 'cost'), 'накладные не закрыты Cost & margin';
  assert pg_temp.fails('select public.erp_journal()', 'Only an administrator%'), 'офис читает журнал';
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$
declare m jsonb := public.erp_members(); r jsonb; j jsonb;
begin
  -- Журнал «кто что записал»: запись офиса — кто, таблицы и число строк;
  -- отказ по оплате — с таблицей; новые сверху; Older — до момента.
  j := public.erp_journal();
  assert exists (select 1 from jsonb_array_elements(j) x where x->>'email' = 'office@glass-erp.test' and x->>'result' = 'ok'
    and (x->'tables'->>'salesOrder')::int >= 1), 'журнал: запись офиса: ' || j;
  assert exists (select 1 from jsonb_array_elements(j) x where x->>'email' = 'office@glass-erp.test' and x->>'result' = 'denied'
    and x->'denied' = '["receipt"]' and x->'tables' = '{}'), 'журнал: отказ по оплате: ' || j;
  assert (j->0->>'at')::timestamptz >= (j->(jsonb_array_length(j) - 1)->>'at')::timestamptz, 'журнал: новые сверху';
  assert jsonb_array_length(public.erp_journal(null, 1)) = 1, 'журнал: n';
  assert jsonb_array_length(public.erp_journal((j->(jsonb_array_length(j) - 1)->>'at')::timestamptz)) = 0, 'журнал: Older';
  assert pg_temp.fails('select public.erp_journal(null, 0)', 'Rows must be%'), 'журнал: 0 строк';
  assert jsonb_array_length(m) = 2 and m->1->>'email' = 'office@glass-erp.test' and m->1->'sections' = '["production"]' and m->0->>'admin' = 'true', 'люди сервера: ' || m;
  assert pg_temp.fails($q$select public.erp_rules_set('[{"tbl":"receipt","read":"Finance!"}]')$q$, 'Bad sections%'), 'раздел с ошибкой';
  assert pg_temp.fails($q$select public.erp_rules_set('[{"tbl":"a b"}]')$q$, 'Bad table%'), 'таблица с ошибкой';
  assert jsonb_array_length(public.erp_rules()) > 10, 'отказ стёр правила';
  r := public.erp_rules_set('[{"tbl":"receipt","read":"finance,production","write":"finance"},{"tbl":"user","read":"","write":"users"}]');
  assert r = '[{"tbl": "receipt", "read": "finance,production", "write": "finance"}, {"tbl": "user", "read": null, "write": "users"}]', 'правила после Save: ' || r;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert public.erp_get('[{"tbl":"receipt","id":"R-1"}]') <> '[]', 'правило из ERP не действует';
  assert (public.erp_apply('off-9', 'b1', 'pc2', '[]', '[{"tbl":"supplier","id":"SUP-1","data":{"id":"SUP-1"}}]')->>'ok')::boolean, 'снятое правило всё ещё закрывает';
end $$;

-- Месяцы отчётов: пишет и читает администратор; офис без Reports — ничего.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$
declare r jsonb;
begin
  assert (public.erp_facts_put('[{"key":"g|work|2025-01","stamp":"v1|3|7","data":"z:AAA"},{"key":"bad key","stamp":"s","data":"d"}]')->>'n')::int = 1, 'месяц не записан или записан плохой ключ';
  perform public.erp_facts_put('[{"key":"g|work|2025-01","stamp":"v1|4|8","data":"z:BBB"}]');
  r := public.erp_facts_get('["g|work|2025-01","g|sold|2025-01"]');
  assert r = '{"full": true, "rows": [{"key": "g|work|2025-01", "data": "z:BBB", "stamp": "v1|4|8"}]}', 'месяц с сервера: ' || r::text;
  r := public.erp_facts_get('["g|work|2025-01"]', false);
  assert r->'rows'->0->'data' = 'null' and r->'rows'->0->>'stamp' = 'v1|4|8', 'метки без данных: ' || r::text;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert public.erp_facts_get('["g|work|2025-01"]') = '{"full": false, "rows": []}', 'офис без Reports читает месяцы';
  assert pg_temp.fails($q$select public.erp_facts_put('[{"key":"g|work|2025-02","stamp":"s","data":"d"}]')$q$, 'Report months need%'), 'офис без Reports пишет месяцы';
  assert pg_temp.fails('select * from public.erp_report_month', 'permission denied%'), 'месяцы открыты напрямую';
end $$;

-- Закупочные цены и себестоимость (8.12.2026): без Cost & margin и без
-- Purchasing — null при чтении, порядок ключей строки тот же; запись такого
-- человека цену не меняет и не стирает. Строка архива: Cost, Margin — только с
-- Cost & margin.
create or replace function pg_temp.row_of(g jsonb, id text) returns jsonb language sql as $$
  select x from jsonb_array_elements(g) x where x->>'id' = id limit 1
$$;
grant execute on function pg_temp.row_of(jsonb, text) to authenticated;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
-- Правила выше переписаны проверкой экрана Access; правило накладных — как в новой базе.
select public.erp_rules_set(public.erp_rules() || '[{"tbl":"costSetup","read":"cost","write":"cost"}]'::jsonb);
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{sales,inventory}');
do $$
declare a jsonb;
begin
  a := public.erp_apply('cost-1', 'b1', 'pc1', '[]', $j$[
    {"tbl":"glassSheet","id":"GS-1","data":"{\"id\":\"GS-1\",\"purchasePrice\":4.25,\"freightPct\":3,\"name\":\"6CLEAR\"}"},
    {"tbl":"masterDataEvent","id":"ME-1","data":{"id":"ME-1","field":"purchasePrice","was":4,"now":4.25}},
    {"tbl":"masterDataEvent","id":"ME-2","data":{"id":"ME-2","field":"salePrice","was":7,"now":8}},
    {"tbl":"masterDataEvent","id":"ME-3","data":{"id":"ME-3","what":"Deleted","field":"","data":{"supplier":"QA","purchasePrice":4.25,"freightPct":3}}},
    {"tbl":"purchaseOrder","id":"PO-1","data":{"id":"PO-1","lines":[{"qty":2,"price":120.5}]}},
    {"tbl":"_archive","id":"SO-9","data":{"row":{"total":100,"cost":60,"profit":40,"margin":40}}}]$j$);
  assert (a->>'ok')::boolean, 'цены не записаны: ' || a;
  assert pg_temp.row_of(public.erp_get('[{"tbl":"glassSheet","id":"GS-1"}]'), 'GS-1')->'data' #>> '{}' = '{"id":"GS-1","purchasePrice":4.25,"freightPct":3,"name":"6CLEAR"}', 'администратор не видит цену';
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare g jsonb; ch jsonb; w jsonb;
begin
  g := public.erp_get('[{"tbl":"glassSheet","id":"GS-1"},{"tbl":"masterDataEvent","id":"ME-1"},{"tbl":"masterDataEvent","id":"ME-2"},{"tbl":"masterDataEvent","id":"ME-3"},{"tbl":"purchaseOrder","id":"PO-1"},{"tbl":"_archive","id":"SO-9"}]');
  assert pg_temp.row_of(g, 'ME-3')->'data'->'data' = '{"supplier":"QA","purchasePrice":null,"freightPct":null}', 'цена удалённой точки без Cost: ' || g::text;
  assert pg_temp.row_of(g, 'GS-1')->'data' #>> '{}' = '{"id":"GS-1","purchasePrice":null,"freightPct":null,"name":"6CLEAR"}', 'цена листа без Cost: ' || g::text;
  assert pg_temp.row_of(g, 'ME-1')->'data' = '{"id":"ME-1","field":"purchasePrice","was":"","now":""}', 'журнал цены без Cost: ' || g::text;
  assert pg_temp.row_of(g, 'ME-2')->'data'->>'now' = '8', 'цена продажи в журнале спрятана: ' || g::text;
  assert pg_temp.row_of(g, 'PO-1')->'data' = '{"id":"PO-1","lines":[{"qty":2,"price":null}]}', 'цена заказа поставщику у склада: ' || g::text;
  assert pg_temp.row_of(g, 'SO-9')->'data' = '{"row":{"total":100,"cost":null,"profit":null,"margin":null}}', 'маржа архива без Cost: ' || g::text;
  ch := public.erp_changes(0);
  assert pg_temp.row_of(ch->'rows', 'GS-1')->'data' #>> '{}' like '%"purchasePrice":null%', 'опрос отдал цену: ' || ch::text;
  -- Правит карточку: имя меняется, цена — нет (ни стереть, ни вписать свою).
  w := public.erp_apply('cost-2', 'b1', 'pc2', jsonb_build_array(jsonb_build_object('tbl', 'glassSheet', 'id', 'GS-1', 'ver', (pg_temp.row_of(g, 'GS-1')->>'ver')::bigint)),
        $j$[{"tbl":"glassSheet","id":"GS-1","data":"{\"id\":\"GS-1\",\"purchasePrice\":1,\"freightPct\":null,\"name\":\"6CLEAR-B\"}"}]$j$);
  assert (w->>'ok')::boolean, 'правка карточки без Cost не прошла: ' || w;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert pg_temp.row_of(public.erp_get('[{"tbl":"glassSheet","id":"GS-1"}]'), 'GS-1')->'data' #>> '{}' = '{"id":"GS-1","purchasePrice":4.25,"freightPct":3,"name":"6CLEAR-B"}', 'правка без Cost стёрла или сменила цену';
end $$;
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{sales,cost}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare g jsonb := public.erp_get('[{"tbl":"glassSheet","id":"GS-1"},{"tbl":"_archive","id":"SO-9"}]');
begin
  assert pg_temp.row_of(g, 'GS-1')->'data' #>> '{}' like '%"purchasePrice":4.25,"freightPct":3%', 'с Cost & margin цены нет: ' || g::text;
  assert pg_temp.row_of(g, 'SO-9')->'data'->'row'->>'cost' = '60', 'с Cost & margin маржи архива нет: ' || g::text;
end $$;
-- Накладные и цель маржи (costSetup): с Cost & margin читает и пишет.
do $$
declare w jsonb := public.erp_apply('cost-3', 'b1', 'pc2', '[]', '[{"tbl":"costSetup","id":"main","data":{"id":"main","lines":[{"id":"oh-1","name":"Rent","amount":7800}],"targetPct":35}}]');
begin
  assert (w->>'ok')::boolean, 'с Cost & margin накладные не пишутся: ' || w;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{purchasing}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare g jsonb := public.erp_get('[{"tbl":"purchaseOrder","id":"PO-1"},{"tbl":"_archive","id":"SO-9"}]');
begin
  assert pg_temp.row_of(g, 'PO-1')->'data'->'lines'->0->>'price' = '120.5', 'закупщик не видит цену заказа поставщику: ' || g::text;
  assert pg_temp.row_of(g, 'SO-9')->'data'->'row'->'cost' = 'null', 'закупщик видит маржу архива: ' || g::text;
end $$;
do $$
declare w jsonb := public.erp_apply('cost-4', 'b1', 'pc2', '[]', '[{"tbl":"costSetup","id":"main","data":{"id":"main","lines":[]}}]');
begin
  assert public.erp_get('[{"tbl":"costSetup","id":"main"}]') = '[]', 'без Cost & margin видны накладные';
  assert not (w->>'ok')::boolean and w->'denied' = '["costSetup"]', 'без Cost & margin накладные пишутся: ' || w;
end $$;

-- Строка архива от человека без Cost & margin: Cost, Margin $ и Margin % лежат в row — запись их не стирает (аудит Qwen
-- 08.12.2026, К2).
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{sales,inventory}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare g jsonb := public.erp_get('[{"tbl":"_archive","id":"SO-9"}]'); w jsonb;
begin
  assert pg_temp.row_of(g, 'SO-9')->'data'->'row'->'cost' = 'null', 'Sales без Cost видит маржу архива: ' || g::text;
  w := public.erp_apply('cost-5', 'b1', 'pc2', jsonb_build_array(jsonb_build_object('tbl', '_archive', 'id', 'SO-9', 'ver', (pg_temp.row_of(g, 'SO-9')->>'ver')::bigint)),
        '[{"tbl":"_archive","id":"SO-9","data":{"row":{"total":120,"cost":null,"profit":null,"margin":null}}}]');
  assert (w->>'ok')::boolean, 'Sales без Cost не записал строку архива: ' || w;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert pg_temp.row_of(public.erp_get('[{"tbl":"_archive","id":"SO-9"}]'), 'SO-9')->'data' = '{"row":{"total":120,"cost":60,"profit":40,"margin":40}}',
    'запись без Cost стёрла маржу архива: ' || public.erp_get('[{"tbl":"_archive","id":"SO-9"}]')::text;
end $$;

-- Пароль и PIN (аудит 22.12.2026, №20): отпечаток пароля — только с Users, PIN — ещё станциям; остальным — нули.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$
declare a jsonb;
begin
  a := public.erp_apply('lock-1', 'b1', 'pc1', '[]', $j$[{"tbl":"user","id":"U-1","data":"{\"id\":\"U-1\",\"name\":\"Ann\",\"password\":{\"algo\":\"sha256-salt\",\"salt\":\"0123456789abcdef0123456789abcdef\",\"hash\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\"},\"pin\":{\"algo\":\"sha256-salt\",\"salt\":\"0123456789abcdef0123456789abcdef\",\"hash\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\"},\"access\":[\"sales\"]}"}]$j$);
  assert (a->>'ok')::boolean, 'строка человека не записана: ' || a;
end $$;
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{sales}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare u jsonb := pg_temp.row_of(public.erp_get('[{"tbl":"user","id":"U-1"}]'), 'U-1'); d jsonb; t text;
begin
  t := u->'data' #>> '{}'; d := t::jsonb;
  assert t !~ 'a{64}' and t !~ 'b{64}', 'Sales получил отпечаток: ' || t;
  assert d->'password'->>'hash' = repeat('0', 64) and d->'pin'->>'hash' = repeat('0', 64) and d->>'name' = 'Ann' and d->'access' = '["sales"]', 'строка человека без Users: ' || t;
  assert (public.erp_changes(0))::text !~ 'a{64}|b{64}', 'опрос отдал отпечаток';
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{production}');
-- Запись людей открыли и Production, запись приёмок — и складу (Users → Cloud → Access).
select public.erp_rules_set((select jsonb_agg(x) from jsonb_array_elements(public.erp_rules()) x where x->>'tbl' not in ('user','purchaseReceipt'))
  || '[{"tbl":"user","read":"","write":"users,production"},{"tbl":"purchaseReceipt","read":"purchasing,inventory","write":"purchasing,inventory"}]'::jsonb);
do $$ declare a jsonb; begin
  a := public.erp_apply('keep-1', 'b1', 'pc1', '[]', $j$[{"tbl":"purchaseReceipt","id":"GR-20","data":"{\"id\":\"GR-20\",\"note\":\"\",\"lines\":[{\"id\":\"L1\",\"qty\":2,\"price\":11.5},{\"id\":\"L2\",\"qty\":1,\"price\":40}],\"freightPct\":3}"}]$j$);
  assert (a->>'ok')::boolean, 'приёмка не записана: ' || a;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare u jsonb := pg_temp.row_of(public.erp_get('[{"tbl":"user","id":"U-1"}]'), 'U-1'); d jsonb; w jsonb;
begin
  d := (u->'data' #>> '{}')::jsonb;
  assert d->'pin'->>'hash' = repeat('b', 64) and d->'password'->>'hash' = repeat('0', 64), 'станция: PIN нужен, пароль — нет: ' || d;
  w := public.erp_apply('lock-2', 'b1', 'pc2', jsonb_build_array(jsonb_build_object('tbl', 'user', 'id', 'U-1', 'ver', (u->>'ver')::bigint)),
         jsonb_build_array(jsonb_build_object('tbl', 'user', 'id', 'U-1', 'data', replace(u->'data' #>> '{}', 'Ann', 'Anna'))));
  assert (w->>'ok')::boolean, 'строка человека не записана с Production: ' || w;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare d jsonb := (pg_temp.row_of(public.erp_get('[{"tbl":"user","id":"U-1"}]'), 'U-1')->'data' #>> '{}')::jsonb; begin
  assert d->>'name' = 'Anna' and d->'password'->>'hash' = repeat('a', 64) and d->'pin'->>'hash' = repeat('b', 64), 'замок стёр пароль: ' || d;
end $$;
-- Склад без цен дописал заметку, переставил строки и добавил свою: цены прихода на местах (№21).
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{inventory}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare g jsonb := pg_temp.row_of(public.erp_get('[{"tbl":"purchaseReceipt","id":"GR-20"}]'), 'GR-20'); w jsonb;
begin
  assert g->'data' #>> '{}' = '{"id":"GR-20","note":"","lines":[{"id":"L1","qty":2,"price":null},{"id":"L2","qty":1,"price":null}],"freightPct":null}', 'склад видит цены: ' || g::text;
  w := public.erp_apply('keep-2', 'b1', 'pc2', jsonb_build_array(jsonb_build_object('tbl', 'purchaseReceipt', 'id', 'GR-20', 'ver', (g->>'ver')::bigint)),
         $j$[{"tbl":"purchaseReceipt","id":"GR-20","data":"{\"id\":\"GR-20\",\"note\":\"the \\\"price\\\": 5 box\",\"lines\":[{\"id\":\"L2\",\"qty\":1,\"price\":null},{\"id\":\"L3\",\"qty\":9,\"price\":7},{\"id\":\"L1\",\"qty\":2,\"price\":1}],\"freightPct\":null}"}]$j$);
  assert (w->>'ok')::boolean, 'склад не записал заметку: ' || w;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare t text := pg_temp.row_of(public.erp_get('[{"tbl":"purchaseReceipt","id":"GR-20"}]'), 'GR-20')->'data' #>> '{}'; begin
  assert t = '{"id":"GR-20","note":"the \"price\": 5 box","lines":[{"id":"L2","qty":1,"price":40},{"id":"L3","qty":9,"price":null},{"id":"L1","qty":2,"price":11.5}],"freightPct":3}', 'цены прихода после заметки склада: ' || t;
end $$;
-- Цены заказа (владелец, 22.10.2026; 25.12.2026 — на сервере): без Sales, Finance и Commissions заказ приходит без цен и сумм с отметкой
-- snap:hidden; вес, размеры и минимумы площади — как есть. Запись такого человека цены не меняет. Правило прайсов — как в новой базе.
do $$
declare a jsonb; lists text := 'sales,finance,commissions,masterdata,customers';
begin
  perform public.erp_rules_set(public.erp_rules() || jsonb_build_array(jsonb_build_object('tbl', 'priceList', 'read', lists, 'write', lists)));
  a := public.erp_apply('money-1', 'b1', 'pc1', '[]', $j$[
    {"tbl":"salesOrder","id":"SO-50","data":"{\"id\":\"SO-50\",\"notes\":\"the \\\"rate\\\": 5\",\"priceBook\":{\"snap:surcharges\":\"[{\\\"id\\\":\\\"triple\\\",\\\"value\\\":50}]\",\"minArea:glassProduct:G6\":4,\"minCharge:glassProduct:G6\":25,\"glass:G6:salePriceAnnealed\":5.45,\"weight:glass\":2500},\"orderCharges\":{\"hst\":{\"enabled\":true,\"rate\":13},\"extra\":[{\"id\":\"x1\",\"value\":7}]},\"makeups\":[{\"id\":\"M1\",\"panes\":[{\"id\":\"P1\",\"priceOverride\":4.91,\"thicknessMm\":6},{\"id\":\"P2\",\"priceOverride\":null}]}],\"lines\":[{\"id\":\"L1\",\"qty\":2,\"chargePricing\":{\"HOLE:1\":{\"catalogRate\":15,\"orderRate\":null}},\"measure\":{\"sig\":\"ab\",\"rows\":[{\"key\":\"HOLE:1\",\"basis\":3,\"catalogRate\":15}]}},{\"id\":\"L2\",\"qty\":1,\"priceManual\":88.5}],\"adjustments\":[{\"id\":\"A1\",\"label\":\"Rush\",\"amount\":-20}]}"},
    {"tbl":"salesOrder","id":"SO-51","data":"{\"id\":\"SO-51\",\"orderCharges\":{\"hst\":{\"rate\":13}},\"lines\":[]}"},
    {"tbl":"orderEvent","id":"OE-50","data":"{\"id\":\"OE-50\",\"what\":\"Released with balance due\",\"note\":\"$120.00 · Pick up anyway\"}"},
    {"tbl":"orderEvent","id":"OE-49","data":"{\"id\":\"OE-49\",\"what\":\"Price by hand\",\"note\":\"line 1 · calculated → $88.50\"}"},
    {"tbl":"orderEvent","id":"OE-51","data":"{\"id\":\"OE-51\",\"what\":\"Batched\",\"note\":\"B-0007\"}"},
    {"tbl":"glassProduct","id":"G6","data":"{\"id\":\"G6\",\"salePriceAnnealed\":5.45,\"minCharge\":25,\"minAreaFt2\":4}"},
    {"tbl":"serviceRate","id":"hole","data":"{\"id\":\"hole\",\"tiers\":[{\"id\":\"t1\",\"price\":15}]}"},
    {"tbl":"priceList","id":"PL-1","data":"{\"id\":\"PL-1\",\"rows\":[{\"price\":3}]}"},
    {"tbl":"_archive","id":"SO-52","data":{"pay":{"status":"paid","balance":0},"row":{"number":"76052","total":100,"receipts":100,"balance":0}}},
    {"tbl":"_archive","id":"L:salesOrder:SO-52","data":{"com":{"t":{"grand":100}}}}]$j$);
  assert (a->>'ok')::boolean, 'заказ не записан: ' || a;
end $$;
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{production,shipping}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare g jsonb; t text; w jsonb;
begin
  g := public.erp_get('[{"tbl":"salesOrder","id":"SO-50"},{"tbl":"salesOrder","id":"SO-51"},{"tbl":"orderEvent","id":"OE-50"},{"tbl":"orderEvent","id":"OE-51"},{"tbl":"glassProduct","id":"G6"},{"tbl":"serviceRate","id":"hole"},{"tbl":"priceList","id":"PL-1"},{"tbl":"_archive","id":"SO-52"},{"tbl":"_archive","id":"L:salesOrder:SO-52"}]');
  t := pg_temp.row_of(g, 'SO-50')->'data' #>> '{}';
  assert t = '{"id":"SO-50","notes":"the \"rate\": 5","priceBook":{"snap:hidden":"1","snap:surcharges":"[]","minArea:glassProduct:G6":4,"minCharge:glassProduct:G6":0,"glass:G6:salePriceAnnealed":0,"weight:glass":2500},"orderCharges":{"hst":{"enabled":true,"rate":0},"extra":[{"id":"x1","value":0}]},"makeups":[{"id":"M1","panes":[{"id":"P1","priceOverride":0,"thicknessMm":6},{"id":"P2","priceOverride":null}]}],"lines":[{"id":"L1","qty":2,"chargePricing":{"HOLE:1":{"catalogRate":0,"orderRate":null}},"measure":{"sig":"ab","rows":[{"key":"HOLE:1","basis":3,"catalogRate":0}]}},{"id":"L2","qty":1,"priceManual":0}],"adjustments":[{"id":"A1","label":"Rush","amount":0}]}', 'заказ у станции: ' || t;
  assert pg_temp.row_of(g, 'SO-51')->'data' #>> '{}' = '{"id":"SO-51","priceBook":{"snap:hidden":"1"},"orderCharges":{"hst":{"rate":0}},"lines":[]}', 'заказ без снимка цен у станции: ' || g::text;
  assert pg_temp.row_of(g, 'OE-50')->'data' #>> '{}' = '{"id":"OE-50","what":"Released with balance due","note":""}', 'сумма в журнале у станции: ' || g::text;
  assert pg_temp.row_of(g, 'OE-51')->'data' #>> '{}' like '%B-0007%', 'журнал заказа спрятан целиком';
  assert pg_temp.row_of(g, 'G6')->'data' #>> '{}' = '{"id":"G6","salePriceAnnealed":0,"minCharge":0,"minAreaFt2":4}', 'цена продажи у станции: ' || g::text;
  assert pg_temp.row_of(g, 'hole')->'data' #>> '{}' = '{"id":"hole","tiers":[{"id":"t1","price":0}]}', 'цена работы у станции: ' || g::text;
  assert pg_temp.row_of(g, 'PL-1') is null and pg_temp.row_of(g, 'L:salesOrder:SO-52') is null, 'прайс или выписка архива у станции: ' || g::text;
  assert pg_temp.row_of(g, 'SO-52')->'data' = '{"pay":{"status":"paid","balance":null},"row":{"number":"76052","total":null,"receipts":null,"balance":null}}', 'строка архива у станции: ' || g::text;
  assert (public.erp_changes(0))::text !~ '88\.5|4\.91|5\.45|\$120', 'опрос отдал цену';
  assert not public.erp_archive_take('2026-12-25', 'pc2'), 'станция взяла уход в архив';
  -- Станция пишет заказ: переставила строки, добавила свою, прислала свои цены — цены остаются прежними, у новой строки их нет.
  t := replace(replace(t, '"qty":2', '"qty":2,"cutStartedAt":"x"'), '{"id":"L2","qty":1,"priceManual":0}', '{"id":"L3","qty":5,"priceManual":1},{"id":"L2","qty":1,"priceManual":2}');
  w := public.erp_apply('money-2', 'b1', 'pc2', jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-50', 'ver', (pg_temp.row_of(g, 'SO-50')->>'ver')::bigint)),
         jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-50', 'data', t)));
  assert (w->>'ok')::boolean, 'станция не записала заказ: ' || w;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$
declare g jsonb := pg_temp.row_of(public.erp_get('[{"tbl":"salesOrder","id":"SO-50"}]'), 'SO-50'); t text := g->'data' #>> '{}'; w jsonb;
  full_ text := '{"id":"SO-50","notes":"the \"rate\": 5","priceBook":{"snap:surcharges":"[{\"id\":\"triple\",\"value\":50}]","minArea:glassProduct:G6":4,"minCharge:glassProduct:G6":25,"glass:G6:salePriceAnnealed":5.45,"weight:glass":2500},"orderCharges":{"hst":{"enabled":true,"rate":13},"extra":[{"id":"x1","value":7}]},"makeups":[{"id":"M1","panes":[{"id":"P1","priceOverride":4.91,"thicknessMm":6},{"id":"P2","priceOverride":null}]}],"lines":[{"id":"L1","qty":2,"cutStartedAt":"x","chargePricing":{"HOLE:1":{"catalogRate":15,"orderRate":null}},"measure":{"sig":"ab","rows":[{"key":"HOLE:1","basis":3,"catalogRate":15}]}},{"id":"L3","qty":5,"priceManual":null},{"id":"L2","qty":1,"priceManual":88.5}],"adjustments":[{"id":"A1","label":"Rush","amount":-20}]}';
begin
  assert t = full_, 'цены заказа после записи станции: ' || t;
  -- Копия без цен (отметка в строке) цен не стирает, кто бы её ни прислал; обычную правку цены администратором сервер берёт.
  w := public.erp_apply('money-3', 'b1', 'pc1', jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-50', 'ver', (g->>'ver')::bigint)),
         jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-50', 'data', replace(replace(t, '88.5', '0'), '"priceBook":{', '"priceBook":{"snap:hidden":"1",'))));
  assert (w->>'ok')::boolean and pg_temp.row_of(public.erp_get('[{"tbl":"salesOrder","id":"SO-50"}]'), 'SO-50')->'data' #>> '{}' = full_, 'копия без цен стёрла цены';
  w := public.erp_apply('money-4', 'b1', 'pc1', jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-50', 'ver', (w->'vers'->>'salesOrder|SO-50')::bigint)),
         jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-50', 'data', replace(t, '88.5', '90'))));
  assert (w->>'ok')::boolean and pg_temp.row_of(public.erp_get('[{"tbl":"salesOrder","id":"SO-50"}]'), 'SO-50')->'data' #>> '{}' like '%"priceManual":90%', 'администратор не сменил цену';
  perform public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{sales}');
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert pg_temp.row_of(public.erp_get('[{"tbl":"salesOrder","id":"SO-50"}]'), 'SO-50')->'data' #>> '{}' like '%"priceManual":90%', 'Sales не видит цену заказа';
  assert public.erp_get('[{"tbl":"priceList","id":"PL-1"}]') <> '[]', 'Sales не видит прайс клиента';
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
-- Счётчики (№38): блоки — только внутренних номеров и не дальше разумного; служебные функции закрыты.
do $$ begin
  assert pg_temp.fails('select public.erp_take(''order'', 10, 5)', 'Unknown number block%'), 'номера заказов сдвинуты блоком';
  assert pg_temp.fails('select public.erp_take(''scan'', 10, 900000000000)', 'Number block starts too far%'), 'счётчик улетел';
  assert pg_temp.fails('select public.erp_secret_text(''{}'', ''{a}'')', 'permission denied%'), 'erp_secret_text открыта';
  assert pg_temp.fails('select public.erp_user_keep(''{}'', ''{}'')', 'permission denied%'), 'erp_user_keep открыта';
end $$;
reset role;
do $$ begin assert not has_function_privilege('anon', 'public.erp_redact(public.erp_member, text, text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.erp_can_write_row(public.erp_member, text, text)', 'execute'), 'служебная функция открыта без входа'; end $$;
reset role;
-- Аудит 28.12.2026. Компьютер без цен (blind) цен не меняет, кто бы ни вошёл; битый JSON, имя поля через \u, чужой счётчик и скачок номера —
-- отказ; отметка «скрыто» последней в снимке цен и повтор id в списке не портят строку; версию программы поднимает любой, только вверх.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$
declare w jsonb; v bigint; t text;
  now_ text := '{"id":"SO-60","priceBook":{"glass:G6:salePriceAnnealed":5.45,"weight:glass":2500},"lines":[{"id":"L1","priceManual":88.5},{"id":"L1","priceManual":88.5}]}';
begin
  w := public.erp_apply('blind-1', 'b1', 'pc1', '[]', jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-60', 'data', now_),
    jsonb_build_object('tbl', 'glassProduct', 'id', 'G60', 'data', '{"id":"G60","note":"","salePriceAnnealed":4.85}')));
  v := (w->'vers'->>'salesOrder|SO-60')::bigint;
  w := public.erp_apply('blind-2', 'b1', 'pc1', jsonb_build_array(jsonb_build_object('tbl', 'glassProduct', 'id', 'G60', 'ver', v + 1), jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-60', 'ver', v)),
    jsonb_build_array(jsonb_build_object('tbl', 'glassProduct', 'id', 'G60', 'blind', true, 'data', '{"id":"G60","note":"x","salePriceAnnealed":0}'),
      jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-60', 'blind', true, 'data', replace(replace(replace(now_, '88.5', '0'), '5.45', '0'), '2500}', '2500,"snap:hidden":"1"}'))));
  assert (w->>'ok')::boolean, 'запись без цен: ' || w;
  t := pg_temp.row_of(public.erp_get('[{"tbl":"glassProduct","id":"G60"}]'), 'G60')->'data' #>> '{}';
  assert t = '{"id":"G60","note":"x","salePriceAnnealed":4.85}', 'карточка с компьютера без цен: ' || t;
  t := pg_temp.row_of(public.erp_get('[{"tbl":"salesOrder","id":"SO-60"}]'), 'SO-60')->'data' #>> '{}';
  assert t = now_, 'заказ с компьютера без цен: ' || t;
  assert pg_temp.fails($q$select public.erp_apply('bad-json', 'b1', 'pc1', '[]', '[{"tbl":"salesOrder","id":"SO-61","data":"{\"id\":\"SO-61\",}"}]')$q$, 'invalid input syntax for type json%'), 'битый JSON записан';
  assert pg_temp.fails($q$select public.erp_apply('bad-cnt', 'b1', 'pc1', '[]', '[{"tbl":"salesOrder","id":"SO-61","data":{},"number":{"name":"rules-v9999","value":"1"}}]')$q$, 'Bad document number%'), 'чужой счётчик';
  assert pg_temp.fails($q$select public.erp_apply('bad-jump', 'b1', 'pc1', '[]', '[{"tbl":"salesOrder","id":"SO-61","data":{},"number":{"name":"order","value":"999999999999999"}}]')$q$, 'Bad document number%'), 'скачок номера';
end $$;
select public.erp_member_set('office@glass-erp.test', 'Office', false, true, '{production}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare g jsonb := pg_temp.row_of(public.erp_get('[{"tbl":"salesOrder","id":"SO-60"}]'), 'SO-60'); t text := g->'data' #>> '{}'; x text;
begin
  x := format('[{"tbl":"salesOrder","id":"SO-60","ver":%s}]', g->>'ver');
  assert pg_temp.fails(format('select public.erp_apply(%L, %L, %L, %L, %L)', 'esc-1', 'b1', 'pc2', x, jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-60', 'data', replace(t, '"priceManual"', '"priceM\u0061nual"')))::text), 'Bad row text%'), 'цена через \u';
  -- Тот же знак в тексте заметки — не имя поля: \\u0061 набрал человек, \u001d прислал сканер.
  assert (public.erp_apply('esc-2', 'b1', 'pc2', x::jsonb, jsonb_build_array(jsonb_build_object('tbl', 'salesOrder', 'id', 'SO-60', 'data', replace(t, '"lines"', '"notes":"\\u0061 \u001d","lines"'))))->>'ok')::boolean, 'заметка со знаком \';
  perform public.erp_version(5447); perform public.erp_version(5440); perform public.erp_version(null);
  assert (pg_temp.row_of(public.erp_get('[{"tbl":"_upload","id":"state"}]'), 'state')->'data' #>> '{}')::jsonb = '{"done":true,"ver":5447}', 'версия программы: ' || public.erp_get('[{"tbl":"_upload","id":"state"}]')::text;
end $$;
reset role;
-- Отключённый человек больше ничего не может.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.erp_member_set('office@glass-erp.test', 'Office', false, false);
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert pg_temp.fails('select public.erp_changes(0)', 'Not a member%'), 'отключённый читает'; end $$;
do $$ begin assert pg_temp.fails('select public.erp_get(''[]'')', 'Not a member%'), 'отключённый читает строки'; end $$;
reset role;
select 'schema check: ok' as result;

import sqlite3, json
c = sqlite3.connect('storage/agent.db')
c.row_factory = sqlite3.Row
print('outbox', c.execute('select count(*) from outbox').fetchone()[0])
r = c.execute("select data_json from records where entity='sales_invoices' order by cast(source_id as int) limit 1").fetchone()
print(json.dumps(json.loads(r[0]), indent=1)[:2500])
print('items total', sum(len(json.loads(x[0])['items']) for x in c.execute("select data_json from records where entity='sales_invoices'")))
print('customers sample')
r = c.execute("select data_json from records where entity='customers' order by source_id limit 1").fetchone()
print(json.dumps(json.loads(r[0]), indent=1)[:1200])

"""Compare the source formats without altering the original files."""
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parents[1]
sources = root / 'originals'
for record in (root / 'tests/originals.sha256').read_text().splitlines():
    digest, filename = record.split('  ', 1)
    assert hashlib.sha256((root / filename).read_bytes()).hexdigest() == digest, filename

order = json.loads((sources / 'order.json').read_text())
with (sources / 'positions.csv').open(encoding='utf-8-sig', newline='') as csv_file:
    rows = list(csv.DictReader(csv_file))
assert len(rows) == len(order['items']) == 10
for row, item in zip(rows, order['items'], strict=True):
    assert row == {key: '' if value is None else str(value) for key, value in item.items()}, item['id']

def normalize(text):
    return ' '.join(text.split())

def rubles(kopecks):
    return f'{kopecks // 100:,}'.replace(',', ' ') + f',{kopecks % 100:02d}'

pdf = subprocess.check_output(['pdftotext', '-layout', sources / 'invoice-demo.pdf', '-'], text=True)
rows = re.findall(r'^\s*([1-9])\s{2,}(.*?)\s{2,}(\d+ шт\.)\s{2,}([\d ]+,\d\d)\s{2,}([\d ]+,\d\d)[ \t]*$(?:\n {5,}(\S[^\n]*))?', pdf, re.M)
matched = [item for item in order['items'] if item['status'] == 'matched']
assert len(rows) == len(matched) == 9, rows
for (number, name, qty, price, total, continuation), item in zip(rows, matched, strict=True):
    assert int(number) == item['id']
    assert normalize(name + ' ' + continuation) == item['supplierName'], number
    assert qty == f"{item['quantity']} {item['unit']}"
    assert price == rubles(item['unitPriceKopecks'])
    assert total == rubles(item['lineTotalKopecks'])
    assert item['quantity'] * item['unitPriceKopecks'] == item['lineTotalKopecks']

pdf_text = normalize(pdf)
for field in ('name', 'inn', 'kpp', 'address', 'email'):
    assert order['payer'][field] in pdf_text, field
assert order['invoice']['number'] in pdf_text
assert f"Заявка №{order['number']}" in pdf_text
assert 'Статус оплаты: не оплачено.' in pdf_text and order['paymentStatus'] == 'unpaid'
total = sum(item['lineTotalKopecks'] for item in matched)
assert total == order['totalKopecks'] == 13178600
assert f'Итого к оплате: {rubles(total)} руб.' in pdf_text
pending = order['items'][-1]
assert pending['status'] == 'pending' and pending['unitPriceKopecks'] is None
assert f"Позиция 10: {pending['clientName']}, {pending['quantity']} {pending['unit']} - ожидает подбора" in pdf_text
print('OK: 4 исходных файла, 10 строк JSON/CSV, 9 строк PDF, реквизиты и итог 13 178 600 коп.')

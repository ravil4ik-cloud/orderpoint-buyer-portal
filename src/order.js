const offerFields = ['supplierName', 'supplierSku', 'unitPriceKopecks', 'lineTotalKopecks', 'shippingEta'];
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const money = value => Number.isSafeInteger(value) && value >= 0;

export function summarize(items) {
  let total = 0;
  let matched = 0;
  for (const item of items) {
    if (item.status === 'matched') {
      total += item.lineTotalKopecks;
      matched += 1;
    }
  }
  if (!Number.isSafeInteger(total)) throw new Error('Сумма заявки выходит за допустимые пределы.');
  return {
    count: items.length,
    matched,
    pending: items.length - matched,
    percent: items.length ? Math.round(matched * 100 / items.length) : 0,
    total: matched ? total : null,
  };
}

export function validateOrder(order) {
  if (!order || !nonempty(order.number) || order.currency !== 'RUB' ||
      order.paymentStatus !== 'unpaid' || !Array.isArray(order.items) || !order.items.length) {
    throw new Error('Неверные данные заявки.');
  }
  const payerFields = ['name', 'inn', 'kpp', 'address', 'email', 'note'];
  if (!payerFields.every(field => nonempty(order.payer?.[field])) || order.payer.isFictional !== true ||
      !nonempty(order.invoice?.number) || order.invoice.filename !== 'invoice-demo.pdf' ||
      order.invoice.isTraining !== true || !nonempty(order.invoice.note)) {
    throw new Error('Неверные реквизиты или данные счёта.');
  }

  const ids = new Set();
  for (const item of order.items) {
    const validBase = item && Number.isSafeInteger(item.id) && item.id > 0 && !ids.has(item.id) &&
      Number.isSafeInteger(item.quantity) && item.quantity > 0 && nonempty(item.clientName) && nonempty(item.unit);
    if (!validBase) throw new Error('Неверная товарная позиция.');
    ids.add(item.id);

    if (item.status === 'pending' && offerFields.every(field => item[field] === null)) continue;
    if (item.status !== 'matched' || !nonempty(item.supplierName) ||
        ![item.supplierSku, item.shippingEta].every(value => value === null || nonempty(value)) ||
        !money(item.unitPriceKopecks) || !money(item.lineTotalKopecks) ||
        item.lineTotalKopecks !== item.quantity * item.unitPriceKopecks) {
      throw new Error('Неверные данные предложения.');
    }
  }

  const stats = summarize(order.items);
  if (!stats.matched || stats.total !== order.totalKopecks || stats.count !== order.totalCount ||
      stats.matched !== order.processedCount) {
    throw new Error('Сумма или количество позиций расходятся с заявкой.');
  }
  return order;
}

export const scenarioNames = {
  received: 'Заявка получена',
  original: 'Исходная заявка',
  paid: 'Исходный счёт оплачен',
};

export function scenario(order, mode = 'original') {
  if (!Object.hasOwn(scenarioNames, mode)) throw new Error('Неизвестный сценарий.');
  const received = mode === 'received';
  const items = received ? order.items.map(item => {
    const pending = { ...item, status: 'pending' };
    for (const field of offerFields) pending[field] = null;
    return pending;
  }) : order.items;
  return {
    ...order,
    items,
    processingStep: received ? 0 : order.items.some(item => item.status === 'pending') ? 1 : 2,
    payment: received ? 'not-issued' : mode === 'paid' ? 'paid' : order.paymentStatus,
    invoice: received ? null : order.invoice,
    stats: summarize(items),
  };
}

export function filterItems(items, query = '', status = 'all') {
  const search = query.trim().toLocaleLowerCase('ru-RU');
  return items.filter(item => (status === 'all' || item.status === status) &&
    [item.clientName, item.supplierName, item.supplierSku]
      .some(value => value?.toLocaleLowerCase('ru-RU').includes(search)));
}

const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0 });
export function formatMoney(kopecks, placeholder = 'Уточняется') {
  if (kopecks === null) return placeholder;
  // Format the whole rubles separately to preserve kopecks up to MAX_SAFE_INTEGER.
  const fraction = kopecks % 100;
  const whole = (kopecks - fraction) / 100;
  const parts = rubles.formatToParts(whole);
  if (fraction) parts.findLast(part => part.type === 'integer').value += ',' + String(fraction).padStart(2, '0');
  return parts.map(part => part.value).join('');
}

export async function loadOrder() {
  const response = await fetch(new URL('../originals/order.json', import.meta.url));
  if (!response.ok) throw new Error('Не удалось загрузить заявку.');
  return validateOrder(await response.json());
}

export function invoiceURL(invoice) {
  return new URL('../originals/' + invoice.filename, import.meta.url);
}

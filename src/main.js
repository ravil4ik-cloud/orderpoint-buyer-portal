import { filterItems, formatMoney, invoiceURL, loadOrder, scenario, scenarioNames } from './order.js';

const byId = id => document.getElementById(id);
const set = (id, value) => { byId(id).textContent = value; };
const make = (tag, content, className) => {
  const element = document.createElement(tag);
  if (content !== undefined) element.textContent = content;
  if (className) element.className = className;
  return element;
};

const steps = ['Заявка получена', 'Подбираем товары', 'Предложение готово', 'Готовим к отгрузке', 'Заказ отгружен'];
const paymentLabels = { 'not-issued': 'Счёт не выставлен', unpaid: 'Не оплачено', paid: 'Оплачено' };
const payerLabels = { name: 'Наименование', inn: 'ИНН', kpp: 'КПП', address: 'Адрес', email: 'Email' };
const state = { order: null, mode: 'original', query: '', filter: 'all' };
let view;

function renderTimeline() {
  set('progress-title', steps[view.processingStep]);
  set('processing', 'Текущий этап');
  byId('steps').replaceChildren(...steps.map((label, index) => {
    const current = index === view.processingStep;
    const complete = index < view.processingStep;
    const item = make('li', undefined, current ? 'current' : complete ? 'done' : 'upcoming');
    const marker = make('span', complete ? '✓' : String(index + 1), 'step-marker');
    marker.setAttribute('aria-hidden', 'true');
    const annotation = complete ? 'Пройдено' : current ? 'Сейчас' : 'Предстоит';
    if (current) item.setAttribute('aria-current', 'step');
    item.append(marker, make('strong', label), make('small', annotation));
    return item;
  }));

  if (state.mode === 'received') {
    set('next-title', 'Заявка принята');
    set('next-copy', 'Дальше начнём подбирать товары. Пока от вас ничего не требуется.');
  } else if (view.payment === 'paid') {
    set('next-title', 'Счёт за подобранные товары оплачен');
    set('next-copy', 'Продолжаем подбор оставшейся позиции. Когда предложение будет готово, обновим заявку. Пока от вас ничего не требуется.');
  } else {
    set('next-title', 'Счёт за подобранные товары доступен');
    set('next-copy', 'Вы можете скачать учебный счёт. Продолжаем подбор оставшейся позиции и обновим заявку, когда предложение будет готово.');
  }
}

function renderSummary() {
  const { count, matched, total, pending, percent } = view.stats;
  const formatted = formatMoney(total, 'Пока неизвестна');
  set('total', formatted);
  set('table-total', formatted);
  set('matched', `${matched} из ${count} · ${percent}%`);
  set('total-copy', !matched ? 'Стоимость появится после подбора.' :
    pending ? 'Итог может измениться после подбора оставшихся товаров.' : 'Стоимость по всем позициям заявки.');
  const progress = byId('items-progress');
  progress.max = count || 1;
  progress.value = matched;
  set('payment', paymentLabels[view.payment]);
  byId('payment').className = 'badge ' + ({ paid: 'green', unpaid: 'amber', 'not-issued': 'neutral' })[view.payment];
}

function cell(label, text, className) {
  const element = make('td', undefined, className);
  const caption = make('span', label, 'mobile-label');
  caption.setAttribute('aria-hidden', 'true');
  element.append(caption, make('span', text));
  return element;
}

function renderRow(item) {
  const row = make('tr', undefined, item.status === 'pending' ? 'pending' : '');
  const index = make('th', String(item.id), 'row-index');
  index.scope = 'row';
  const client = cell('Из заявки', item.clientName, 'client-cell');
  const matched = item.status === 'matched';
  const offer = cell('Предложение поставщика', matched ? item.supplierName : 'Предложение уточняется', 'offer-cell');
  if (item.supplierSku) offer.append(make('small', item.supplierSku, 'sku'));
  offer.append(make('span', matched ? 'Подобрано' : 'Ожидает подбора', 'badge ' + (matched ? 'green' : 'amber')));
  row.append(index, client, offer,
    cell('Количество', `${item.quantity} ${item.unit}`, 'quantity'),
    cell('Цена', formatMoney(item.unitPriceKopecks), 'numeric'),
    cell('Сумма', formatMoney(item.lineTotalKopecks), 'numeric amount'),
    cell('Отгрузка', item.shippingEta ?? 'Уточняется', 'shipping'));
  return row;
}

function renderRows() {
  const items = filterItems(view.items, state.query, state.filter);
  byId('rows').replaceChildren(...items.map(renderRow));
  byId('empty').hidden = items.length > 0;
  set('visible-count', `Показано ${items.length} из ${view.stats.count}`);
  byId('reset').disabled = !state.query && state.filter === 'all';
}

function renderInvoice() {
  const container = byId('invoice');
  container.replaceChildren();
  if (!view.invoice) {
    container.append(make('p', 'Счёт появится после подбора товаров.', 'muted'));
    return;
  }
  const link = make('a', 'Скачать счёт PDF', 'primary download');
  const url = invoiceURL(view.invoice);
  link.href = url.href;
  link.download = view.invoice.filename;
  const status = make('span', paymentLabels[view.payment], 'badge ' + (view.payment === 'paid' ? 'green' : 'amber'));
  const documentCard = make('div', undefined, 'invoice-meta');
  const label = make('div');
  label.append(make('strong', view.invoice.number),
    make('p', `В счёте: ${view.stats.matched} позиций · ${formatMoney(view.stats.total)}`, 'muted'));
  documentCard.append(make('span', 'PDF', 'pdf-icon'), label, status);
  container.append(documentCard, make('p', view.invoice.note, 'muted'));
  if (state.mode === 'paid') {
    container.append(make('p', 'Оплата смоделирована в демонстрационном режиме. Учебный PDF отражает исходное состояние счёта', 'muted'));
  }
  container.append(link);

  link.addEventListener('click', async event => {
    event.preventDefault();
    if (link.getAttribute('aria-busy') === 'true') return;
    link.setAttribute('aria-busy', 'true');
    const feedback = make('p', '', 'muted');
    feedback.setAttribute('role', 'status');
    container.querySelector('[role=status]')?.remove();
    container.append(feedback);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('PDF is unavailable');
      const blob = await response.blob();
      if (await blob.slice(0, 5).text() !== '%PDF-') throw new Error('Invalid PDF');
      const objectURL = URL.createObjectURL(blob);
      const download = make('a');
      download.href = objectURL;
      download.download = view.invoice?.filename ?? 'invoice-demo.pdf';
      download.click();
      setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
      feedback.textContent = 'Скачивание началось.';
    } catch {
      feedback.textContent = 'Счёт недоступен. Попробуйте скачать его ещё раз.';
    } finally {
      link.removeAttribute('aria-busy');
    }
  });
}

function renderPayer() {
  const { payer } = state.order;
  set('order-title', 'Заявка №' + state.order.number);
  set('hero-payer', payer.name);
  document.title = 'Заявка №' + state.order.number + ' — ORDERPOINT';
  byId('payer-details').replaceChildren(...Object.entries(payerLabels).map(([field, label]) => {
    const pair = make('div');
    pair.append(make('dt', label), make('dd', payer[field]));
    return pair;
  }));
  set('payer-note', payer.note);
}

function render() {
  view = scenario(state.order, state.mode);
  renderTimeline();
  renderSummary();
  renderRows();
  renderInvoice();
}

byId('scenario').replaceChildren(...Object.entries(scenarioNames).map(([value, name]) => {
  const option = make('option', name);
  option.value = value;
  return option;
}));
byId('scenario').value = state.mode;
byId('scenario').addEventListener('change', event => {
  state.mode = event.target.value;
  render();
  set('scenario-status', `${scenarioNames[state.mode]}. ${steps[view.processingStep]}. ${paymentLabels[view.payment]}.`);
});
byId('search').addEventListener('input', event => {
  state.query = event.target.value;
  renderRows();
});
byId('filter').addEventListener('change', event => {
  state.filter = event.target.value;
  renderRows();
});
byId('reset').addEventListener('click', () => {
  byId('search').value = state.query = '';
  byId('filter').value = state.filter = 'all';
  renderRows();
  byId('search').focus();
});
byId('copy').addEventListener('click', async () => {
  const value = Object.entries(payerLabels).map(([field, label]) => `${label}: ${state.order.payer[field]}`).join('\n');
  try {
    await navigator.clipboard.writeText(value);
    set('copy-status', 'Реквизиты скопированы.');
  } catch {
    set('copy-status', 'Автоматическое копирование недоступно. Выделите текст реквизитов и скопируйте вручную.');
  }
});

async function start() {
  byId('loading').hidden = false;
  byId('load-error').hidden = true;
  try {
    state.order = await loadOrder();
    renderPayer();
    render();
    byId('app').hidden = false;
  } catch {
    byId('load-error').hidden = false;
    byId('retry').focus();
  } finally {
    byId('loading').hidden = true;
  }
}
byId('retry').addEventListener('click', start);
start();

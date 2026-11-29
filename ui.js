'use strict';
const $ = id => document.getElementById(id);
const make = (tag, text, css) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (css) node.className = css;
  return node;
};
const dayDate = key => new Date(`${key}T12:00:00Z`);
const formatDate = (key, options) => dayDate(key).toLocaleDateString('ru-RU', {...options, timeZone:'UTC'});
const money = value => `${value.toLocaleString('ru-RU')} ₽`;
const duration = n => [Math.floor(n / 60) && `${Math.floor(n / 60)} ч`, n % 60 && `${n % 60} мин`].filter(Boolean).join(' ');
const finish = (time, minutes) => {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return [Math.floor(total / 60), total % 60].map(n => `${n}`.padStart(2, '0')).join(':');
};
const onSchedule = document.body.dataset.page === 'schedule';
let config, selectedDate, selectedService, selectedTime, loadingId = 0, submitting = false;

const demoApi = window.bookingDemo({"open": 600, "close": 1140, "days": 7, "step": 30, "services": [{"id": "wash", "name": "Детейлинг-мойка", "hint": "Кузов, стёкла и диски", "price": 1900, "duration": 60}, {"id": "interior", "name": "Уход за салоном", "hint": "Пылесос, пластик и стёкла изнутри", "price": 3200, "duration": 90}, {"id": "wax", "name": "Защита кузова", "hint": "Мойка и нанесение твёрдого воска", "price": 5400, "duration": 150}]});
async function api(path, init) { return demoApi(path, init); }
const readError = e => e.status ? e.message : 'Не удалось связаться с сервером. Обновите страницу и попробуйте ещё раз.';

function choice(name, value, checked, css, ...contents) {
  const label = make('label', undefined, `choice ${css}`);
  const input = make('input');
  Object.assign(input, {type: 'radio', name, value, checked});
  const face = make('span', undefined, 'face');
  face.append(...contents);
  label.append(input, face);
  return label;
}
function syncDateLink() {
  const target = document.querySelector("nav a:not([aria-current])");
  if (target) target.href = `${onSchedule ? './index.html' : './schedule.html'}?date=${encodeURIComponent(selectedDate)}`;
}
function renderDates() {
  for (const [i, date] of config.dates.entries()) {
    const radio = choice('day', date, date === selectedDate, 'day',
      make('span', i === 0 ? 'сег.' : formatDate(date, {weekday:'short'}), 'day-name'),
      make('span', formatDate(date, {day:'numeric'}), 'day-number'));
    radio.firstElementChild.setAttribute('aria-label', formatDate(date, {weekday:'long', day:'numeric', month:'long'}));
    $('dates').append(radio);
  }
  syncDateLink();
  $('dates').addEventListener('change', e => {
    selectedDate = e.target.value;
    syncDateLink();
    if (!onSchedule) showResult();
    refresh();
  });
}
function renderServices() {
  config.services.forEach(service => $('services').append(choice('service', service.id, service.id === selectedService.id, 'service',
    make('span', service.name, 'service-title'), make('span', money(service.price), 'service-price'),
    make('span', service.hint, 'service-hint'), make('span', duration(service.duration), 'service-length'))));
  $('services').addEventListener('change', e => {
    selectedService = config.services.find(s => s.id === e.target.value);
    showResult();
    refresh();
  });
}
function updateSummary() {
  $('summary-time').textContent = selectedTime ? `${selectedTime}–${finish(selectedTime, selectedService.duration)}` : 'Время не выбрано';
  $('summary-meta').textContent = selectedTime ? `${formatDate(selectedDate, {day:'numeric', month:'long'})} · ${money(selectedService.price)}` : 'Выберите свободное время';
  $('confirm').disabled = submitting || !selectedTime;
}
function showResult(text, error = false) {
  const result = $('result');
  result.textContent = text || '';
  result.hidden = !text;
  result.classList.toggle('error', error);
  if (text) result.focus({preventScroll:true});
}
async function refresh() {
  const run = ++loadingId;
  const date = encodeURIComponent(selectedDate);
  if (onSchedule) {
    $('agenda').replaceChildren();
    $('count').textContent = '';
    $('schedule-note').textContent = 'Загружаем записи…';
    try {
      const {bookings} = await api(`/api/bookings?date=${date}`);
      if (run !== loadingId) return;
      $('count').textContent = bookings.length ? `Всего: ${bookings.length}` : '';
      $('schedule-note').textContent = bookings.length ? '' : 'На этот день записей пока нет.';
      $('agenda').replaceChildren(...bookings.map(b => {
        const row = make('li');
        const time = make('time', `${b.start}–${b.end}`);
        time.dateTime = `${b.date}T${b.start}:00+03:00`;
        row.append(time, make('strong', b.name), make('small', `${money(b.price)} · № ${b.id}`));
        return row;
      }));
    } catch (e) {
      if (run === loadingId) $('schedule-note').textContent = readError(e);
    }
    return;
  }
  selectedTime = null;
  updateSummary();
  $('slots').replaceChildren();
  $('slots-note').textContent = 'Ищем свободное время…';
  try {
    const {slots} = await api(`/api/slots?date=${date}&service=${encodeURIComponent(selectedService.id)}`);
    if (run !== loadingId) return;
    $('slots-note').textContent = slots.length ? '' : 'Нет подходящего времени. Выберите другую дату или услугу.';
    $('slots').replaceChildren(...slots.map(t => choice('slot', t, false, 'slot', make('span', t))));
  } catch (e) {
    if (run === loadingId) $('slots-note').textContent = readError(e);
  }
}
async function submit(event) {
  event.preventDefault();
  if (submitting || !selectedTime) return;
  submitting = true;
  updateSummary();
  showResult();
  const inputs = Array.from(document.querySelectorAll('form input'));
  for (const input of inputs) input.disabled = true;
  try {
    const b = await api('/api/bookings', {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({date: selectedDate, service: selectedService.id, start: selectedTime})});
    showResult(`Запись № ${b.id} подтверждена: ${formatDate(b.date, {day:'numeric', month:'long'})}, ${b.start}–${b.end}.`);
    await refresh();
  } catch (e) {
    showResult(readError(e), true);
    if (e.status === 409 || e.status === 400) await refresh();
  } finally {
    for (const input of inputs) input.disabled = false;
    submitting = false;
    updateSummary();
  }
}

async function start() {
  try {
    config = await api('/api/config');
    const queryDate = new URLSearchParams(location.search).get('date');
    selectedDate = config.dates.includes(queryDate) ? queryDate : config.dates[0];
    renderDates();
    if (onSchedule) {
      $('refresh').disabled = false;
      $('refresh').addEventListener('click', refresh);
    } else {
      selectedService = config.services[0];
      renderServices();
      $('slots').addEventListener('change', e => {
        if (submitting) return;
        selectedTime = e.target.value;
        showResult();
        updateSummary();
      });
      $('booking-form').addEventListener('submit', submit);
    }
    await refresh();
  } catch (e) {
    $(onSchedule ? 'schedule-note' : 'slots-note').textContent = readError(e);
  }
}
start();

'use strict';
// In the public demo, the same UI uses browser storage instead of HTTP.
window.bookingDemo = function createDemo(config) {
  const key = 'chisty-box:demo-bookings:v1';
  const parts = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Moscow', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  const time = n => `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
  const minutes = t => Number(t.slice(0,2))*60 + Number(t.slice(3));
  const fail = (message, status=400) => { throw Object.assign(new Error(message), {status}); };
  return (path, init) => {
    const now = Object.fromEntries(parts.formatToParts(new Date()).map(p => [p.type,p.value]));
    const today = `${now.year}-${now.month}-${now.day}`;
    const dates = Array.from({length:config.days}, (_, i) => {
      const day = new Date(`${today}T12:00:00Z`);
      day.setUTCDate(day.getUTCDate() + i);
      return day.toISOString().slice(0,10);
    });
    const url = new URL(path, location.origin);
    if (url.pathname === '/api/config') return {dates, services:config.services};
    const input = init ? JSON.parse(init.body) : Object.fromEntries(url.searchParams);
    if (!dates.includes(input.date)) fail('Выберите дату из списка.');
    let rows;
    try { rows = JSON.parse(localStorage.getItem(key) || '[]').filter(b => dates.includes(b.date)); }
    catch { fail('Хранилище браузера недоступно. Проверьте настройки Safari и обновите страницу.', 503); }
    const dayRows = rows.filter(b => b.date === input.date).sort((a,b) => a.start.localeCompare(b.start));
    if (url.pathname === '/api/bookings' && !init) return {bookings:dayRows};
    const service = config.services.find(s => s.id === input.service);
    if (!service) fail('Выберите услугу из списка.');
    const earliest = input.date === today ? Number(now.hour)*60 + Number(now.minute) + 1 : 0;
    const overlaps = start => dayRows.some(b => minutes(b.start) < start + service.duration && minutes(b.end) > start);
    const slots = [];
    for (let start=config.open; start+service.duration<=config.close; start+=config.step) {
      if (start>=earliest && !overlaps(start)) slots.push(time(start));
    }
    if (url.pathname === '/api/slots') return {slots};
    if (!slots.includes(input.start)) fail('Это время недоступно. Выберите другое.', 409);
    const entry = {id:Math.max(0, ...rows.map(b => b.id))+1, date:input.date, name:service.name,
      price:service.price, start:input.start, end:time(minutes(input.start)+service.duration)};
    try { localStorage.setItem(key, JSON.stringify([...rows, entry])); }
    catch { fail('Не удалось сохранить запись в браузере. Проверьте настройки хранилища.', 503); }
    return entry;
  };
};

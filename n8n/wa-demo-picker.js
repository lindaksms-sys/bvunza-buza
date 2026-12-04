// WA Demo tap-list picker for the booking businesses (Lumière Salon, Sunrise Dental):
// services -> days -> times -> booking, as WhatsApp interactive lists.
// Pasted verbatim into the agent workflow's Code nodes "Plan pick", "Pick result" and "Pick refreshed",
// each node's code starting with one line `const PICK_NODE = '<handler>';` that picks the handler run by runNode.
// Required by Node for unit tests (PICK_NODE and $input are undefined there). No imports.
// Lists only ever show what the calendar service returned; a time tap books with any free stylist.

var HARARE_MS = 2 * 3600 * 1000; // Africa/Harare, no daylight saving
var MAX_DAYS_AHEAD = 14;
var LIM = { button: 20, header: 60, body: 1024, section: 24, rowTitle: 24, rowDesc: 72, rows: 10 };

// Mirrors demo_services (seed/wa-demo/seed.sql). Days/times lists prefer the service's own figures.
var SERVICES = [
  { id: 'haircut', name: 'Haircut & Style', minutes: 45, price: 25 },
  { id: 'braids', name: 'Knotless Braids', minutes: 180, price: 60 },
  { id: 'silkpress', name: 'Silk Press', minutes: 90, price: 40 },
  { id: 'manicure', name: 'Gel Manicure', minutes: 45, price: 18 },
  { id: 'pedicure', name: 'Spa Pedicure', minutes: 60, price: 22 },
  { id: 'facial', name: 'Glow Facial', minutes: 60, price: 35 },
  { id: 'bridal', name: 'Bridal Trial', minutes: 90, price: 80 },
];
// Mirrors the dental rows of demo_services (seed/wa-demo/dental.sql). `title`/`tag`: the list row's
// shorter title (WhatsApp allows 24 characters) and a word put in front of the row description.
var DENTAL_SERVICES = [
  { id: 'checkup', name: 'Check-up & Consultation', minutes: 30, price: 30 },
  { id: 'cleaning', name: 'Scale & Polish (cleaning)', minutes: 45, price: 50, title: 'Scale & Polish', tag: 'Cleaning' },
  { id: 'filling', name: 'Tooth Filling', minutes: 45, price: 70 },
  { id: 'extraction', name: 'Tooth Extraction', minutes: 45, price: 60 },
  { id: 'whitening', name: 'Teeth Whitening', minutes: 60, price: 150 },
  { id: 'braces-consult', name: 'Braces Consultation', minutes: 45, price: 40 },
  { id: 'braces-adjust', name: 'Braces Adjustment', minutes: 30, price: 35 },
  { id: 'rootcanal', name: 'Root Canal Assessment', minutes: 60, price: 80 },
  { id: 'kids', name: "Children's Check-up", minutes: 30, price: 20 },
  { id: 'emergency', name: 'Emergency Visit (toothache)', minutes: 30, price: 40, title: 'Emergency Visit', tag: 'Toothache' },
];
var CATALOG = { salon: SERVICES, dental: DENTAL_SERVICES };
var BUSINESS_NAME = { salon: 'Lumière Salon', dental: 'Sunrise Dental' };
// Per business: the services list wording, and the word used in plain replies.
var LIST_TEXT = {
  salon: { header: 'Pick a service', body: '💇 What would you like to book? Tap *Choose a service* below.', button: 'Choose a service', noun: 'service' },
  dental: { header: 'Pick a treatment', body: '🦷 Which treatment would you like to book? Tap *Choose a treatment* below.', button: 'Choose a treatment', noun: 'treatment' },
};

var MSG = {
  tryAgain: 'Sorry, our calendar is a bit slow right now. Please try again in a minute.',
  stale: 'Those times have changed, so here are the latest ones.',
  unreadable: 'Sorry, something went wrong there. Type *times* to start again.',
  unknownService: "I couldn't find that service any more — please pick one again.",
  limit: 'You already have 3 upcoming bookings in this demo, which is the limit. Cancel one first (just tell me its code), then try again.',
  formFailed: "No problem, let's book it here. 👇",
};
function otherBusinessText(business) {
  return 'That list is from *' + (BUSINESS_NAME[business] || BUSINESS_NAME.salon) + '*. Type *menu* and choose it to book a time.';
}
var UNAVAILABLE = ['calendar_unavailable', 'database_unavailable', 'calendar_service_error'];
// Plus any `outside_opening_hours_<HH:MM>_to_<HH:MM>` (each business has its own hours): see staleDay.
var STALE_DAY_ERRORS = ['date_in_past', 'more_than_14_days_ahead', 'closed_on_sunday', 'closed_that_day', 'outside_opening_hours_08:00_to_18:00',
  'times_are_on_the_hour_or_half_hour', 'bad_time_format_use_HH:MM', 'bad_date_format_use_YYYY-MM-DD'];
function staleDay(err) { return STALE_DAY_ERRORS.indexOf(err) >= 0 || /^outside_opening_hours_/.test(err); }

// 'salon' | 'dental' for a booking business; anything else (missing, bakery, fibre) is null.
function bookingBusiness(b) { return CATALOG.hasOwnProperty(str(b)) ? str(b) : null; }
// Service id -> the business whose catalogue holds it, or null.
function businessOf(id) {
  var s = str(id);
  if (!s) return null;
  for (var b in CATALOG) {
    if (!CATALOG.hasOwnProperty(b)) continue;
    for (var i = 0; i < CATALOG[b].length; i++) if (CATALOG[b][i].id === s) return b;
  }
  return null;
}
function serviceById(id) {
  var b = businessOf(id);
  if (!b) return null;
  for (var i = 0; i < CATALOG[b].length; i++) if (CATALOG[b][i].id === str(id)) return CATALOG[b][i];
  return null;
}

function str(v) { return v == null ? '' : String(v).trim(); }
// At most n UTF-16 units (WhatsApp's count), cut on whole code points so an emoji is never split.
function clip(s, n) {
  s = str(s);
  if (s.length <= n) return s;
  var out = '';
  var cps = Array.from(s);
  for (var i = 0; i < cps.length && out.length + cps[i].length <= n - 1; i++) out += cps[i];
  return out + '…';
}
function has(v) { return v != null && String(v).trim() !== ''; }

function validDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str(d))) return false;
  var t = new Date(d + 'T00:00:00Z');
  return !isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

function addDays(date, n) {
  return new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}

function harareToday(nowMs) { return new Date(Number(nowMs) + HARARE_MS).toISOString().slice(0, 10); }

var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// 'YYYY-MM-DD' -> 'Ddd D MMM'
function dayLabel(date) {
  if (!validDate(date)) return str(date);
  var d = new Date(date + 'T00:00:00Z');
  return DOW[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
}

function duration(minutes) {
  var m = Number(minutes) || 0;
  var h = Math.floor(m / 60);
  var r = m % 60;
  if (!h) return r + ' min';
  return h + ' h' + (r ? ' ' + r + ' min' : '');
}

function words(s) { return str(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

// Service id or name (as typed, or as the agent passed it) -> that business's catalogue entry
// (business: 'salon' | 'dental', default 'salon'), or null.
function findService(q, business) {
  var list = CATALOG[bookingBusiness(business) || 'salon'];
  var w = words(q);
  if (!w) return null;
  var raw = str(q).toLowerCase();
  var i;
  for (i = 0; i < list.length; i++) {
    if (list[i].id === raw || list[i].id === w.replace(/ /g, '') || words(list[i].name) === w) return list[i];
  }
  var qs = ' ' + w + ' ';
  for (i = 0; i < list.length; i++) {
    var s = list[i];
    if (qs.indexOf(' ' + words(s.id) + ' ') >= 0 || qs.indexOf(' ' + words(s.name) + ' ') >= 0) return s;
  }
  for (i = 0; i < list.length; i++) {
    var parts = words(list[i].name).split(' ').filter(function (p) { return p.length >= 4; });
    if (parts.some(function (p) { return qs.indexOf(' ' + p + ' ') >= 0; })) return list[i];
  }
  return null;
}

// A service id, a catalogue entry, or a calendar-service result -> {id, name, minutes, price}.
function serviceInfo(s) {
  if (s && typeof s === 'object') {
    var known = serviceById(s.service_id || s.id) || findService(s.service_id || s.id) || {};
    return {
      id: str(s.service_id || s.id || known.id),
      name: str(typeof s.name === 'string' ? s.name : s.service) || known.name || str(s.service_id || s.id),
      minutes: Number(s.minutes) || known.minutes || 0,
      price: s.price_usd != null ? s.price_usd : (s.price != null ? s.price : known.price),
    };
  }
  var f = serviceById(s) || findService(s);
  return f ? { id: f.id, name: f.name, minutes: f.minutes, price: f.price } : { id: str(s), name: str(s), minutes: 0, price: null };
}

function facts(svc) {
  return [svc.minutes ? duration(svc.minutes) : '', has(svc.price) ? '$' + svc.price : ''].filter(has).join(' · ');
}

function listPayload(o) {
  var rows = o.rows.slice(0, LIM.rows).map(function (r) {
    var row = { id: r.id, title: clip(r.title, LIM.rowTitle) };
    if (has(r.description)) row.description = clip(r.description, LIM.rowDesc);
    return row;
  });
  return {
    type: 'list',
    header: { type: 'text', text: clip(o.header, LIM.header) },
    body: { text: clip(o.body, LIM.body) },
    action: { button: clip(o.button, LIM.button), sections: [{ title: clip(o.section, LIM.section), rows: rows }] },
  };
}

function withNote(note, text) { return has(note) ? str(note) + '\n\n' + text : text; }

function listLog(p) {
  var titles = [].concat.apply([], p.action.sections.map(function (s) { return s.rows.map(function (r) { return r.title; }); }));
  return p.body.text + '\n[List: ' + titles.join(', ') + ']';
}

// o: {business?: 'salon' | 'dental' (default 'salon'), note?}
function servicesList(o) {
  o = o || {};
  var b = bookingBusiness(o.business) || 'salon';
  var t = LIST_TEXT[b];
  return listPayload({
    header: t.header,
    body: withNote(o.note, t.body),
    button: t.button,
    section: BUSINESS_NAME[b],
    rows: CATALOG[b].map(function (s) {
      return { id: 'pk_s|' + s.id, title: s.title || s.name, description: (s.tag ? s.tag + ' · ' : '') + facts(s) };
    }),
  });
}

// days: [{date, label?, free}] -> list payload, or null when no day has a free time.
function daysList(o) {
  o = o || {};
  var svc = serviceInfo(o.service);
  var rows = (Array.isArray(o.days) ? o.days : []).filter(function (d) {
    return d && validDate(d.date) && Number(d.free) > 0;
  }).slice(0, LIM.rows).map(function (d) {
    var n = Number(d.free);
    return { id: 'pk_d|' + svc.id + '|' + d.date, title: d.label || dayLabel(d.date), description: n + (n === 1 ? ' time' : ' times') + ' free' };
  });
  if (!rows.length) return null;
  var f = facts(svc);
  return listPayload({
    header: 'Pick a day',
    body: has(o.body) ? o.body : withNote(o.note, '📅 *' + svc.name + '*' + (f ? ' (' + f + ')' : '') + '. Which day suits you?'),
    button: 'Choose a day',
    section: 'Next open days',
    rows: rows,
  });
}

// At most `n` items, evenly spread from the first to the last.
function spread(arr, n) {
  if (arr.length <= n) return arr.slice();
  var out = [];
  for (var i = 0; i < n; i++) out.push(arr[Math.round(i * (arr.length - 1) / (n - 1))]);
  return out;
}

// times: ['HH:MM', …] exactly as the service returned them -> list payload, or null when empty.
function timesList(o) {
  o = o || {};
  var svc = serviceInfo(o.service);
  var times = (Array.isArray(o.times) ? o.times : []).map(str).filter(function (t) { return /^\d{2}:\d{2}$/.test(t); });
  if (!times.length || !validDate(o.date)) return null;
  var label = dayLabel(o.date);
  return listPayload({
    header: 'Pick a time',
    body: withNote(o.note, "🕒 Here's what's free on " + label + ". Pick a time and I'll book you in."),
    button: 'Choose a time',
    section: label,
    rows: spread(times, LIM.rows).map(function (t) { return { id: 'pk_t|' + svc.id + '|' + o.date + '|' + t, title: t, description: facts(svc) }; }),
  });
}

// ---- copied verbatim into the agent's "Read message" node: keep the two in step ----
// `times` or `times <service>` starts the tap-list of the chat's business (salon or dental; any
// other or no business: the salon); anything else after `times` ("times are you open saturday")
// is a question for the agent.
var TIMES_ALIASES = {
  'haircut': 'haircut', 'hair cut': 'haircut', 'haircut and style': 'haircut', 'haircut style': 'haircut', 'cut': 'haircut',
  'braids': 'braids', 'knotless': 'braids', 'knotless braids': 'braids',
  'silk press': 'silkpress', 'silkpress': 'silkpress',
  'manicure': 'manicure', 'gel manicure': 'manicure', 'nails': 'manicure',
  'pedicure': 'pedicure', 'spa pedicure': 'pedicure',
  'facial': 'facial', 'glow facial': 'facial',
  'bridal': 'bridal', 'bridal trial': 'bridal',
};
var DENTAL_TIMES_ALIASES = {
  'checkup': 'checkup', 'check up': 'checkup', 'check up and consultation': 'checkup', 'consultation': 'checkup',
  'cleaning': 'cleaning', 'clean': 'cleaning', 'scale and polish': 'cleaning', 'scale polish': 'cleaning', 'scale and polish cleaning': 'cleaning',
  'filling': 'filling', 'fillings': 'filling', 'tooth filling': 'filling',
  'extraction': 'extraction', 'tooth extraction': 'extraction',
  'whitening': 'whitening', 'teeth whitening': 'whitening',
  'braces': 'braces-consult', 'braces consultation': 'braces-consult', 'braces consult': 'braces-consult',
  'braces adjustment': 'braces-adjust', 'braces adjust': 'braces-adjust',
  'root canal': 'rootcanal', 'rootcanal': 'rootcanal', 'root canal assessment': 'rootcanal',
  'kids': 'kids', 'children': 'kids', 'child': 'kids', 'kids check up': 'kids', 'children s check up': 'kids', 'childrens check up': 'kids',
  'emergency': 'emergency', 'emergency visit': 'emergency', 'toothache': 'emergency', 'tooth ache': 'emergency',
};
var TIMES_ALIASES_BY_BUSINESS = { salon: TIMES_ALIASES, dental: DENTAL_TIMES_ALIASES };
// business: optional, 'salon' when missing or not a booking business.
function timesIntent(text, business) {
  var aliases = TIMES_ALIASES_BY_BUSINESS[business === 'dental' ? 'dental' : 'salon'];
  var w = String(text == null ? '' : text).toLowerCase().replace(/[^a-z0-9&]+/g, ' ').replace(/&/g, 'and').trim();
  if (w === 'times') return { service: null };
  var m = /^times (?:for )?(?:an? |the )?(.+)$/.exec(w);
  return m && aliases.hasOwnProperty(m[1]) ? { service: aliases[m[1]] } : null;
}
// ---- end of the copy ----

// Row id -> {kind, service, date?, time?}, or null for anything that isn't one of ours.
function parsePick(id) {
  if (typeof id !== 'string') return null;
  var m = /^pk_s\|([a-z0-9_-]{1,40})$/.exec(id);
  if (m) return { kind: 'service', service: m[1] };
  m = /^pk_d\|([a-z0-9_-]{1,40})\|(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (m && validDate(m[2])) return { kind: 'day', service: m[1], date: m[2] };
  m = /^pk_t\|([a-z0-9_-]{1,40})\|(\d{4}-\d{2}-\d{2})\|(\d{2}):(\d{2})$/.exec(id);
  if (m && validDate(m[2]) && Number(m[3]) < 24 && Number(m[4]) < 60) {
    return { kind: 'time', service: m[1], date: m[2], time: m[3] + ':' + m[4] };
  }
  return null;
}

// ---------- flow ----------
function text(reply, events) { return { _call: null, kind: 'text', reply: reply, events: events || [] }; }
function list(payload, events) { return { _call: null, kind: 'list', interactive: payload, logBody: listLog(payload), events: events || [] }; }

// Calendar service input. A dental call carries business: 'dental'; a salon call has no business
// field (the service treats a missing business as the salon), exactly as before.
function call(action, o) {
  var c = {
    action: action, service: o.service, phone: o.phone || null, name: o.name || null,
    date: o.date || null, time: o.time || null, stylist: null, code: null,
  };
  if (o.business === 'dental') c.business = 'dental';
  return c;
}
function needCall(action, o, note, events) {
  return { _call: call(action, o), note: note || '', events: events || [] };
}

// ctx: {intent, tapId, timesFor, business, from, name, nowMs, agent?: {reply, events, pick}}
// business: the chat's business ('salon' | 'dental' | 'bakery' | 'fibre'; missing = 'salon').
// -> {_call: <calendar service input>, note, events} or a finished {_call: null, kind: 'list'|'text', …}.
function planPick(ctx) {
  var c = ctx || {};
  var agent = c.agent;
  if (agent && agent.pick) {
    var reply = str(agent.reply);
    var events = Array.isArray(agent.events) ? agent.events : [];
    var p = agent.pick;
    var payload = reply && reply.length <= 1000 && !p.error ? daysList({ service: p, days: p.days, body: reply }) : null;
    if (payload) return list(payload, events);
    if (!p.error && reply.length > 1000) reply += '\n\nReply *times* to pick a day and time from a list.';
    return text(reply || MSG.tryAgain, events);
  }
  var session = has(c.business) ? str(c.business) : 'salon';
  // the business whose lists `times` and a form fallback show: the chat's, or the salon outside the booking businesses
  var biz = bookingBusiness(session) || 'salon';
  var base = { phone: c.from };
  if (biz === 'dental') base.business = 'dental';
  // `form` whose booking form (WhatsApp Flow) could not be sent: the tap-lists instead
  if (c.intent === 'form') return list(servicesList({ business: biz, note: MSG.formFailed }));
  if (c.intent === 'times') {
    var svc = findService(c.timesFor, biz);
    return svc ? needCall('days', Object.assign(base, { service: svc.id })) : list(servicesList({ business: biz }));
  }
  var pick = parsePick(c.tapId);
  // a tap from another business's list books nothing here
  var pickBiz = pick ? businessOf(pick.service) : null;
  if (!bookingBusiness(session)) return text(otherBusinessText(pickBiz || 'salon'));
  if (!pick) return text(MSG.unreadable);
  if (pickBiz && pickBiz !== session) return text(otherBusinessText(pickBiz));
  var s = findService(pick.service, session);
  if (!s || s.id !== pick.service) return list(servicesList({ business: session, note: MSG.unknownService }));
  base.service = s.id;
  if (pick.kind === 'service') return needCall('days', base);
  var today = harareToday(c.nowMs == null ? Date.now() : c.nowMs);
  if (pick.date < today || pick.date > addDays(today, MAX_DAYS_AHEAD)) return needCall('days', base, MSG.stale);
  base.date = pick.date;
  if (pick.kind === 'day') return needCall('slots', base);
  base.time = pick.time;
  base.name = str(c.name) || null;
  return needCall('book', base);
}

// The service's error code; anything else (n8n's own error text from a failed sub-workflow, an
// object) becomes calendar_service_error, so raw error text never reaches the dashboard.
function errorOf(res) {
  if (!res || typeof res !== 'object' || Array.isArray(res) || !Object.keys(res).length) return 'calendar_service_error';
  if (res.error && typeof res.error === 'object') return 'calendar_service_error';
  var e = str(res.error);
  return !e || /^[a-z][a-z0-9_:.-]{0,60}$/.test(e) ? e : 'calendar_service_error';
}

// After a calendar service call. `prev` is the Plan pick (or a previous afterCall) output that asked
// for the call; `follow` allows one more call (a fresh times or days list) instead of a dead end.
function afterCall(prev, res, follow) {
  var p = prev || {};
  var c = p._call || {};
  var base = Array.isArray(p.events) ? p.events.slice() : [];
  var err = errorOf(res);
  var label = dayLabel(c.date);
  var biz = c.business === 'dental' ? 'dental' : 'salon';
  var again = function (action, note) {
    if (!follow) return text(note ? str(note) + ' Reply *times* to see the other options.' : MSG.tryAgain, base);
    return needCall(action, { service: c.service, phone: c.phone, date: action === 'slots' ? c.date : null, business: biz }, note, base);
  };
  if (err === 'unknown_service') return list(servicesList({ business: biz, note: MSG.unknownService }), base);

  if (c.action === 'days') {
    base.push({ kind: 'availability', summary: ['Checked free days', err || serviceInfo(res).name].filter(has).join(' · ') });
    if (err) return text(MSG.tryAgain, base);
    var dl = daysList({ service: res, days: res.days, note: p.note });
    if (dl) return list(dl, base);
    return text('Sorry, there are no free times for *' + serviceInfo(res).name + '* in the next two weeks. Reply *times* to try another ' + LIST_TEXT[biz].noun + '.', base);
  }

  if (c.action === 'slots') {
    base.push({ kind: 'availability', summary: ['Checked free times', err || res.day].filter(has).join(' · ') });
    if (staleDay(err)) return again('days', MSG.stale);
    if (err) return text(MSG.tryAgain, base);
    var tl = timesList({ service: res, date: c.date, times: res.available_times, note: p.note });
    if (tl) return list(tl, base);
    return again('days', 'No free times left on ' + label + ' — here are the other days.');
  }

  if (c.action === 'book') {
    if (res && res.booked === true && has(res.code)) {
      var svcName = str(res.service);
      base.push({
        kind: 'booking',
        summary: [svcName + (has(res.stylist) ? ' with ' + res.stylist : ''), [res.day, res.time].filter(has).join(' '),
          has(res.price_usd) ? '$' + res.price_usd : ''].filter(has).join(' · ') || 'Booked',
        ref: str(res.code),
      });
      var f = facts(serviceInfo(res));
      return text('✅ Booked! *' + svcName + '*' + (has(res.stylist) ? ' with ' + res.stylist : '') + ' on ' + str(res.day) +
        ' at ' + str(res.time) + (f ? ' (' + f + ')' : '') + '.\nYour booking code is *' + str(res.code) +
        '*. To cancel or move it, just tell me.', base);
    }
    if (err === 'slot_taken') return again('slots', 'Sorry, ' + c.time + ' on ' + label + ' was just taken. Here are the times still free.');
    if (err === 'time_has_passed_or_too_soon') {
      return again('slots', c.time + ' on ' + label + " is too soon to book (we need 30 minutes' notice). Here are the later times.");
    }
    if (err === 'already_booked_then') {
      // a second tap on the same row: the service refused it before booking anything
      var when = has(res.day) && has(res.time) ? ' on ' + str(res.day) + ' at ' + str(res.time) : ' for that time';
      return text("You're already booked" + when + (has(res.code) ? ' (*' + str(res.code) + '*)' : '') +
        '. Ask me to show your bookings, or reply *times* to pick another time.', base);
    }
    if (err === 'demo_limit_3_upcoming_bookings_per_person') return text(MSG.limit, base);
    if (err === 'staff_cannot_do_service') {
      // the picker never names a person, but a booking that did gets who does the treatment
      var who = (res && Array.isArray(res.who_can) ? res.who_can : []).map(str).filter(has);
      var svcLabel = '*' + serviceInfo(c.service).name + '*';
      return text('Sorry, ' + (who.length ? svcLabel + ' is done by ' + who.join(' or ') : 'that person does not do ' + svcLabel) +
        '. Reply *times* to see the free times.', base);
    }
    if (staleDay(err)) return again('days', MSG.stale);
    return text(MSG.tryAgain, base);
  }
  return text(MSG.tryAgain, base);
}

// The per-node glue. `$input` and `$` are n8n's.
function runNode(name, $input, $) {
  var one = function (json) { return [{ json: json }]; };
  var first = function () { var f = $input.first(); return f && f.json ? f.json : undefined; };
  switch (name) {
    case 'plan': {
      var m = $('Read message').first().json;
      var r = $('Route').first().json;
      var agent = null;
      try {
        if ($('Agent reply').isExecuted) {
          var a = $('Agent reply').first().json;
          agent = { reply: a.reply, events: a.events, pick: a.pick };
        }
      } catch (e) { agent = null; }
      return one(planPick({
        intent: m.intent, tapId: m.tapId, timesFor: m.timesFor, business: r.business,
        from: m.from, name: m.name, nowMs: Date.now(), agent: agent,
      }));
    }
    case 'result':
      return one(afterCall($('Plan pick').first().json, first(), true));
    case 'refreshed':
      return one(afterCall($('Pick result').first().json, first(), false));
    default:
      return one(text(MSG.tryAgain));
  }
}

if (typeof $input !== 'undefined') return runNode(typeof PICK_NODE === 'string' ? PICK_NODE : '', $input, $);
module.exports = { daysList, timesList, servicesList, parsePick, planPick, afterCall, findService, dayLabel, spread, runNode, SERVICES,
  CATALOG, businessOf, timesIntent, TIMES_ALIASES, TIMES_ALIASES_BY_BUSINESS };

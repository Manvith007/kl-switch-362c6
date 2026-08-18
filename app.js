/**
 * SWITCH — KL University campus Wi-Fi
 * Talks to the Sophos captive portal on :8090
 * Credentials never leave this device except to that portal.
 */
(function () {
  'use strict';

  const PORTAL = 'https://captiveportal.kluniversity.in:8090/login.xml';
  const KEEP_MS = 40000;
  const KEYS = {
    user: 'switch.user',
    pass: 'switch.pass',
    live: 'switch.live',
    tape: 'switch.tape',
    stats: 'switch.stats'
  };

  const state = {
    live: false,
    igniting: false,
    started: 0,
    keepTimer: null,
    clockTimer: null,
    pings: 0,
    auths: 0,
    lastPulse: null,
  };

  const $ = (id) => document.getElementById(id);

  const ui = {
    veil: $('veil'),
    veilForm: $('veilForm'),
    veilUser: $('veilUser'),
    veilPass: $('veilPass'),
    veilEye: $('veilEye'),
    powerBtn: $('powerBtn'),
    orb: $('orb'),
    statusChip: $('statusChip'),
    statusLabel: $('statusLabel'),
    cue: $('cue'),
    clock: $('clock'),
    clockWrap: $('clockWrap'),
    meterPings: $('meterPings'),
    meterAuths: $('meterAuths'),
    meterLast: $('meterLast'),
    userInput: $('userInput'),
    passInput: $('passInput'),
    passEye: $('passEye'),
    saveBtn: $('saveBtn'),
    clearBtn: $('clearBtn'),
    idDrawer: $('idDrawer'),
    idToggle: $('idToggle'),
    logDrawer: $('logDrawer'),
    logToggle: $('logToggle'),
    tape: $('tape'),
    clearLogBtn: $('clearLogBtn'),
    loginForm: $('loginForm'),
    loginUser: $('loginUser'),
    loginPass: $('loginPass'),
    loginStamp: $('loginStamp'),
    logoutForm: $('logoutForm'),
    logoutUser: $('logoutUser'),
    logoutStamp: $('logoutStamp')
  };

  function init() {
    hydrateIdentity();
    hydrateTape();
    hydrateStats();
    bind();
    maybeRestore();
  }

  function bind() {
    ui.powerBtn.addEventListener('click', onPower);
    ui.veilForm.addEventListener('submit', onVeil);
    ui.veilEye.addEventListener('click', () => flipEye(ui.veilPass, ui.veilEye));
    ui.passEye.addEventListener('click', () => flipEye(ui.passInput, ui.passEye));
    ui.saveBtn.addEventListener('click', () => {
      persist(ui.userInput.value, ui.passInput.value, true);
    });
    ui.clearBtn.addEventListener('click', forget);
    ui.idToggle.addEventListener('click', () => toggleDrawer(ui.idDrawer, ui.idToggle));
    ui.logToggle.addEventListener('click', () => toggleDrawer(ui.logDrawer, ui.logToggle));
    ui.clearLogBtn.addEventListener('click', eraseTape);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.live) pulse('keep');
    });
    window.addEventListener('online', () => {
      if (state.live) {
        note('Network came back — re-authenticating', 'warn');
        pulse('login');
      }
    });
  }

  function onVeil(e) {
    e.preventDefault();
    if (!persist(ui.veilUser.value, ui.veilPass.value, false)) return;
    document.documentElement.classList.add('has-identity');
    ui.veil.classList.add('is-away');
    toast('Identity kept on this device');
    note('Identity saved locally', 'ok');
  }

  function onPower() {
    if (state.live || state.igniting) {
      shutDown();
      return;
    }
    const creds = credsOf();
    if (!creds.user || !creds.pass) {
      toast('Save your KL ID first', true);
      openIdentity();
      return;
    }
    ignite();
  }

  function ignite() {
    state.live = true;
    state.igniting = true;
    state.started = Date.now();
    state.pings = 0;
    try { localStorage.setItem(KEYS.live, '1'); } catch (e) {}

    paintLive('spin', 'Igniting', 'Signing into campus Wi-Fi…');
    haptic(18);
    note('Switch thrown — sending login', 'info');
    pulse('login');

    clearInterval(state.keepTimer);
    clearInterval(state.clockTimer);
    state.keepTimer = setInterval(() => pulse('keep'), KEEP_MS);
    state.clockTimer = setInterval(tickClock, 1000);
    ui.clockWrap.classList.add('is-on');
  }

  function shutDown() {
    const wasLive = state.live;
    state.live = false;
    state.igniting = false;
    try { localStorage.setItem(KEYS.live, '0'); } catch (e) {}
    clearInterval(state.keepTimer);
    clearInterval(state.clockTimer);
    state.keepTimer = state.clockTimer = null;

    if (wasLive) {
      sendPortal('logout');
      note('Signed out of the portal', 'info');
    }

    paintLive('off', 'Standby', 'Press the switch to go live');
    ui.clockWrap.classList.remove('is-on');
    ui.clock.textContent = '00:00:00';
    haptic(10);
    toast('Switch off');
  }

  function pulse(kind) {
    if (!state.live && kind !== 'login') return;
    sendPortal('login');
    state.auths += 1;
    if (kind === 'keep') state.pings += 1;
    state.lastPulse = new Date();
    persistStats();
    renderMeters();

    if (kind === 'keep') note('Keepalive sent to portal', 'info');

    // We cannot read the Sophos XML (CORS). After a beat, assume live.
    window.setTimeout(() => {
      if (!state.live) return;
      state.igniting = false;
      paintLive('on', 'Live', 'Holding the campus session');
    }, kind === 'login' ? 1400 : 400);
  }

  function sendPortal(mode) {
    const creds = credsOf();
    if (!creds.user) return;
    const stamp = Date.now().toString();

    if (mode === 'logout') {
      ui.logoutUser.value = creds.user;
      ui.logoutStamp.value = stamp;
      try { ui.logoutForm.submit(); } catch (e) {}
      fireFetch({ mode: '193', username: creds.user, a: stamp, producttype: '0' });
      return;
    }

    ui.loginUser.value = creds.user;
    ui.loginPass.value = creds.pass;
    ui.loginStamp.value = stamp;
    try { ui.loginForm.submit(); } catch (e) {}
    fireFetch({
      mode: '191',
      username: creds.user,
      password: creds.pass,
      a: stamp,
      producttype: '0'
    });
  }

  function fireFetch(fields) {
    const body = new URLSearchParams(fields);
    fetch(PORTAL, {
      method: 'POST',
      body,
      mode: 'no-cors',
      cache: 'no-store',
      credentials: 'omit'
    }).catch(() => {});
  }

  function paintLive(mode, chip, cue) {
    ui.orb.classList.toggle('is-live', mode === 'on');
    ui.orb.classList.toggle('is-spin', mode === 'spin');
    ui.statusChip.classList.toggle('is-live', mode === 'on');
    ui.statusChip.classList.toggle('is-spin', mode === 'spin');
    document.body.classList.toggle('is-live', mode === 'on');
    ui.powerBtn.setAttribute('aria-pressed', mode === 'on' ? 'true' : 'false');
    ui.statusLabel.textContent = chip;
    ui.cue.textContent = cue;
  }

  function tickClock() {
    if (!state.started) return;
    const d = Date.now() - state.started;
    const h = Math.floor(d / 3600000);
    const m = Math.floor((d % 3600000) / 60000);
    const s = Math.floor((d % 60000) / 1000);
    ui.clock.textContent =
      String(h).padStart(2, '0') + ':' +
      String(m).padStart(2, '0') + ':' +
      String(s).padStart(2, '0');
  }

  function renderMeters() {
    ui.meterPings.textContent = String(state.pings).padStart(2, '0');
    ui.meterAuths.textContent = String(state.auths).padStart(2, '0');
    ui.meterLast.textContent = state.lastPulse
      ? state.lastPulse.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '—';
  }

  function persistStats() {
    try {
      localStorage.setItem(KEYS.stats, JSON.stringify({
        auths: state.auths,
        pings: state.pings,
        last: state.lastPulse ? state.lastPulse.getTime() : null
      }));
    } catch (e) {}
  }

  function hydrateStats() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS.stats) || '{}');
      state.auths = Number(raw.auths) || 0;
      if (raw.last) state.lastPulse = new Date(raw.last);
    } catch (e) {}
    renderMeters();
  }

  function credsOf() {
    let user = '';
    let pass = '';
    try {
      user = localStorage.getItem(KEYS.user) || '';
      pass = localStorage.getItem(KEYS.pass) || '';
    } catch (e) {}
    if (!user) user = (ui.userInput.value || '').trim();
    if (!pass) pass = (ui.passInput.value || '').trim();
    return { user, pass };
  }

  function persist(user, pass, toastOk) {
    user = (user || '').trim();
    pass = (pass || '').trim();
    if (!user || !pass) {
      toast('Need both ID and password', true);
      return false;
    }
    try {
      localStorage.setItem(KEYS.user, user);
      localStorage.setItem(KEYS.pass, pass);
    } catch (e) {
      toast('Could not save on this browser', true);
      return false;
    }
    ui.userInput.value = user;
    ui.passInput.value = pass;
    ui.veilUser.value = user;
    ui.veilPass.value = pass;
    if (toastOk) {
      ui.saveBtn.classList.add('is-ok');
      ui.saveBtn.textContent = 'Kept';
      window.setTimeout(() => {
        ui.saveBtn.classList.remove('is-ok');
        ui.saveBtn.textContent = 'Keep on this device';
      }, 1600);
      toast('Saved on this device only');
      note('Identity updated', 'ok');
    }
    return true;
  }

  function hydrateIdentity() {
    const c = credsOf();
    if (c.user) {
      ui.userInput.value = c.user;
      ui.veilUser.value = c.user;
    }
    if (c.pass) {
      ui.passInput.value = c.pass;
      ui.veilPass.value = c.pass;
    }
  }

  function forget() {
    try {
      localStorage.removeItem(KEYS.user);
      localStorage.removeItem(KEYS.pass);
    } catch (e) {}
    ui.userInput.value = '';
    ui.passInput.value = '';
    ui.veilUser.value = '';
    ui.veilPass.value = '';
    document.documentElement.classList.remove('has-identity');
    ui.veil.classList.remove('is-away');
    if (state.live) shutDown();
    note('Identity forgotten', 'warn');
    toast('Forgotten');
  }

  function openIdentity() {
    document.documentElement.classList.remove('has-identity');
    ui.veil.classList.remove('is-away');
    ui.idDrawer.classList.add('is-open');
    ui.idToggle.setAttribute('aria-expanded', 'true');
  }

  function toggleDrawer(drawer, btn) {
    const open = drawer.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function flipEye(input, btn) {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? 'Hide' : 'Show';
  }

  function note(message, kind) {
    const now = new Date();
    const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const empty = ui.tape.querySelector('.tape-empty');
    if (empty) empty.remove();

    const li = document.createElement('li');
    li.className = 'tape-row' + (kind === 'ok' ? ' is-ok' : kind === 'bad' ? ' is-bad' : kind === 'warn' ? ' is-warn' : '');
    const t = document.createElement('span');
    t.className = 'tape-time';
    t.textContent = time;
    const m = document.createElement('span');
    m.className = 'tape-msg';
    m.textContent = message;
    li.append(t, m);
    ui.tape.insertBefore(li, ui.tape.firstChild);

    while (ui.tape.children.length > 40) ui.tape.lastElementChild.remove();

    try {
      const rows = JSON.parse(localStorage.getItem(KEYS.tape) || '[]');
      rows.unshift({ message, kind, time, at: now.getTime() });
      localStorage.setItem(KEYS.tape, JSON.stringify(rows.slice(0, 24)));
    } catch (e) {}
  }

  function hydrateTape() {
    try {
      const rows = JSON.parse(localStorage.getItem(KEYS.tape) || '[]');
      if (!rows.length) return;
      ui.tape.innerHTML = '';
      rows.forEach((row) => {
        const li = document.createElement('li');
        li.className = 'tape-row' + (row.kind === 'ok' ? ' is-ok' : row.kind === 'bad' ? ' is-bad' : row.kind === 'warn' ? ' is-warn' : '');
        const t = document.createElement('span');
        t.className = 'tape-time';
        t.textContent = row.time || '';
        const m = document.createElement('span');
        m.className = 'tape-msg';
        m.textContent = row.message || '';
        li.append(t, m);
        ui.tape.appendChild(li);
      });
    } catch (e) {}
  }

  function eraseTape() {
    try { localStorage.removeItem(KEYS.tape); } catch (e) {}
    ui.tape.innerHTML = '<li class="tape-empty">No transmissions yet.</li>';
    toast('Logbook cleared');
  }

  function maybeRestore() {
    try {
      if (localStorage.getItem(KEYS.live) === '1' && credsOf().user && credsOf().pass) {
        note('Restoring last session', 'info');
        ignite();
      }
    } catch (e) {}
  }

  function toast(message, bad) {
    document.querySelectorAll('.toast').forEach((n) => n.remove());
    const el = document.createElement('div');
    el.className = 'toast' + (bad ? ' is-bad' : '');
    el.textContent = message;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-on'));
    window.setTimeout(() => {
      el.classList.remove('is-on');
      window.setTimeout(() => el.remove(), 350);
    }, 2600);
  }

  function haptic(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

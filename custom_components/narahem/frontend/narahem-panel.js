// Nära Hem's page in Home Assistant's sidebar: the household like Nära Hem's web app. Everyone
// on a map, their trips with routes, and the member list, where a key allowed to manage members
// can invite, re-invite and revoke them. It talks to Home Assistant's websocket (panel.py), never
// to the Nära Hem server directly.

import { mapMethods, sendOrigin } from './narahem-maps.js';
import { membersMethods } from './narahem-members.js';
import { placesMethods } from './narahem-places.js';
import { settingsMethods } from './narahem-settings.js';
import { tripsMethods } from './narahem-trips.js';
import { ago, esc } from './narahem-util.js';

const TABS = [
  ['map', 'Map'],
  ['trips', 'Trips'],
  ['places', 'Places'],
  ['members', 'Members'],
  ['settings', 'Settings'],
];

// Tabs with a map.
const MAP_TABS = ['map', 'trips', 'places'];
const REFRESH_MS = 30000;

// The folder this page was loaded from, for its stylesheet and the map library.
const BASE = new URL('.', import.meta.url).href.replace(/\/$/, '');

class NaraHemPanel extends HTMLElement {
  /** Sets up the page before Home Assistant hands it anything. */
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.view = { tab: 'map', days: 7, member: null, trip: null };
    this.households = [];
    this.data = null;
    this.trips = null;
    this.accounts = null;
    this.message = '';
    this.layers = [];
  }

  /** Home Assistant passes itself here on every change; the first time starts the page. */
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.start();
  }

  /** Home Assistant says here when the window is narrow, for the one-column layout. */
  set narrow(narrow) {
    this._narrow = narrow;
    this.shadowRoot.host.classList.toggle('narrow', Boolean(narrow));
  }

  /** Home Assistant passes the panel's settings here: the folder the page is served from. */
  set panel(panel) {
    this.base = panel?.config?.static || BASE;
  }

  /** Starts refreshing every 30 seconds while the page is open. */
  connectedCallback() {
    // The member list and a place being edited aren't redrawn on their own, so nothing
    // half-typed is lost.
    this.timer = setInterval(
      () => this.refresh(MAP_TABS.includes(this.view.tab) && !this.draft && !this.copy),
      REFRESH_MS,
    );
    if (this.maps?.provider === 'google' && !this.googleFailed) {
      this.restoreReferrer ??= sendOrigin();
    }
  }

  /** Stops refreshing, and puts Home Assistant's referrer setting back, when the page closes. */
  disconnectedCallback() {
    clearInterval(this.timer);
    this.restoreReferrer?.();
    this.restoreReferrer = null;
  }

  /** Miles or kilometres, as Home Assistant is set up. */
  get imperial() {
    return this._hass?.config?.unit_system?.length === 'mi';
  }

  /** Returns metres as miles or kilometres, as Home Assistant is set up. */
  distance(meters) {
    if (meters == null) return '';
    return this.imperial
      ? `${(meters / 1609.344).toFixed(1)} mi`
      : `${(meters / 1000).toFixed(1)} km`;
  }

  /** Returns metres per second as mph or km/h, as Home Assistant is set up. */
  speed(mps) {
    if (mps == null) return '';
    return this.imperial ? `${Math.round(mps * 2.23694)} mph` : `${Math.round(mps * 3.6)} km/h`;
  }

  /** Calls one of the integration's websocket commands for the chosen household. */
  ws(type, extra = {}) {
    return this._hass.callWS({ type, entry_id: this.entry, ...extra });
  }

  /** Draws the page's frame, wires up its events and loads the first household. */
  async start() {
    this.base = this.base || BASE;
    this.shadowRoot.innerHTML =
      `<link rel="stylesheet" href="${this.base}/vendor/leaflet/leaflet.css">` +
      `<link rel="stylesheet" href="${this.base}/narahem-panel.css">` +
      '<div id="root"><div class="empty">Loading…</div></div>';
    this.shadowRoot.addEventListener('click', (event) => this.click(event));
    this.shadowRoot.addEventListener('change', (event) => this.change(event));
    this.shadowRoot.addEventListener('submit', (event) => this.submit(event));
    this.shadowRoot.addEventListener('input', (event) => this.input(event));
    // Members without a photo still have a photo entity, whose picture fails to load.
    this.shadowRoot.addEventListener(
      'error',
      (event) => event.target.classList?.contains('face') && event.target.remove(),
      true,
    );
    this.households = await this._hass.callWS({ type: 'narahem/households' });
    if (!this.households.length) {
      this.root.innerHTML =
        '<div class="empty">Add the Nära Hem integration first: Settings → Devices &amp; ' +
        'services.</div>';
      return;
    }
    this.entry = this.households[0].entry_id;
    await this.refresh();
  }

  /** Returns the element the page draws into. */
  get root() {
    return this.shadowRoot.getElementById('root');
  }

  /** Fetches the household again, and the map choice once, then redraws unless draw is false. */
  async refresh(draw = true) {
    if (!this.entry) return;
    try {
      this.data = await this.ws('narahem/household');
      // The same map as the web app: Google Maps when the server has a key.
      this.maps ??= await this.ws('narahem/maps').catch(() => ({ provider: 'openstreetmap' }));
    } catch (error) {
      this.message = error.message;
    }
    if (draw) this.render();
  }

  /** Returns a member by ID from the household's last answer. */
  member(id) {
    return this.data?.members.find((m) => m.id === id);
  }

  /** Returns the address of a member's photo, through their Home Assistant image entity. */
  photo(member) {
    const id = member.entities?.photo;
    return id ? this._hass.states[id]?.attributes?.entity_picture : null;
  }

  /** The member's initial, covered by their photo; a photo that fails to load is removed. */
  avatar(member, cls = 'avatar') {
    const url = this.photo(member);
    const face = url ? `<img class="face" alt="" src="${esc(url)}">` : '';
    return `<div class="${cls}">${esc(member.name[0] || '?')}${face}</div>`;
  }

  /** Draws the header, tabs, any message and the current tab, then its map if it has one. */
  render() {
    if (!this.data) return;
    const picker =
      this.households.length > 1
        ? `<select data-change="entry">${this.households
            .map(
              (h) =>
                `<option value="${h.entry_id}"${h.entry_id === this.entry ? ' selected' : ''}>` +
                `${esc(h.title)}</option>`,
            )
            .join('')}</select>`
        : '';
    const tabs = TABS.map(
      ([id, label]) =>
        `<button data-tab="${id}" class="${this.view.tab === id ? 'on' : ''}">${label}</button>`,
    ).join('');
    const message = this.message ? `<p class="message">${esc(this.message)}</p>` : '';
    this.root.innerHTML =
      `<header><ha-menu-button></ha-menu-button><span class="title">Nära Hem · ` +
      `${esc(this.data.household.name)}</span>${picker}${this.openLink()}</header>` +
      `<nav>${tabs}</nav><main>${message}${this.content()}</main>`;
    const menu = this.root.querySelector('ha-menu-button');
    if (menu) {
      menu.hass = this._hass;
      menu.narrow = this._narrow;
    }
    if (MAP_TABS.includes(this.view.tab)) this.drawMap();
  }

  /** A link to the household's own web app, for what stays there, like approving browsers. */
  openLink() {
    const address = this.data.household.address;
    return /^https?:\/\//.test(address || '')
      ? `<a class="open" href="${esc(address)}" target="_blank" rel="noopener">Open Nära Hem ↗</a>`
      : '';
  }

  /** Returns the current tab's contents. */
  content() {
    if (this.view.tab === 'trips') return this.tripsView();
    if (this.view.tab === 'members') return this.membersView();
    if (this.view.tab === 'places') return this.placesView();
    if (this.view.tab === 'settings') return this.settingsView();
    const people = this.data.members.length
      ? this.data.members.map((m) => this.personCard(m)).join('')
      : '<div class="empty">Home Assistant doesn\'t see anyone yet. Pick who it shows on the ' +
        "Members tab, or on the key in Nära Hem's Admin settings.</div>";
    return (
      `<div class="split"><div class="map card" id="map-slot"></div>` +
      `<div class="list">${people}</div></div>`
    );
  }

  /** Returns one member's card on the Map tab: place, check-in, battery, driving and Ring. */
  personCard(m) {
    const where = !m.sharing
      ? 'Not sharing location'
      : m.place?.name || (m.location ? 'Away' : 'No location yet');
    const chips = [];
    if (m.driving) {
      chips.push(`<span class="chip drive">Driving ${this.speed(m.location?.speed_mps)}</span>`);
    }
    if (m.location?.battery != null) {
      chips.push(`<span class="chip">🔋 ${Math.round(m.location.battery)}%</span>`);
    }
    if (m.last_trip) {
      chips.push(`<span class="chip">Last trip ${this.distance(m.last_trip.distance_m)}</span>`);
    }
    const ring = m.phone?.can_ring ? `<button class="act" data-ring="${m.id}">Ring</button>` : '';
    return (
      `<div class="card person" data-focus="${m.id}">${this.avatar(m)}<div>` +
      `<div class="name">${esc(m.name)}</div><div class="sub">${esc(where)} · ` +
      `${ago(m.location?.captured_at)}</div><div>${chips.join('')}</div></div>${ring}</div>`
    );
  }

  /** Runs a change, shows its result or what went wrong, then fetches the household again. */
  async act(work, done) {
    this.message = 'Working…';
    this.render();
    try {
      const result = await work();
      this.message = done(result);
    } catch (error) {
      this.message = error.message;
    }
    this.accounts = null;
    await this.refresh();
  }

  /** Handles a click anywhere on the page: tabs, ringing, trips, members and each tab's buttons. */
  click(event) {
    if (this.placeClick(event) || this.settingClick(event)) return;
    const target = event.target.closest(
      '[data-tab],[data-ring],[data-trip],[data-resend],[data-revoke],[data-focus]',
    );
    if (!target) return;
    const { tab, ring, trip, resend, revoke, focus } = target.dataset;
    if (tab) {
      this.view.tab = tab;
      this.message = '';
      this.draft = null;
      this.copy = null;
      this.view.place = null;
      this.fitted = false;
      if (tab === 'members') this.accounts = null;
      if (tab === 'settings') this.settings = null;
      this.render();
    } else if (ring) {
      const name = this.member(ring)?.name;
      this.act(
        () => this.ws('narahem/ring', { member_id: ring }),
        () => `Ringing ${name}'s phone.`,
      );
    } else if (trip) {
      this.view.trip = trip;
      this.render();
    } else if (resend) {
      this.act(
        () => this.ws('narahem/resend', { account_id: resend }),
        () => 'Invitation sent again.',
      );
    } else if (revoke) {
      const account = this.accounts?.find((a) => a.id === revoke);
      const name = account?.name || account?.email || account?.phone || 'this member';
      const question =
        `Remove ${name}? Their sign-in and phones stop working straight away. You can invite ` +
        'them again later.';
      if (!confirm(question)) return;
      this.act(
        () => this.ws('narahem/revoke', { account_id: revoke }),
        () =>
          `${name} was removed and their phones stopped working. Next time you open Nära Hem ` +
          'in a browser as the administrator, it offers to tidy up the encryption list too.',
      );
    } else if (focus) {
      const where = this.member(focus)?.location;
      if (where && this.map) this.map.focus([where.lat, where.lon], 16);
    }
  }

  /** Handles changes to the dropdowns and boxes. */
  change(event) {
    if ('everyone' in event.target.dataset) {
      const everyone = event.target.checked;
      const members = everyone ? [] : this.accounts.filter((a) => a.shown).map((a) => a.id);
      this.act(
        () => this.ws('narahem/show', { members, everyone }),
        () => 'Saved. Home Assistant updates its devices in a moment.',
      );
      return;
    }
    const pick = event.target.dataset.pick;
    if (pick && this.copy) {
      if (event.target.checked) this.copy.picked.add(pick);
      else this.copy.picked.delete(pick);
      this.drawMap();
      return;
    }
    if ('textLinks' in event.target.dataset) {
      this.setting('texting_links', { allowed: event.target.checked }, () => 'Saved.');
      return;
    }
    const { change, show } = event.target.dataset;
    if (change === 'entry') {
      this.entry = event.target.value;
      this.view.member = null;
      // Another household may be on another server, with another map.
      this.maps = null;
      this.googleFailed = false;
      this.draft = null;
      this.resetMap();
      this.accounts = null;
      this.refresh();
    } else if (change === 'member') {
      this.view.member = event.target.value;
      this.loadTrips();
    } else if (change === 'days') {
      this.view.days = Number(event.target.value);
      this.loadTrips();
    } else if (show) {
      const members = this.accounts
        .filter((a) => (a.id === show ? event.target.checked : a.shown))
        .map((a) => a.id);
      this.act(
        () => this.ws('narahem/show', { members }),
        () => 'Saved. Home Assistant updates its devices in a moment.',
      );
    }
  }

  /** Handles the page's forms: settings, places and invitations. */
  submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.target));
    const kind = event.target.dataset.form;
    if (kind === 'mail') {
      const mail = { ...form, port: Number(form.port) };
      if (!mail.password) delete mail.password;
      this.setting('mail', mail, () => 'Email settings saved. Send a test email to check them.');
      return;
    }
    if (kind === 'texting') {
      this.setting('texting', { key: form.key.trim() }, (r) =>
        r.error ? `Saved, but Textbelt said: ${r.error}` : 'Text message key saved.',
      );
      return;
    }
    if (kind === 'text-test') {
      this.setting('texting_test', { phone: form.phone }, () => `Test text sent to ${form.phone}.`);
      return;
    }
    if (kind === 'retention') {
      const days = Number(form.days);
      if (
        days < this.settings.storage.retention_days &&
        !confirm(`Keep only ${days} days? Older locations and trips are deleted now.`)
      ) {
        return;
      }
      this.setting('retention', { days }, () => `Locations and trips are now kept ${days} days.`);
      return;
    }
    if (event.target.dataset.form === 'place') {
      this.savePlace();
      return;
    }
    if (event.target.dataset.form !== 'invite') return;
    const contact = new FormData(event.target).get('contact').trim();
    this.act(
      () => this.ws('narahem/invite', { contact }),
      () =>
        `Invitation sent to ${contact}. When they've joined with their phone, they show up ` +
        'here and on the map.',
    );
  }
}

// Each tab's methods live in their own module; the page gets them all.
Object.assign(
  NaraHemPanel.prototype,
  mapMethods,
  tripsMethods,
  placesMethods,
  membersMethods,
  settingsMethods,
);

customElements.define('narahem-panel', NaraHemPanel);

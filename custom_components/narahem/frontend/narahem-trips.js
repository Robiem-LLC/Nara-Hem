// The Trips tab: a member's drives in a range, with their routes on the map.

import { esc } from './narahem-util.js';

const RANGES = [
  [1, 'Today'],
  [7, 'Last 7 days'],
  [14, 'Last 14 days'],
];

/** The page's trips methods, added to the page in narahem-panel.js. */
export const tripsMethods = {
  /** Returns the Trips tab: a member and range to pick, and their trips. */
  tripsView() {
    const members = this.data.members;
    if (!members.length) return '<div class="empty">No one to show trips for yet.</div>';
    if (!this.view.member || !this.member(this.view.member)) {
      this.view.member = members[0].id;
      this.loadTrips();
    }
    const who = members
      .map(
        (m) =>
          `<option value="${m.id}"${m.id === this.view.member ? ' selected' : ''}>` +
          `${esc(m.name)}</option>`,
      )
      .join('');
    const range = RANGES.map(
      ([days, label]) =>
        `<option value="${days}"${days === this.view.days ? ' selected' : ''}>${label}</option>`,
    ).join('');
    let list = '<div class="empty">Loading trips…</div>';
    if (this.trips) {
      list = this.trips.length
        ? this.trips.map((t) => this.tripCard(t)).join('')
        : '<div class="empty">No trips in this time.</div>';
    }
    return (
      `<div class="controls"><select data-change="member">${who}</select>` +
      `<select data-change="days">${range}</select></div>` +
      `<div class="split"><div class="map card" id="map-slot"></div>` +
      `<div class="list">${list}</div></div>`
    );
  },

  /** Returns one trip's card: from and to, when, how long, how far and how fast. */
  tripCard(t) {
    const start = new Date(t.started_at);
    const minutes = Math.max(1, Math.round((t.ended_at - t.started_at) / 60000));
    const from = t.start || 'Somewhere';
    const to = t.end || 'somewhere';
    return (
      `<div class="card trip${this.view.trip === t.id ? ' on' : ''}" data-trip="${t.id}">` +
      `<div class="name">${esc(from)} → ${esc(to)}</div>` +
      `<div class="sub">${start.toLocaleDateString()} ${start.toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      })} · ${minutes} min · ${this.distance(t.distance_m)} · top ` +
      `${this.speed(t.max_speed_mps)}</div></div>`
    );
  },

  /** Fetches the chosen member's trips in the range, then redraws. */
  async loadTrips() {
    this.trips = null;
    try {
      const result = await this.ws('narahem/trips', {
        member_id: this.view.member,
        days: this.view.days,
      });
      this.trips = result.trips;
    } catch (error) {
      this.trips = [];
      this.message = error.message;
    }
    this.view.trip = this.trips[0]?.id || null;
    this.render();
  },
};

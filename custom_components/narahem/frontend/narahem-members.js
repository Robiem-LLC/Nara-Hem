// The Members tab: everyone in the household, inviting, re-inviting and removing them, and
// who Home Assistant shows.

import { ago, esc } from './narahem-util.js';

/** The page's members methods, added to the page in narahem-panel.js. */
export const membersMethods = {
  /** Returns the Members tab: everyone in the household, with invite, resend, remove and show. */
  membersView() {
    if (!this.data.manage) {
      return (
        '<div class="card">Home Assistant can show members but not manage them. To invite ' +
        "and remove members from here, open Nära Hem's <b>Admin settings → Home Assistant</b> " +
        'and tick <b>Can manage members, places and settings</b> on this key.</div>'
      );
    }
    if (!this.accounts) {
      this.loadAccounts();
      return '<div class="empty">Loading members…</div>';
    }
    const rows = this.accounts.map((a) => this.accountCard(a)).join('');
    return (
      `<form class="card controls" data-form="invite"><input name="contact" required ` +
      `placeholder="Email address or phone number" size="30">` +
      `<button class="act">Invite</button></form>` +
      `<label class="card sub"><input type="checkbox" data-everyone` +
      `${this.everyone ? ' checked' : ''}> Show everyone in Home Assistant, including people ` +
      `who join later</label><div class="list">${rows}</div>`
    );
  },

  /** Returns one member's card: their status, phones and what can be done. */
  accountCard(a) {
    const name = a.name || a.email || a.phone || 'Member';
    const contact = [a.email, a.phone].filter(Boolean).join(' · ');
    let status = '<span class="chip">Active</span>';
    if (a.role === 'admin') status = '<span class="chip">Administrator</span>';
    else if (a.status === 'pending') status = '<span class="chip">Invitation sent</span>';
    else if (a.status === 'revoked') status = '<span class="chip bad">Removed</span>';
    else if (!a.confirmed) status = '<span class="chip">Waiting for their code</span>';
    const phones = a.phones
      .filter((p) => p.status !== 'revoked')
      .map((p) => `${p.platform === 'ios' ? 'iPhone' : 'Android'} · seen ${ago(p.seen * 1000)}`)
      .join(', ');
    const actions = [];
    // Someone without a name yet (no profile from their phone) can't be shown in Home Assistant.
    if (a.status === 'active' && a.name && !this.everyone) {
      actions.push(
        `<label class="sub"><input type="checkbox" data-show="${a.id}"` +
          `${a.shown ? ' checked' : ''}> Show in Home Assistant</label>`,
      );
    }
    if (a.status === 'pending') {
      actions.push(`<button class="act" data-resend="${a.id}">Resend invitation</button>`);
    }
    if (a.role !== 'admin' && a.status !== 'revoked') {
      actions.push(`<button class="act danger" data-revoke="${a.id}">Remove</button>`);
    }
    return (
      `<div class="card"><div class="row"><div><div class="name">${esc(name)} ${status}</div>` +
      `<div class="sub">${esc(contact)}${phones ? ' · ' + esc(phones) : ''}</div></div>` +
      `<div class="row">${actions.join('')}</div></div></div>`
    );
  },

  /** Fetches everyone in the household, then redraws. */
  async loadAccounts() {
    try {
      const result = await this.ws('narahem/accounts');
      this.accounts = result.accounts;
      this.everyone = Boolean(result.everyone);
    } catch (error) {
      this.accounts = [];
      this.message = error.message;
    }
    this.render();
  },
};

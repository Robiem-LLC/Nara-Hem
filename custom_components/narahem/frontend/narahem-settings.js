// The Settings tab: email, text messages, storage and retention, and push notifications.

import { ago, esc } from './narahem-util.js';

/** The page's settings methods, added to the page in narahem-panel.js. */
export const settingsMethods = {
  /** Returns the Settings tab, or how to allow it. */
  settingsView() {
    if (!this.data.manage) {
      return (
        '<div class="card">To change email, text message and storage settings from here, open ' +
        "Nära Hem's <b>Admin settings → Home Assistant</b> and tick <b>Can manage members, " +
        'places and settings</b> on this key.</div>'
      );
    }
    if (!this.settings) {
      this.loadSettings();
      return '<div class="empty">Loading settings…</div>';
    }
    const { mail, texting, storage, push } = this.settings;
    return (
      `<div class="settings">${this.mailCard(mail)}${this.textCard(texting)}` +
      `${this.storageCard(storage)}${this.pushCard(push)}` +
      '<p class="sub">The administrator password, push setup and approving browsers stay in ' +
      "Nära Hem's own Admin settings.</p></div>"
    );
  },

  /** Returns the email card: how email stands and the mail server form. */
  mailCard(mail) {
    let status = '<span class="bad">Not set up. Invitations and codes can\'t be emailed.</span>';
    if (mail.configured) {
      status = mail.tested
        ? '<span class="ok">Working: the last test email was sent.</span>'
        : 'Saved, not tested yet. Send a test email.';
    }
    if (mail.pending) status += ` ${mail.pending} waiting to send.`;
    const field = (name, label, value = '', extra = '') =>
      `<label for="mail-${name}">${label}</label>` +
      `<input id="mail-${name}" name="${name}" value="${esc(value)}" ${extra}>`;
    const tls = mail.mode === 'tls';
    return (
      `<div class="card"><h3>Email</h3><p class="sub">${status}</p>` +
      '<form data-form="mail">' +
      field('sender', 'From address', mail.sender, 'type="email" required') +
      field('host', 'Mail server', mail.host, 'required placeholder="smtp.example.com"') +
      field('port', 'Port', mail.port || 587, 'type="number" min="1" max="65535" required') +
      '<label for="mail-mode">Security</label><select id="mail-mode" name="mode">' +
      `<option value="starttls"${tls ? '' : ' selected'}>STARTTLS (usually port 587)</option>` +
      `<option value="tls"${tls ? ' selected' : ''}>TLS (usually port 465)</option></select>` +
      field('username', 'Username', mail.username) +
      field(
        'password',
        'Password',
        '',
        `type="password" autocomplete="new-password"${
          mail.configured ? ' placeholder="Leave blank to keep the saved one"' : ''
        }`,
      ) +
      '<div class="row"><button class="act">Save</button>' +
      (mail.configured
        ? '<button type="button" class="act" data-setting="mail_test">Send a test email</button>'
        : '') +
      '</div></form></div>'
    );
  },

  /** Returns the text messages card: the Textbelt key, its credit and a test text. */
  textCard(t) {
    let status = 'Off. Invitations by phone number need text messages.';
    if (t.enabled) {
      status = `<span class="ok">On</span>, with ${esc(t.provider)} key ${esc(t.key_hint || '')}`;
      if (t.quota != null) status += ` · ${t.quota} texts left`;
    }
    if (t.error) status += ` <span class="bad">${esc(t.error)}</span>`;
    const fromServer = t.source === 'environment';
    const key = fromServer
      ? '<p class="sub">The key comes from the server\'s settings, so it can\'t be changed here.</p>'
      : '<label for="text-key">Textbelt key</label>' +
        '<input id="text-key" name="key" type="password" autocomplete="off" required ' +
        `placeholder="${t.enabled ? 'A new key replaces the saved one' : 'Paste your key'}">` +
        '<div class="row"><button class="act">Save key</button>' +
        (t.enabled
          ? '<button type="button" class="act" data-setting="texting_check">Check credit</button>' +
            '<button type="button" class="act danger" data-text-off>Turn off</button>'
          : '') +
        '</div>';
    const test = t.enabled
      ? '<form data-form="text-test"><label for="text-phone">Test number</label>' +
        '<input id="text-phone" name="phone" type="tel" required placeholder="+1 555 123 4567">' +
        '<div class="row"><button class="act">Send a test text</button></div>' +
        `<p class="sub"><label><input type="checkbox" data-text-links${
          t.links_allowed ? ' checked' : ''
        }> Textbelt has approved this server's address, so texts can name it plainly ` +
        `(${esc(t.texted_address)})</label></p></form>`
      : '';
    return (
      `<div class="card"><h3>Text messages</h3><p class="sub">${status}</p>` +
      `<form data-form="texting">${key}</form>${test}</div>`
    );
  },

  /** Returns the storage card: the space used and how long history is kept. */
  storageCard(st) {
    const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;
    const days = Array.from({ length: 14 }, (_, i) => i + 1)
      .map(
        (d) =>
          `<option value="${d}"${d === st.retention_days ? ' selected' : ''}>` +
          `${d} day${d === 1 ? '' : 's'}</option>`,
      )
      .join('');
    const cleaned = st.last_cleanup ? ` Last cleanup ${ago(st.last_cleanup * 1000)}.` : '';
    return (
      '<div class="card"><h3>Storage and history</h3>' +
      `<p class="sub">${st.records} encrypted records use ${mb(st.bytes)} of ` +
      `${mb(st.quota_bytes)}.${cleaned} Places and profiles are kept until they're changed.</p>` +
      '<form data-form="retention"><label for="retention">Keep locations and trips for</label>' +
      `<select id="retention" name="days">${days}</select>` +
      '<div class="row"><button class="act">Save</button></div></form></div>'
    );
  },

  /** Returns the push notifications card: the relays, how many phones get them, and a test. */
  pushCard(push) {
    const relays = push.relays
      .map(
        (r) =>
          `${esc(r.name)}: ${
            r.registered
              ? '<span class="ok">connected</span>'
              : `<span class="bad">not connected</span>${
                  r.last_error ? ' (' + esc(r.last_error) + ')' : ''
                }`
          }`,
      )
      .join(' · ');
    const working = push.relays.every((r) => r.registered) && push.registered > 0;
    return (
      '<div class="card"><h3>Push notifications</h3>' +
      `<p class="sub">${
        working ? '<span class="ok">Working.</span> ' : ''
      }${relays || 'No push relays set up.'}</p>` +
      `<p class="sub">${push.registered} of ${push.devices} phones and browsers can get ` +
      'notifications.</p><div class="row"><button class="act" data-setting="push_test">' +
      'Send a test notification to my phones</button></div></div>'
    );
  },

  /** Fetches the settings, then redraws. */
  async loadSettings() {
    try {
      this.settings = await this.ws('narahem/settings');
    } catch (error) {
      this.settings = null;
      this.message = error.message;
      this.view.tab = 'map';
    }
    this.render();
  },

  /** Changes or tests a setting, then shows the server's answer and the settings again. */
  async setting(action, payload, done) {
    this.message = 'Working…';
    this.render();
    try {
      const result = await this.ws('narahem/change_setting', { action, payload });
      this.message = done(result);
    } catch (error) {
      this.message = error.message;
    }
    this.settings = null;
    this.render();
  },

  /** Handles the Places tab's buttons. Returns true if the click was one of them. */
  /** Handles the Settings tab's buttons. Returns true if the click was one of them. */
  settingClick(event) {
    const target = event.target.closest('[data-setting],[data-text-off]');
    if (!target) return false;
    const action = target.dataset.setting;
    if (action === 'mail_test') {
      this.setting(action, {}, () => "Test email sent to the administrator's address.");
    } else if (action === 'texting_check') {
      this.setting(action, {}, () => 'Checked with Textbelt.');
    } else if (action === 'push_test') {
      this.setting(action, {}, (r) =>
        r.sent
          ? `Test notification sent to ${r.sent} of your phones.`
          : 'No phone of yours can get notifications yet.',
      );
    } else if ('textOff' in target.dataset) {
      if (!confirm('Turn off text messages? Invitations by phone number stop working.')) {
        return true;
      }
      this.setting('texting', { key: '' }, () => 'Text messages are off.');
    }
    return true;
  },
};

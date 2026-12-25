# Nära Hem (dev)

Test builds of the Nära Hem server from the dev branch, for trying changes before they're
released. It works like the **Nära Hem** add-on, with its own household: use that one for your
everyday household.

- **Rebuild** on the Info tab fetches the newest dev build. Home Assistant only offers an update
  when the version changes, which happens with releases.
- A dev build's database can't go back to an older version. Keep a backup if you want to return
  to a release.
- Both add-ons use port 8080. To run both, change one's port on its Configuration tab.

Setting up is the same as the Nära Hem add-on:

1. Set **Public address** on the Configuration tab to the `https://` address your phones will
   use. Your reverse proxy or tunnel must forward it to this add-on's port. Don't open the port
   to the internet directly.
2. Start the add-on and copy the first-run setup token from the Log tab.
3. Open the public address in a browser and finish setting up the household, including email
   in Admin settings: phones join with an emailed code.
4. In Nära Hem's Admin settings → Home Assistant, make a key. Home Assistant shows **Nära Hem
   discovered**; enter the key there.

Full instructions: https://github.com/Robiem-LLC/Nara-Hem/blob/dev/docs/home-assistant.md

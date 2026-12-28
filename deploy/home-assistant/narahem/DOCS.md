# Nära Hem

Runs your household's Nära Hem server inside Home Assistant. Your household's phones and
browsers connect to it through your own `https://` address, and the Nära Hem integration shows
the members you choose in Home Assistant.

1. Set **Public address** on the Configuration tab to the `https://` address your phones will
   use. Your reverse proxy or tunnel must forward it to port 8080 on this machine. Don't open
   port 8080 to the internet directly.
2. Start the add-on and copy the first-run setup token from the Log tab.
3. Open the public address in a browser and finish setting up the household, including email
   in Admin settings: phones join with an emailed code.
4. Install the Nära Hem integration: in **Settings → Marketplace**, search for **Nära Hem**,
   choose **Download**, then restart Home Assistant. The add-on runs the server; the integration
   is what shows the household in Home Assistant.
5. In Nära Hem's Admin settings → Home Assistant, make a key. Home Assistant shows **Nära Hem
   discovered**; enter the key there.

Full instructions: https://github.com/Robiem-LLC/Nara-Hem/blob/main/docs/home-assistant.md

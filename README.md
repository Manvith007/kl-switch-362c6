# Switch

One-press auto-login for **KL University** campus Wi-Fi.

Throw the switch. Switch signs you into the Sophos captive portal at `captiveportal.kluniversity.in:8090` and keeps the session alive so you are not dumped back to the sign-in page every few minutes.

## Live

Use it on a device that is already on KL campus Wi-Fi.

## How to use

1. Open the app.
2. Enter your university ID and password once.
3. Press the big power button.
4. Leave the tab open. Switch re-authenticates every 40 seconds.

Press the button again to **sign out** of the portal.

## Privacy

- Credentials are stored only in **this browser’s local storage**.
- They are sent only to the university portal (`login.xml` on port 8090).
- Nothing is uploaded to a server, analytics tool, or third party.
- Use it on a device you trust.

## Run locally

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

Deploy the folder to Vercel, Netlify, or GitHub Pages as a static site.

## Author

**Manvith Chowdary**

- [GitHub](https://github.com/Manvith007/kl-switch)
- [LinkedIn](https://www.linkedin.com/in/manvith-marupudi/)

Made with ♥ for KL University students.

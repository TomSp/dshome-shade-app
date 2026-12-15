# Security Policy

## Supported versions

Security fixes are made for the latest stable Android release of ds Home Shade. Upgrade to the latest version available through your distribution channel before checking whether an issue still occurs. Reports about older releases are welcome. Include the affected version and mention if you could check a newer one. [GitHub releases](https://github.com/TomSp/dshome-shade-app/releases)

## Reporting a vulnerability

Report suspected vulnerabilities privately. If the repository displays **Report a vulnerability**, submit your report through GitHub. Otherwise, email the maintainer using the address under **Verantwortlicher und Kontakt** in the [privacy policy](docs/datenschutz.html). Keep vulnerability details out of public issues, pull requests, and comments. [GitHub security advisories](https://github.com/TomSp/dshome-shade-app/security/advisories)

Include the following information when available.

- The app version from **Settings**, whether you used **ds Home Shade** or **ds Home Shade Test**, and the Android version.
- The digitalSTROM Server (DSS) firmware version if the issue involves the server connection.
- The affected feature, what you observed, and the potential impact, such as exposure of an application token or unauthorized shade commands.
- The steps that led to the issue and any relevant logs or screenshots. Replace DSS addresses, room and device names, and device identifiers with synthetic values. Remove passwords, application and session tokens, and signing credentials.

This policy covers the Android app, including its handling of DSS certificates, sign-in, and stored application tokens, as well as this repository’s build and release tooling. If the issue is in digitalSTROM Server firmware or its API, report it to digitalSTROM. If you are unsure where the issue originates, describe what you observed in the app and submit it privately here.

Please coordinate with the maintainer before publishing details so affected users have time to update when a fix is available.

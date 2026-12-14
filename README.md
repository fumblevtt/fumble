<p align="center">
  <img src="packages/client/public/favicon.svg" alt="" width="72" height="72">
</p>

<h1 align="center">FumbleVTT</h1>

> [!NOTE]
> This project was developed with AI coding assistants under human direction. Every change was
> reviewed and tested by the maintainer before release. It still comes without warranty; see
> [License](#license).

<p align="center">
  A self-hosted virtual tabletop for your group. Scenes, characters, dice and notes in one room, in the browser.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="packages/client/src/assets/welcome/board-dark.webp">
    <img src="packages/client/src/assets/welcome/board-light.webp" alt="A battle map with tokens, live cursors and dice rolls in the chat">
  </picture>
</p>

## Features

- **Shared board.** Draw maps and place tokens on a hand-drawn whiteboard. Everyone in the room sees
  changes, cursors and pings live.
- **Secrets stay secret.** Every scene has three layers: Background, GM and Token. Players never
  receive anything on the GM layer. The server filters what each player gets, so it isn't just
  hidden in their browser.
- **Tokens.** Keep a room-wide library of token portraits with crops and rings, in folders. Drag
  them onto any scene. Editing a portrait updates it on every scene. Each player has their own token
  made from their name and avatar.
- **Characters.** Players keep their character sheets in folders. Sheets come from modules for your
  game system and can be exported and imported as JSON.
- **Dice and chat.** Roll with `/r 2d6+1` in the chat or build a pool in the dice tray. The server
  rolls the dice. Whispered rolls are seen only by the roller and the gamemasters.
- **Notes.** Markdown notes with live preview, `[[wiki links]]`, backlinks and image attachments.
- **Audio.** Upload music and ambience, play it for everyone or attach it to a scene.
- **No accounts for players.** Players join with an invite link and pick their character. Nothing to
  install, no account needed.
- **Roles and permissions.** Gamemaster, Assistant, Player and Viewer. Choose per room what each role
  may do.
- **Light and dark theme**, in English and German.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="packages/client/src/assets/welcome/lobby-dark.webp">
        <img src="packages/client/src/assets/welcome/lobby-light.webp" alt="The lobby with campaign cover images and the next session date">
      </picture>
      <p align="center"><sub>The lobby: your campaigns and the next session date</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="packages/client/src/assets/welcome/join-dark.webp">
        <img src="packages/client/src/assets/welcome/join-light.webp" alt="The invite page, where players pick their character">
      </picture>
      <p align="center"><sub>The invite page: players pick a character and join</sub></p>
    </td>
  </tr>
</table>

## How it works

1. **Prepare the scenes.** Draw maps ahead of time, keep secrets on the GM layer and set the date of
   the next session for the lobby.
2. **Turn on modules.** Install character sheets for your system from a GitHub link and turn them
   on per room.
3. **Send the invite.** Players open the link, pick their character and join.
4. **Play.** Reveal the map, move tokens, ping a spot, roll in the chat.

## Running your own server

FumbleVTT is a single server that you host yourself, for example on a home server or a small VPS.
All data is stored in one folder.

### Docker Compose (recommended)

The included setup runs FumbleVTT behind [Caddy](https://caddyserver.com) for HTTPS. Browsers only
allow some features, such as copying to the clipboard, on HTTPS pages.

```sh
git clone https://github.com/fumblevtt/fumble.git
cd fumble
echo "FUMBLEVTT_HOST=192.168.0.10" > .env   # the address players open
docker compose up -d --build
```

Then open `https://<FUMBLEVTT_HOST>`:

- **IP address in your local network:** Caddy issues its own certificate, so browsers show a warning
  on the first visit.
- **Public domain:** remove `tls internal` from the [Caddyfile](Caddyfile) to get a certificate from
  Let's Encrypt.

### Docker without Compose

```sh
docker build -t fumblevtt .
docker run -d -p 30000:30000 -v fumblevtt-data:/data fumblevtt
```

FumbleVTT is then available on port `30000`. Put a reverse proxy with HTTPS in front of it if
players connect from outside your network.

### Standalone executable

You can also build a single executable that needs no runtime or other dependencies; see
[Building the executable](CONTRIBUTING.md#building-the-executable). It runs without any
configuration: it listens on port `30000` and stores its data in a `data/` folder next to the
executable.

### First start

While there is no administrator, the server prints a **setup code** in its log on every start.
For Docker Compose, run `docker compose logs fumblevtt` to see it. Open `/setup` and enter the code
to create the administrator account. Alternatively, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create
the administrator automatically.

## Configuration

Configure FumbleVTT with environment variables or a `.env` file in its working directory. With
Docker Compose, use the `.env` next to `compose.yaml`. Every setting is optional.

| Variable                                              | Description                                                                                                                 |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                                | Port to listen on. Default: `30000`.                                                                                        |
| `STORAGE_ROOT`                                        | Folder for the database, uploads and secrets. Default: `data/` next to the executable, `/data` in Docker.                   |
| `PUBLIC_URL`                                          | The address players open, e.g. `https://vtt.example.com`. Required for sign-in providers.                                   |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                       | Create the first administrator on start instead of using the setup code.                                                    |
| `SIGNUP_ENABLED`                                      | `true` lets people create accounts themselves. Default: off. Players never need an account.                                 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`            | Sign in with Google.                                                                                                        |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`            | Sign in with GitHub.                                                                                                        |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`      | Sign in with Microsoft. `MICROSOFT_TENANT` selects the tenant (default: `common`).                                          |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Sign in with any OpenID Connect provider (Authelia, Keycloak, authentik, …). `OIDC_NAME` is the button label.               |
| `*_JWT_SECRET`                                        | Token secrets. If you don't set them, they are generated on the first start and saved in `secrets.json` in the data folder. |

For each sign-in provider, register `<PUBLIC_URL>/api/auth/oauth/<google|github|microsoft|oidc>/callback`
as the redirect URI. [packages/server/.env.example](packages/server/.env.example) describes every
option.

## Roles

| Role       | Can                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------- |
| Gamemaster | Do everything, including managing users and room settings.                               |
| Assistant  | Do everything except managing gamemasters and server settings.                           |
| Player     | Draw and edit their own elements, move their own tokens, keep characters, chat and roll. |
| Viewer     | Only view what they are allowed to see.                                                  |

Gamemasters can change what Players and Viewers may do in each room under **Room management → Permissions**.

## Modules

Modules add character sheets for a game system: their layout, their rolls and how those rolls look
in the chat. Gamemasters install them from a GitHub link when creating a room, or later under
**Room management → Modules**. If you remove a module, its characters are kept and open again when you
reinstall it.

> [!WARNING]
> **Only install modules you trust.** A module's code runs in the browser of everyone in the room.

To write your own module, see the [module SDK](packages/sdk/README.md).

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up
a development environment and how the code is organized.

## License

[MIT](LICENSE). Third-party assets are listed in [NOTICE.md](packages/client/NOTICE.md).

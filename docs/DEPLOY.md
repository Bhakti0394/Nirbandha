# Deploy Nirbandha

This document describes two supported ways to run Nirbandha:

1. A Node server with a persistent disk, using the built-in SQLite file.
2. A Node server (or any host) with MongoDB Atlas, using `MONGODB_URI`.

No deployment is included in this branch. These are the steps a host needs.

## What the app needs

- Node.js 22 or newer.
- One database: the local SQLite file, or MongoDB Atlas.
- A public HTTPS address. Camera (Hand and Eye modes) and the microphone (voice) need a secure
  context. `localhost` also counts as secure.
- Optional keys: `GEMINI_API_KEY` (AI text), `RESEND_API_KEY` and `EMAIL_FROM` (email).

Sessions, accounts, profiles, jobs, questions and answers all live in the database. The build has no
server-side memory that must survive a restart, but the database file must.

## Build note: the default target is Cloudflare

`npm run build` uses Nitro's default preset `cloudflare-module` (see `.output/nitro.json`). That
target has **no persistent disk**, so the SQLite file would not survive. For SQLite, build with the
Node server preset:

```bash
NITRO_PRESET=node-server npm run build
```

The output is in `.output/`. Start it with:

```bash
node .output/server/index.mjs
```

The server reads `PORT` (default 3000) and `HOST`. Set `HOST=0.0.0.0` inside a container.

On Windows PowerShell, set the variable first:

```powershell
$env:NITRO_PRESET = "node-server"
npm run build
```

## Option 1: Node server with SQLite

1. Build with the Node server preset (above).
2. Give the process a directory that survives a deploy, for example `/var/data`.
3. Set `ABLEO_AUTH_DB=/var/data/ableo-auth.sqlite`.
4. Start `node .output/server/index.mjs` behind a reverse proxy that ends HTTPS.
5. Keep one process. SQLite with `better-sqlite3` is not safe across several writers or hosts.

Without `ABLEO_AUTH_DB` the file goes to `data/ableo-auth.sqlite` under the working directory. A
container without a mounted volume loses every account and job on restart.

Demo rows are added on first start unless `ABLEO_SEED_DEMO=false`. Set it to `false` for a real
deployment. To load the presentation data on purpose, run `npm run seed:demo` once. It uses the same
database: SQLite normally, MongoDB when `MONGODB_URI` is set.

## Option 2: MongoDB Atlas

1. Create an Atlas cluster and a database user.
2. Set `MONGODB_URI` to the connection string, for example
   `mongodb+srv://user:password@cluster0.example.mongodb.net/?retryWrites=true&w=majority`.
3. Optionally set `MONGODB_DB_NAME` (default `ableo`).
4. Build and start as above. Any host works, because the data is not on local disk.

`MONGO_URI` and `MONGODB_URL` also work as names for the same connection string. When
`MONGODB_URI` is set, the app does not use SQLite for new writes.

Seed the demo data with the same environment:

```bash
MONGODB_URI="..." npm run seed:demo
MONGODB_URI="..." npm run reset-demo
```

One caveat, checked in the code and not on a hosted cluster: publishing an answer uses a MongoDB
transaction. A standalone server without a replica set logs
`MongoDB publishAnswer transaction fallback` and writes the rows in sequence instead. Atlas is
always a replica set, so production uses the transaction.

## Environment variables

| Name                         | Needed            | Value and effect                                                                                     |
| ---------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------- |
| `NITRO_PRESET`               | For SQLite        | `node-server`. Without it the build targets Cloudflare and has no disk.                               |
| `ABLEO_AUTH_DB`              | For SQLite        | Path to the SQLite file, for example `/var/data/ableo-auth.sqlite`.                                   |
| `MONGODB_URI`                | For MongoDB       | Atlas connection string. Also read as `MONGO_URI` or `MONGODB_URL`.                                   |
| `MONGODB_DB_NAME`            | No                | Database name. Default `ableo`.                                                                       |
| `ABLEO_SEED_DEMO`            | No                | `false` stops the demo listings. Set it on a public site.                                            |
| `APP_URL`                    | Yes, in production | Public base URL, for example `https://jobs.example.com`. Used in email links and WebAuthn defaults.   |
| `ADMIN_EMAILS`               | Yes, to approve   | Comma-separated emails with admin rights. Without it nobody can approve an employer, so no job goes live. |
| `REQUIRE_EMAIL_VERIFICATION` | No                | `true` asks for a 6-digit code before sign-in. Set it with a working mail sender.                     |
| `RESEND_API_KEY`             | No                | Sends reset and verification mail. Without it mail is printed to the server log.                      |
| `EMAIL_FROM`                 | With Resend       | Verified sender, for example `Nirbandha <no-reply@example.com>`.                                     |
| `GEMINI_API_KEY`             | No                | Gemini 2.5 Flash for match text and briefings. Built-in rules run without it.                         |
| `TINYFISH_API_KEY`           | No                | Optional scanner key. The basic page scan works without it.                                           |
| `ALLOWED_HOSTS`              | With a proxy      | Extra host names, comma-separated. Needed when the public host differs from the request host.          |
| `WEBAUTHN_RP_ID`             | With a proxy      | Passkey relying-party ID, normally the bare domain, for example `jobs.example.com`.                   |
| `WEBAUTHN_ORIGIN`            | With a proxy      | Allowed origin, for example `https://jobs.example.com`.                                                |
| `PORT`                       | Sometimes         | Port for the Node server. Default 3000.                                                               |

Keep these values in the host's secret store. Do not commit a `.env` file; `.env` is ignored.

## Check the deployment

After the first start:

1. Open `/` and `/jobs`. Jobs must load with a `Sample listing` or `Posted by the employer` tag.
2. Open `/login` and register an account. This proves database writes work.
3. Set `ADMIN_EMAILS` to that account, sign in, open `/employer`, and approve a company.
4. Sign in as the employer and open `/employer/post`. Publish one job.
5. Open the job as a candidate and press **Ask the employer**. Answer it as the employer in
   `/employer/questions`. The Passport must change on the candidate page without a reload.
6. Restart the server and open the same job. The answer must still be there. If it is gone, the
   database is not persistent: check `ABLEO_AUTH_DB` and the mounted volume, or use MongoDB.
7. Open the site over HTTPS on a second device. Hand, Eye and voice need that secure context.

## Limits to state on a public site

- No audit with disabled users has been run. The project does not claim WCAG conformance.
- Hand and Eye modes have no accuracy benchmark. They depend on the camera, light and distance.
- The application page scan checks basic HTML only. It is not an accessibility audit.
- Demo accounts use a public password. Disable demo seeding and remove the demo accounts before a
  public launch.

## What was not verified

- No hosted deployment was made from this branch.
- The MongoDB path was checked against a local MongoDB server, not Atlas.
- The `node-server` preset build and start command are documented from the Nitro output; the SQLite
  and MongoDB e2e runs used the development server.

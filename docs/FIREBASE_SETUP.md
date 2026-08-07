# Firebase setup

Firebase does two jobs here and only two:

| | |
|---|---|
| **Auth** | proves who is uploading a bot or starting a challenge |
| **Firestore** | stores users, bots and match records, and pushes match board updates to browsers in real time |

It does **not** carry the game. Match packets go over the relay WebSocket at 10
per second; putting those in Firestore would cost about 1,500 writes per match
for no benefit. Firestore sees roughly four writes per match.

The arena runs without any of this — with no service account it falls back to an
in-memory store and treats every request as one local developer. Set Firebase up
when you want real accounts and data that survives a restart.

---

## 1. Create the project

1. Go to <https://console.firebase.google.com> and click **Add project**.
2. Name it, for example `ai-tank-arena`.
3. Google Analytics is not needed. Turn it off.

## 2. Turn on Authentication

1. In the left menu: **Build → Authentication → Get started**.
2. Under **Sign-in method**, enable **Google**. It is the least friction for a
   group of friends: no passwords to store, no email verification to build.
3. Set a support email when it asks.
4. Under **Settings → Authorized domains**, add the domain you will serve from.
   `localhost` is already there for development.

> Enable only the providers you actually want. Every enabled provider is another
> way into your arena.

## 3. Create the Firestore database

1. **Build → Firestore Database → Create database**.
2. Choose **production mode**. Not test mode — test mode leaves the database
   open to the whole internet for 30 days.
3. Pick the region closest to your VPS. This cannot be changed later.

## 4. Publish the security rules

The browser reads Firestore directly, so the rules are what stand between your
data and everyone else. The ones in this repo make everything **world readable
and nothing client writable** — all writes go through the backend, which uses
the Admin SDK and bypasses rules.

Copy the contents of [`web/firestore.rules`](../web/firestore.rules) into
**Firestore Database → Rules** and click **Publish**.

Because everything is public to read, **never put anything private in these
collections**: no email addresses, no bot source code, no tokens.

## 5. Create indexes

Firestore will ask for a composite index the first time you list one user's bots
newest-first. When it does, the error in the backend log contains a direct link
that creates it in one click. Two will be needed:

| Collection | Fields |
|---|---|
| `bots` | `ownerUid` ascending, `createdAt` descending |
| `matches` | `status` ascending, `createdAt` descending |

You can wait for the links rather than creating them by hand.

## 6. Get the backend credentials

1. **Project settings** (gear icon) **→ Service accounts**.
2. Click **Generate new private key**, then **Generate key**. A JSON file
   downloads.
3. Put it somewhere the backend can read it:

   ```bash
   mkdir -p web/backend/secrets
   mv ~/Downloads/ai-tank-arena-*.json web/backend/secrets/serviceAccount.json
   ```

   `web/backend/secrets/` is git-ignored.

**This file is a private key with full admin access to your project.** It ignores
the security rules entirely. Never commit it, never paste it into a chat, never
put it in the frontend. If it ever leaks, revoke it from the same console page
and generate a new one.

## 7. Point the backend at it

```bash
cd web/backend
cp .env.example .env
```

Then edit `.env` so it reads:

```
FIREBASE_SERVICE_ACCOUNT=secrets/serviceAccount.json
```

Check that it worked. From `web/backend`:

```bash
npm run check
```

You should see your project id instead of `not configured`, and both
`firestore` and `auth` reported as reachable — being configured is not the same
as working, so this actually calls both services.

## 8. Get the frontend config

This one is **not** a secret — it identifies your project to the browser, and
the security rules are what protect the data.

1. **Project settings → General → Your apps**.
2. Click the **web** icon (`</>`), register an app, skip Firebase Hosting.
3. Copy the `firebaseConfig` object it shows you.

It will be needed when the Vue frontend is built:

```js
const firebaseConfig = {
  apiKey: "...",
  authDomain: "ai-tank-arena.firebaseapp.com",
  projectId: "ai-tank-arena",
  appId: "..."
};
```

---

## How a request is authenticated

```
browser                                    backend
  |  sign in with Google (Firebase SDK)
  |  -> gets an ID token
  |
  |  Authorization: Bearer <token>  ------>  verifyIdToken(token)
  |                                          only Firebase can mint a valid one
  |                                       -> {uid, name, picture}
```

Only endpoints that change something require a token. Watching a match needs no
account at all, which keeps the relay simple.

## Cost

Comfortably inside the free tier at this scale. A match writes about four
documents; the free tier allows 20,000 writes a day, so roughly 5,000 matches
daily before it costs anything. Reads are what you would actually run out of
first, and only with a lot of people watching the board at once.

The thing that *would* cost real money is streaming game state through
Firestore. That is why the relay exists.

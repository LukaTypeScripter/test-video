# YouTube setup (one time, free)

The YouTube tools upload approved Shorts as **Private** and read your channel's numbers, through
Google's free official APIs. You sign in once in your own browser; the tools never see your
password. Nothing here costs money: no billing account is needed.

## 1. Create a Google Cloud project

1. Open https://console.cloud.google.com/ and sign in with the Google account that owns your
   YouTube channel.
2. Top bar: the project picker → **New project**. Name it, for example, `invisible-layer-uploader`.
   No billing account.

## 2. Turn on the two YouTube APIs

In the new project: **APIs & Services → Library**, then enable both:

- **YouTube Data API v3** (upload, thumbnails, video status)
- **YouTube Analytics API** (views and watch-through)

## 3. Set up the sign-in screen

**APIs & Services → OAuth consent screen** (Google also calls this the *Google Auth Platform*):

1. Audience: **External**. App name: anything, for example `Invisible Layer uploader`. Support
   email: yours.
2. Under **Audience → Test users**, add your own Google account.
3. Publishing status:
   - **Testing** works, but Google makes you sign in again every 7 days.
   - **In production** avoids that. Google shows "Google hasn't verified this app" when you sign in:
     it is your own app, so choose **Advanced → Go to … (unsafe)**. No review is needed for your own use.

## 4. Create the desktop client and save it

1. **APIs & Services → Credentials** (or **Clients**) → **Create credentials → OAuth client ID**.
2. Application type: **Desktop app**. Create.
3. **Download JSON** and save it as:

   `E:\engine-editor\.secrets\youtube\client_secret.json`

   The `.secrets` folder is git-ignored: it never goes into the repository. Do not paste the file's
   contents into chat.

## 5. Sign in

Tell Claude it is done, or run it yourself:

```
npm run youtube -- auth
```

Your browser opens Google's sign-in. Choose the channel's account and allow the three permissions:
upload videos, view your YouTube account, view YouTube Analytics reports. The tool then prints
the connected channel's name.

## 6. Optional

- **Custom thumbnails** need a phone-verified channel: https://www.youtube.com/verify. Without it
  YouTube refuses the cover image and you pick a frame in YouTube Studio instead.
- **Public uploads**: YouTube keeps every video uploaded by an unaudited API project Private. You
  make each one public in YouTube Studio, which is the intended human gate anyway. To lift the
  restriction, Google offers an audit:
  https://support.google.com/youtube/contact/yt_api_form

## What a title or description never says

The creator's rule (2026-12-14): never write that a video is generated from code, made by a program
or by AI. `npm run youtube -- check` and `upload` refuse an `upload.json` that says so.

## How a Short goes out

1. Claude makes the Short, renders it, runs QA, and writes `upload.json` (title, description,
   tags, cover) and `output/cover.jpg`.
2. You watch `output/final-vNNN.mp4`, read `upload.json`, look at the cover, and say "approve".
3. Claude records your approval in your words (`npm run approve`) and uploads it as Private
   (`npm run youtube -- upload <short>`).
4. You open the YouTube Studio link it prints and set the visibility to Public (or schedule it).
5. Weekly, Claude reads the numbers (`npm run youtube -- stats --record`) and plans the next Shorts
   from what people actually watched.

A video you uploaded by hand is linked with `npm run youtube -- link <short> <video link>`, so its
numbers are tracked too.

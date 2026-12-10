# GitHub setup

Repository presentation for the Nirbandha submission. Copy each field into GitHub.

## Repository name

`nirbandha`

Rename the current repository so the URLs in the README resolve:
**Settings → General → Repository name → nirbandha**.

## About box description

One sentence, 328 characters:

> Nirbandha is a job platform for disabled job seekers. Every job carries an Accessibility Passport: met, not met or unknown, with a source and a date. Ask the employer, apply with the accommodation you need, and run the whole site hands-free with a hand, eye gaze or voice. Work, without barriers.

## Topics

```
accessibility
assistive-technology
job-board
disability-inclusion
react
typescript
tanstack-start
vite
tailwindcss
screen-reader
wcag
hackathon
```

## Social preview

Use `docs/social-preview.png` (1280 × 640). It is a local render of `docs/social-preview.svg` (the
banner laid out at 1280 × 640) made with headless Chrome, so it contains no external or copyrighted
assets.

Upload it at **Settings → General → Social preview → Edit → Upload an image**.

Text to paste in the repositories list if GitHub asks for a description: use the About box text
above.

To regenerate the PNG after you edit the banner:

```bash
chrome --headless --disable-gpu --hide-scrollbars \
  --window-size=1280,640 \
  --screenshot="$PWD/docs/social-preview.png" \
  "file://$PWD/docs/social-preview.svg"
```

On Windows, use the full path to `chrome.exe` and an absolute `file:///C:/...` URL for the SVG. Chrome
needs the absolute output path too.

## Suggested release note

> Nirbandha 1.0 — Work, without barriers. Hands-free control with a hand, eye gaze or voice, an
> Accessibility Passport on every job, public employer answers, candidate confirmations and an
> accessible application flow.

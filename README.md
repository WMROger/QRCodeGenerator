# QR Studio

A free QR code generator that runs entirely in the browser. Nothing you type is sent anywhere.

**Live demo:** https://qr-code-generator-seven-phi.vercel.app/

## Features

- **Five content types:** website links, plain text, Wi-Fi logins, emails (with subject and message), and phone numbers
- **Live preview:** the code updates as you type
- **Styles:** square, rounded, or dot modules, with matching corner markers
- **Colors:** five presets or any custom code and background color, with a warning when the contrast is too low to scan reliably
- **Error correction and quiet zone** settings for print use
- **Export** as PNG (512, 1024 or 2048 px), as SVG for print, or copy the image straight to the clipboard
- Works on phones, tablets and desktops, and with a keyboard (arrow keys switch tabs)

## Tech

Plain HTML, CSS and JavaScript, with no build step. QR encoding uses
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT license),
stored in `vendor/`. Each style is built as a single SVG path, and the same path draws both the canvas
preview and the SVG download, so they always match.

## Run locally

Open `index.html` in a browser, or serve the folder:

```
npx serve .
```

# anci

A phone remote control for [Claude Code](https://claude.ai/code). Run Claude Code on your computer and control it from your phone or tablet over your local network.

## How it works

`anci` runs a lightweight WebSocket server that bridges your browser to the Claude Agent SDK. Open the web UI on your phone, type a prompt, and Claude Code runs it in the working directory you choose on your machine.

## Setup

```bash
npm install
npm run build
```

## Running

```bash
npm start
```

Or for development with auto-reload:

```bash
npm run dev
```

On startup the server prints a QR code. Scan it with your phone to open the web UI.

## Configuration

Copy `.env.example` to `.env` and edit as needed:

```bash
cp .env.example .env
```

| Variable      | Default          | Description                                        |
|---------------|------------------|----------------------------------------------------|
| `PORT`        | `3000`           | Port to listen on                                  |
| `CLAUDE_CWD`  | current directory | Working directory Claude Code operates in         |

## Requirements

- Node.js 18+
- Claude Code installed and authenticated (`claude` CLI available in PATH)

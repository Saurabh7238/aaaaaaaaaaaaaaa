# Puzzle Rooms (2 people) + Countdown + Video Call

A ready-to-run website where **two people** (from different places) can join a **room**, solve each other’s **puzzles**, submit **answers**, see a synced **countdown**, **reset** the puzzle, and use a built-in **video call**.

## Requirements

- Node.js 18+ (recommended)

## Run locally

1. Install dependencies:

```bash
npm install
```

2. Start the server:

```bash
npm start
```

3. Open in a browser:

- `http://localhost:3000`

## How to use

1. Run `npm start` and open **http://localhost:3000** in your browser.
2. **Create a room**: click **Create Room** (generates a room ID and shareable link).
3. **Join from another device**: open the same link, or enter the Room ID and click **Join**.
- **Start a puzzle** (person 1): Fill Question, Answer, Seconds → click **Start Puzzle**
- **Answer** (person 2): Type answer and click **Send**
  - Both sides see whether it’s correct
- **Reset**: click **Reset** to clear the puzzle for both.
- **Video call**: Both **Start Camera** → either **Call** → **Hang Up** to end

## Notes / limits

- Each room supports **max 2 people**.
- Room state is **in-memory** (restarting the server clears rooms).
- WebRTC video uses a public Google STUN server. If you try across strict networks/NATs, you may need a TURN server.


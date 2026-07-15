# Flicker — Escape the Room

**A fast, tense, dash-and-search escape room built for Reddit — find the right object before your light runs out, before your hearts run out, before your rivals do.**

Built with [Phaser 3](https://phaser.io/) on [Reddit's Devvit platform](https://developers.reddit.com/), Flicker turns a subreddit post into a tiny, replayable escape room. You wake up in a dark room lit only by the glow around you. Somewhere among a dozen ordinary objects — a locker, a mailbox, a vending machine, a server rack — is a hidden key. Dash into the right one and the door unlocks. Dash into the wrong one and the room resets around you. Read the clues scattered through the room, trust your memory, and get out fast — the clock (and the leaderboard) is always running.

---

## How to Play

- **Move** with `WASD` / Arrow Keys, or the on-screen joystick on mobile.
- **Dash** with `SPACE` (or the dash button on mobile) into any object to search it.
  - Dash into the object secretly holding the key → it unlocks and the **Door** opens.
  - Dash into the **wrong** object → you lose a heart and the room **resets** with a new layout.
  - Run out of hearts → **Game Over**.
- **Hint boxes** are scattered around the room. Search them for cryptic, riddle-style clues about what the key holder actually *is* — never *where* it is. Reading is optional; remembering is the game.
- **Reach the Door** once you've found the key to escape and bank your time.
- Every run is timed to the millisecond, and your best time is what gets you onto the leaderboard.

### Three Ways to Play

| Mode | What it is |
|---|---|
| **Freestyle** | Fully random room every run. No lock, no pressure — just pure practice and speed-running. Per-post leaderboard. |
| **Daily Challenge** | One procedurally-generated maze per UTC day, seeded purely from the date — **everyone on Reddit sees the exact same room on the same day.** One attempt per player per day. Global leaderboard shared across every post running the game. Resets automatically at UTC midnight. |
| **Maze** | Pick from 5 hand-authored walled layouts and navigate corridors instead of an open room — same dash-and-search core, spatial-memory twist. Independent per-post leaderboard. |

A wrong dash in Daily Challenge doesn't end your one shot for the day — it re-rolls you into the *next* procedurally generated iteration of that day's maze (deterministic and identical for every player who reaches it), so a mistake costs you time, not your only attempt.

---

## Features

- **20+ interactable object types** (generator, mailbox, bookshelf, barrel, locker, computer, statue, vending machine, workbench, server rack, and more), each with its own hand-written set of five riddle-style clues — so no two hint boxes ever feel copy-pasted.
- **Fog of war & a flickering light radius** around the player — the room is never fully visible, which is where the name comes from.
- **A physics-flavored dash** with a real ease-in → hold → ease-out speed curve, a short grace window on hit detection, and trailing smoke/ghost VFX, all built directly on Phaser's game loop and graphics API.
- **Adaptive difficulty** that quietly ramps *per player, per mode* the more you win: fewer active hints, a tighter light radius, and a shrinking par time — so Freestyle and Maze keep getting harder for players who keep coming back, without ever punishing a loss.
- **Global daily leaderboards + per-post leaderboards**, backed by Redis sorted sets, with live rank lookups and only-keep-your-best-time scoring.
- **"Share Victory" → posts your escape time straight to the subreddit as a comment**, server-verified against your actual stored leaderboard time (never client-supplied), so bragging in the comments is provably legit.
- **Full retro/pixel presentation**: a custom pixel font, CRT-style scanline/vignette overlay, a hand-rolled chiptune music manager, and a full SFX layer.
- **Built mobile-first**: on-screen joystick + dash button, resize-aware layouts across every scene, no keyboard required.

---

## How It Is Built

Flicker is a [Devvit](https://developers.reddit.com/docs) web app: a [Phaser 3](https://phaser.io/) game client served inside a Reddit post, talking to a [Hono](https://hono.dev/)-based server running on Devvit's Node runtime, with [Redis](https://developers.reddit.com/docs) as the only datastore.

```
src/
├── client/
│   ├── scenes/        HomeScene, GameScene, MazeSelectScene, LeaderboardScene
│   ├── objects/        Player, Box, Door, Key, InteractableObject
│   ├── managers/        KeyManager, HintBoxManager, DifficultyManager,
│   │                    FogOfWar, TouchControls, ObjectPlacer
│   ├── generation/      DailyMazeGenerator — deterministic, seeded procedural mazes
│   ├── data/            Maps, MazeMaps, Clues (hand-authored hint text)
│   ├── theme/            RetroTheme, MusicManager, SfxManager (pixel font + chiptune audio)
│   ├── ui/               ClueBanner, CluePopup, HintModal, HPBar, MenuChrome, RetroOverlay
│   └── net/              leaderboard.ts — typed client for the API below
├── server/
│   ├── index.ts          Hono app wired into Devvit's server runtime
│   └── routes/
│       └── api.ts        /api/init, /api/daily-map, /api/leaderboard,
│                          /api/leaderboard/submit, /api/leaderboard/share
└── shared/
    └── api.ts             Shared request/response types between client & server
```

**Why the daily map has zero server state:** the Daily Challenge maze is derived by hashing the UTC date string straight into a seeded generator on the client (`DailyMazeGenerator.ts`) — there's no Redis-backed shuffle bag to drift out of sync. The same UTC date always produces the same maze, for every player, every time, forever; the only server-side state is a per-player "have they already played today" flag with a 2-day TTL.

**Why scores can't be spoofed:** `/api/leaderboard/submit` enforces a minimum plausible completion time server-side, and `/api/leaderboard/share` never trusts a client-supplied time at all — it re-reads the player's own stored score from Redis before posting a comment, so a share can never claim a faster time than what's actually on the board.

---

## Why It Is a Hook

- **A reason to come back every day**: Daily Challenge is a brand-new, globally-shared room every 24 hours, with exactly one attempt — miss it and there's a countdown to the next one.
- **A streak that quietly raises the stakes**: the more you win Freestyle/Maze, the less help you get and the tighter your target time gets, up to 4 tiers — so returning players are chasing something better, not just replaying the same room.
- **Community bragging built into Reddit itself**: escaping the Daily Challenge lets you post your time straight into the post's comment section, turning the comment thread into a leaderboard of its own and a place for the subreddit to razz each other over seconds.
- **Three genuinely different modes** (open-room Freestyle, walled Maze, seeded Daily) built on the same core loop, so there's always a different way to come back and play.

---

## Tech Stack

- [Phaser 3](https://phaser.io/) — rendering, physics-flavored movement, particles, scene management
- [Devvit](https://developers.reddit.com/docs) (`@devvit/web`) — Reddit's developer platform: hosting, context, Reddit API access
- [Hono](https://hono.dev/) — lightweight server framework for the API layer
- Redis (via Devvit) — leaderboards (sorted sets), daily-attempt tracking
- TypeScript end-to-end, client and server

---

## Running It Yourself

This project runs on Reddit's Devvit platform. With the [Devvit CLI](https://developers.reddit.com/docs) installed and authenticated:

```bash
devvit playtest <your-test-subreddit>
```

This uploads the app and starts a live playtest post in your chosen subreddit — the client hot-reloads as you edit.

---

## Built For

[Reddit's Games with a Hook Hackathon](https://redditgameswithahook.devpost.com/) — built and significantly extended during the hackathon submission period.# Flicker_Reddit_Game

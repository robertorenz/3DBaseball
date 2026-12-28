# Full Count

A 3D baseball game for the browser: play the computer, a friend online, or two players on one screen. Pitch, hit, bunt, steal, field and run the bases.

**[Play it in your browser](https://robertorenz.github.io/3DBaseball/)**

![Title screen](docs/title.jpg)

| Hitting | Pitching |
| --- | --- |
| ![Hitting](docs/hitting.jpg) | ![Pitching](docs/pitching.jpg) |

| Bunting | Stealing |
| --- | --- |
| ![Bunting](docs/bunting.jpg) | ![Stealing](docs/stealing.jpg) |

## Run it on your own computer

You need [Node.js](https://nodejs.org). There is nothing to install or build.

- **Windows:** double-click `play.bat`
- **Any system:** run `npm start`, then open http://localhost:5178

## Controls

| | Mouse | Keyboard |
| --- | --- | --- |
| Hitting | Move the target, click just before the ball arrives. Right click for a power swing | Arrows, Space, Shift + Space |
| Bunting | Middle click or the Bunt button, then keep the target on the ball | B |
| Stealing | The Steal button, before the pitch | E before the pitch; press again to call it off |
| Base running | On-screen buttons | E sends runners, Q holds them |
| Pitching | Aim, hold the button, release in the green | 1 to 5 choose a pitch, arrows, hold and release Space, B for the bullpen |
| Fielding | On-screen base buttons | 1 2 3 4 throw to a base, W A S D move the fielder chasing the ball |
| Any time | Click to skip ahead after a play | Esc pauses |

Fielders and runners play on their own unless you step in. On a touch screen, drag to aim and use the round button.

Aim slightly under the ball to lift it. Swinging early pulls the ball; swinging late sends it the other way.

**Bunting:** no click is needed; the ball runs into the bat. Hold the target left or right of the ball to steer it. A foul bunt with two strikes is a strikeout.

**Stealing:** runners on first and second go if the base ahead is open; a runner on third goes only when alone. Fast runners make it about four times in five and slow ones are usually out. When the computer's runner breaks, let go of the pitch sooner to help your catcher.

## Play online

![The invite screen, with a link and a six-letter code](docs/online.jpg)

1. Choose **Online** on the title screen, then **Create game**.
2. Send your opponent the link, or read them the code to type under **Join game**.
3. They pick a team, and the game starts.

It works between any mix of computers and phones. Both players use the normal controls and see their own side of the field, so the pitch and its target stay secret. If the connection drops or somebody reloads the page, the game picks up at the start of the last pitch. If your opponent leaves for good, you can finish against the computer.

The two browsers connect directly to each other, so there is no game server to run and nothing to sign up for. As with any direct connection, each player's computer can see the other's internet address. Public message brokers (EMQX, HiveMQ and Mosquitto) introduce the two browsers, and what passes through them is encrypted with the game code. Some work, school and mobile networks block direct connections. To reach those players too, add a TURN server to `ICE` at the top of `src/link.js`.

### On your own network

To play without the internet, run the game on one computer and open it from another computer or phone on the same Wi-Fi:

- **Windows:** double-click `play-network.bat`
- **Any system:** run `npm run lan`

The window lists the address to open on the other device. If Windows asks, allow access on private networks. Then create and join a game as above.

## Two players on one screen

Choose **2 players** on the title screen. The hitter uses the mouse and the pitcher uses the keyboard, and you swap seats each half inning. The pitcher's choices stay off the screen:

| Pitcher | Keys |
| --- | --- |
| Pick a pitch | 1 to 5 |
| Aim | Hold W A S D while releasing (nothing held is the middle); add Shift to aim off the plate |
| Throw | Hold and release Space |
| Throw to a base, move a fielder | 1 2 3 4, W A S D |
| Bullpen | B |

## Players

![A team lined up, from a 5'7" infielder to a 6'6" first baseman](docs/players.jpg)

All 78 players have their own height, weight, build, face, eyes, hair and gear, and they look the same every game. They blink and look around, and road teams wear their own colors under the jersey. Size follows ability: power hitters are taller and heavier, fast runners are lean, and middle infielders are the smallest. Heights run from 5'7" to 6'7" and weights from 140 to 290 lb. Size is for looks only; the ratings decide how a player plays. The at-bat card and the bullpen show each player's height and weight.

## Options

Six teams, three difficulty levels (Rookie, Pro, All-Star), games of 3, 6 or 9 innings, and a choice of hitting or pitching first. Ties go to extra innings.

Not in the game yet: pickoff throws, pinch hitters and the infield fly rule.

## How it is put together

| File | Job |
| --- | --- |
| `src/config.js` | Field dimensions, teams, rosters, pitch types, difficulty |
| `src/physics.js` | Pitch paths and batted-ball flight (drag, lift, bounces, walls) |
| `src/duel.js` | What a swing or bunt does, plus the computer's pitching, hitting and managing |
| `src/play.js` | A ball in play or a steal: fielders, throws, outs, runners |
| `src/rules.js` | Count, outs, innings, score, player stats |
| `src/sculpt.js` | Sculpting kit: blends simple shapes like clay and turns them into triangles |
| `src/body.js` | The players' bodies, heads, gear and uniforms, fitted to each build. Eyes, lettering, seams and openings are drawn by the material, so they stay sharp up close |
| `src/figure.js` | Skeleton, poses and animation |
| `src/stadium.js` | Field, stands, crowd, scoreboard, sky |
| `src/main.js` | Game loop, input, cameras |
| `src/online.js` | Online games: invites, messages between players, leaving and coming back |
| `src/link.js` | The connection itself, direct or through the local server |
| `src/mirror.js` | Shows the fielding side a ball in play that the batting side is running |
| `server.mjs`, `relay.mjs` | Local web server, and the message passing for network games |
| `src/ui.js`, `src/audio.js` | Scoreboard, menus and modals; synthesized sound |

Online, each computer decides what its own player does. The pitcher's sends the pitch, and the batter's judges the swing and runs the ball in play, so lag never affects anyone's timing. The pitcher sees the ball travel slightly slower, which hides the wait for the batter's answer. Both keep the score and compare it before every pitch.

The first five files, `sculpt.js`, `mirror.js` and `link.js` have no graphics library in them, so whole games can be simulated quickly:

```
npm test                       # rules, physics, players, online play and full simulated games
npm run balance                # league averages, computer against computer
npm run balance -- 60 allstar  # choose the number of games and the level
```

Three.js 0.187 is included in `vendor/` under its MIT license. Fonts come from Google Fonts, with fallbacks when offline.

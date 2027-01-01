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

**At contact:** a solid hit holds the picture for 45 milliseconds with the ball on the bat, and the crack gets heavier the harder the ball is hit. Anything over 95 mph also zooms in. Bunts and foul tips do neither. If your system is set to reduce motion, the zoom and the camera fades are off.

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

![The Gulls lined up on the infield, from a 5'7" second baseman to a 6'6" first baseman](docs/players.jpg)

All 78 players have their own height, weight, build, face, hair and gear, and they look the same every game. Their bodies and faces are shaped from a model of real human anatomy. A cloth simulation drapes the uniforms, so they crease as a player bends. The pitch, the throw and the turn of the swing come from recordings of a real player.

Size follows ability: power hitters are taller and heavier, fast runners are lean, and middle infielders are the smallest. Heights run from 5'7" to 6'7" and weights from 140 to 290 lb. Size is for looks only; the ratings decide how a player plays. The at-bat card and the bullpen show each player's height and weight.

About 8,000 people sit in the stands. Some wear the home team's colors, and they stand up to cheer big plays.

The first visit downloads about 6 MB of player data, which can take a few seconds on a slow connection.

## The ballpark

![A fly ball on Rookie, with its path drawn from the bat to the landing spot](docs/flight.jpg)

The camera stays low for grounders, chases line drives, and keeps a fly ball and its landing spot in view together. On Rookie, the path of every fair fly ball is drawn once it leaves the bat. When you hit a home run, fireworks go up in your team's colors and the scoreboard pulses.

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
| `src/rig.js` | The skeleton: works out every joint from where the hips, hands and feet are |
| `src/moves.js` | Stances, the pitch, the swing, throwing and running |
| `src/figure.js` | One player: puts the body, uniform and gear together and plays the moves |
| `src/body.js`, `src/gear.js`, `src/paint.js` | How skin, uniforms, lettering, caps, gloves, catcher's gear and bats are drawn |
| `src/crowd.js` | The people in the stands |
| `src/feel.js` | The freeze and zoom at contact, and how the camera frames each kind of hit |
| `src/arc.js` | The flight path shown on Rookie |
| `src/scenery.js` | Trees, city, flags, floodlight glow and fireworks |
| `assets/players.bin`, `src/assets.js` | Bodies, faces and draped uniforms, and the code that loads them |
| `src/stadium.js` | Field, stands, scoreboard, sky |
| `src/main.js` | Game loop, input, cameras |
| `src/online.js` | Online games: invites, messages between players, leaving and coming back |
| `src/link.js` | The connection itself, direct or through the local server |
| `src/mirror.js` | Shows the fielding side a ball in play that the batting side is running |
| `server.mjs`, `relay.mjs` | Local web server, and the message passing for network games |
| `src/ui.js`, `src/audio.js` | Scoreboard, menus and modals; synthesized sound |
| `tools/` | Makes `assets/players.bin` (see below) |

Online, each computer decides what its own player does. The pitcher's sends the pitch, and the batter's judges the swing and runs the ball in play, so lag never affects anyone's timing. The pitcher sees the ball travel slightly slower, which hides the wait for the batter's answer. Both keep the score and compare it before every pitch.

The first five files, `mirror.js` and `link.js` have no graphics library in them, so whole games can be simulated quickly:

```
npm test                       # rules, physics, players, online play and full simulated games
npm run balance                # league averages, computer against computer
npm run balance -- 60 allstar  # choose the number of games and the level
```

The tests need Node.js 22.15 or later.

### Rebuilding the players

`assets/players.bin` is ready to use. Build it again only to change the bodies, faces, uniforms or crowd. Download the body data to a folder next to this one, then run the build:

```
git clone https://github.com/makehumancommunity/mpfb2 ../mpfb2
git -C ../mpfb2 checkout 30c159e4632ce72a6c0c6ec9650987cf432608cc
node tools/build.mjs ../mpfb2/src/mpfb/data
```

This took about a minute and a half on a desktop PC. Set the environment variable `KEEP` to an empty folder to save finished steps there; later builds then redo only what changed. Body types are in `tools/builds.mjs`, faces in `tools/faces.mjs` and the people in the stands in `tools/crowd.mjs`.

## Credits

- **Bodies and faces** are made from [MakeHuman](https://static.makehumancommunity.org/) data, released to the public domain (CC0) and taken from its [mpfb2](https://github.com/makehumancommunity/mpfb2) project.
- **Motion:** the data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217. The recordings (subject 124) come from Bruce Hahne's [BVH conversion](https://github.com/una-dinosauria/cmu-mocap), and `tools/mocap.mjs` turns them into poses.
- **[Three.js](https://threejs.org)** 0.187 is included in `vendor/` under its MIT license.
- **Fonts** come from Google Fonts, with fallbacks when offline.

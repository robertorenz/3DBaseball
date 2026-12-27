# Full Count

A 3D baseball game for the browser: you against the computer, or two players on one screen. Pitch, hit, bunt, steal, field and run the bases.

![Title screen](docs/title.jpg)

| Hitting | Pitching |
| --- | --- |
| ![Hitting](docs/hitting.jpg) | ![Pitching](docs/pitching.jpg) |

| Bunting | Stealing |
| --- | --- |
| ![Bunting](docs/bunting.jpg) | ![Stealing](docs/stealing.jpg) |

## Play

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

## Two players

Choose **2 players** on the title screen. The hitter uses the mouse and the pitcher uses the keyboard, and you swap seats each half inning. The pitcher's choices stay off the screen:

| Pitcher | Keys |
| --- | --- |
| Pick a pitch | 1 to 5 |
| Aim | Hold W A S D while releasing (nothing held is the middle); add Shift to aim off the plate |
| Throw | Hold and release Space |
| Throw to a base, move a fielder | 1 2 3 4, W A S D |
| Bullpen | B |

## Options

Six teams, three difficulty levels (Rookie, Pro, All-Star), games of 3, 6 or 9 innings, and a choice of hitting or pitching first. Ties go to extra innings.

Not in the game yet: pickoff throws, pinch hitters, the infield fly rule and online play.

## How it is put together

| File | Job |
| --- | --- |
| `src/config.js` | Field dimensions, teams, rosters, pitch types, difficulty |
| `src/physics.js` | Pitch paths and batted-ball flight (drag, lift, bounces, walls) |
| `src/duel.js` | What a swing or bunt does, plus the computer's pitching, hitting and managing |
| `src/play.js` | A ball in play or a steal: fielders, throws, outs, runners |
| `src/rules.js` | Count, outs, innings, score, player stats |
| `src/figure.js` | Player models and animation |
| `src/stadium.js` | Field, stands, crowd, scoreboard, sky |
| `src/main.js` | Game loop, input, cameras |
| `src/ui.js`, `src/audio.js` | Scoreboard, menus and modals; synthesized sound |

The first five files have no graphics in them, so whole games can be simulated quickly:

```
npm test                       # rules, physics and full simulated games
npm run balance                # league averages, computer against computer
npm run balance -- 60 allstar  # choose the number of games and the level
```

Three.js 0.187 is included in `vendor/` under its MIT license. Fonts come from Google Fonts, with fallbacks when offline.

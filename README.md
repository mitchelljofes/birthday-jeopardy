# Family Jeopardy

Started as Mitch's birthday game. Anyone in the family can make and host their own.

| Screen | Address | Who |
|---|---|---|
| Buzzer | https://mitchelljofes.github.io/birthday-jeopardy/ | The seven players, on phones |
| Main screen | https://mitchelljofes.github.io/birthday-jeopardy/tv.html | TV or shared laptop |
| Host | https://mitchelljofes.github.io/birthday-jeopardy/host.html | Whoever runs the game |
| Game builder | https://mitchelljofes.github.io/birthday-jeopardy/build.html | Anyone making a game |

The site is online and connected to the Firebase project **Bowen-Jeopardy**, so
phones anywhere can join.

## Make your own game

No code, GitHub account or setup needed.

**Easiest way:** open the game builder, choose **Copy the prompt**, and paste it
into Claude or another AI chat. It drafts the game with you; paste the finished
game back into the builder. The prompt is also in [`ai-prompt.txt`](ai-prompt.txt).

**Family survey:** before starting, the host can press **Add the survey**. Everyone answers
three questions on their phone, and up to five answers become a "Who said it?" category.
It needs answers from at least two people; nobody can score on their own.

A game can also have an optional **Double Jeopardy** round: a second board worth twice
as much, with two Daily Doubles. Add it at the bottom of the builder.

Or fill it in yourself:

1. Open the **game builder**. Add a game name, host name, color, up to six
   categories with up to five clues each, and a Final Jeopardy clue.
2. Multiple choice is optional. **Let an AI write the multiple choice** copies a
   request to paste into Claude or another AI chat; paste its reply back and check
   the options.
3. Open the **host** page, on any device. Your game is in the Jeopardy folder.

Games are saved to the site as you type. **Download game file** keeps a backup.

## 1. Firebase database (already set up)

These steps are only for connecting a different Firebase project.

1. Go to https://console.firebase.google.com and sign in with a Google account.
2. **Create a project**. Any name. You can turn Google Analytics off.
3. In the left menu open **Realtime Database** (under Build, or search for it) and
   choose **Create Database**. Pick the closest location and **locked mode**.
4. Open the database's **Rules** tab, replace everything with the contents of
   [`database.rules.json`](database.rules.json), and select **Publish**.
5. Open **Project settings** (gear icon), and under **Your apps** add a **Web** app
   (`</>`). Skip Firebase Hosting. Copy the `firebaseConfig = { ... }` block.
6. On GitHub, open `firebase-config.js`, select the pencil, and replace
   `export const firebaseConfig = null;` with `export const firebaseConfig = {` your
   values `};`. Commit the change.

Check that the block includes a `databaseURL` line. If it does not, copy the address
shown at the top of the Realtime Database page and add it.

Wait a minute or two, reload the site, and the orange bar should be gone.

## 2. Rehearse

Open the host page and choose **Test game**. Join with at least two phones and check:

- [ ] Phones join with the room code, or by pointing the camera at the code on the TV
- [ ] Only the first buzz counts, and there is no time limit for answering
- [ ] Anyone else who taps afterwards shows as 2nd or 3rd
- [ ] With the family survey on, "Who said it?" appears on the board and the
      writer of an answer cannot buzz on it
- [ ] After pressing **Click for sound** on the TV, a buzz makes a sound (a
      different note for each player) and Final Jeopardy plays thinking music
- [ ] Buzzers open by themselves 6 seconds after a clue appears, counting down
      on each phone's button, which then glows red
- [ ] The question blurs on the TV when someone buzzes
- [ ] A wrong answer subtracts points, glows red round every screen, and reopens
      the buzzers after the same short countdown
- [ ] A right answer sends confetti, balloons or applause (taking turns) across
      the TV and the winner's phone
- [ ] "Show choices" awards half points, and shows the answer as soon as the last
      player picks
- [ ] Final Jeopardy answers stay open until the host taps **Collect answers**
- [ ] The Daily Double appears and only the picker can answer
- [ ] In a game with Double Jeopardy, **Start Double Jeopardy** brings up the
      second board
- [ ] Final Jeopardy wagers stay hidden until revealed
- [ ] The main screen shows live scores and no host-only information
- [ ] Refreshing a screen keeps the scores

## 3. Party day

1. On your host device (your phone works well), open the host page and choose
   **Mitch's game**.
2. On the TV laptop, open the main screen and type the room code.
3. Everyone else opens the buzzer address, types the code and their name.
4. Tap **Start the game**.

Good to know:

- Players can add a photo and sign their name on their phone. The signature
  replaces their typed name on the TV scoreboard. **Close this game** on the host
  page deletes both from the database.
- **Stick to one host device per game.** The game is saved in that browser. A
  refresh is fine; switching to another device mid-game is not. The TV and phones
  can be swapped at any time.
- If someone never picks from the choices, tap **Reveal answer and score**.
- A phone that drops out rejoins with the **same name** and keeps its score.
- **Scores, undo and restart** at the bottom of the host page fixes mistakes.
- The host screen shows which clue is the Daily Double. Keep it out of sight.

## Changing Mitch's questions and pictures

Mitch's game is `questions.json`; edit it on GitHub. The top of the file sets the
`title`, `host` and highlight `color`. Each clue has:

| Field | Meaning |
|---|---|
| `clue`, `answer` | What everyone sees, then the reveal |
| `talk` | Your talking point (host screen only) |
| `choices` | Four options for "Show choices", **correct one first**. Leave out for none |
| `choicePrompt` | Optional question shown above the choices |
| `bonus` | `true` reminds the host to reward the most creative answer (brownie points can be given after any question) |

Each category's `art` is a picture path. To use your own, upload an image to the
`art` folder and change the path. Anything uploaded here is public.

## Keeping answers secret

This repository is public, so a determined family member could read
`questions.json` or the files in `games`. Games made in the builder are open to
anyone who visits the site. Only a game file kept on the host device and loaded
with **Play a game file saved on this device** stays private. To keep Mitch's
answers secret this way, the questions would need to be new ones, since the
current ones are already published.

## After the party

The database is open to anyone who has its address. It holds room codes, player
names, scores, what was shown on screen and what players typed. To close it, set
`.read` and every `.write` to `false` in the Firebase **Rules** tab, and put the
rules back before the next family game.

## For tinkering

No build step. Run `python -m http.server` in this folder and open
`http://localhost:8000/`. Open `tests.html` there to check the game rules.

## The Jeopardy folder

The host page opens on the kinds of game. **Jeopardy** holds Mitch's game, the two D&D Night games, the test game,
every game made in the builder, and the builder. Built games are saved online (in the database,
under `rooms/GAMES`), so any device can carry on with them. There is no password: anyone who
visits the site can open, change or delete them. **Download game file** makes a backup.

## Family Portraits

A second game, started from the poster on the host page or at `portraits/host.html`.
Three or more players, and the host plays too from a phone.

- **Most likely to:** everyone votes for a person. The most votes (at least two) earns that title.
- **Who said it?** everyone answers a prompt, then guesses who wrote each answer.
- **Portraits:** at the end each player gets a card with their titles, photo and one of their answers. The host screen can print them.

Before starting, the host picks how many rounds of each and which moods. They are drawn at random from
`portraits/prompts.json` (about 240), with ones already played on that device held back until the rest
have had a turn. The host can swap a prompt before it shows, or type their own.

Once the portraits are up, players can add prompts from their phones. These are kept in the Firebase
database (not in this repository), make up to a third of later games while unplayed, and can be removed
from the host screen.
Checks are at `portraits/tests.html`.

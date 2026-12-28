# Mitch's Birthday Jeopardy

| Screen | Address | Who |
|---|---|---|
| Buzzer | https://mitchelljofes.github.io/birthday-jeopardy/ | The seven players, on phones |
| Main screen | https://mitchelljofes.github.io/birthday-jeopardy/tv.html | TV or shared laptop |
| Host | https://mitchelljofes.github.io/birthday-jeopardy/host.html | Mitch only |

The site is already online. Until you finish step 1 it runs in **practice mode**
(orange bar at the top): tabs on one computer can play each other, but phones
cannot join.

## 1. Connect the free Firebase database (about 10 minutes, once)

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

- [ ] Phones join with the room code
- [ ] Only the first buzz counts
- [ ] A wrong answer subtracts points and reopens the buzzers
- [ ] "Show choices" awards half points
- [ ] The Daily Double appears and only the picker can answer
- [ ] Final Jeopardy wagers stay hidden until revealed
- [ ] The main screen shows live scores and no host-only information
- [ ] Refreshing a screen keeps the scores

## 3. Party day

1. On your host device (your phone works well), open the host page and choose
   **Party game**.
2. On the TV laptop, open the main screen and type the room code.
3. Everyone else opens the buzzer address, types the code and their name.
4. Tap **Start the game**.

Good to know:

- **Stick to one host device per game.** The game is saved in that browser. A
  refresh is fine; switching to another device mid-game is not. The TV and phones
  can be swapped at any time.
- A phone that drops out rejoins with the **same name** and keeps its score.
- **Scores, undo and restart** at the bottom of the host page fixes mistakes.
- The host screen shows which clue is the Daily Double. Keep it out of sight.

## Changing questions and pictures

Edit `questions.json` on GitHub. Each clue has:

| Field | Meaning |
|---|---|
| `clue`, `answer` | What everyone sees, then the reveal |
| `talk` | Your talking point (host screen only) |
| `choices` | Four options for "Show choices", **correct one first** |
| `choicePrompt` | Optional question shown above the choices |
| `bonus` | `true` adds the creative-pick bonus buttons |

Each category's `art` is a picture path. To use your own, upload an image to the
`art` folder and change the path. Anything uploaded here is public.

## Keeping answers secret

This repository is public, so a determined family member could read
`questions.json`. To avoid that, save your own version of the file (with new
questions) on the host device and load it under **Use a private questions file**
before choosing **Party game**. It is never uploaded.

## After the party

The database is open to anyone who has its address, which is fine for one evening.
To close it, set both `.read` and `.write` to `false` in the Firebase **Rules** tab.

## For tinkering

No build step. Run `python -m http.server` in this folder and open
`http://localhost:8000/`. Open `tests.html` there to check the game rules.

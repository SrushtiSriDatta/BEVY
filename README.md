# BEVY

![BEVY: Be a better version of yourself](icons/bevy-banner.png)

**Open the app:** https://srushtisridatta.github.io/BEVY/

A private day planner that works like a mentor. It puts your tasks, routines, weekly goals, groceries, sleep and cycle on one map of the day and tells you what to do now.

- **Today:** what to do now, what is next, a timeline, and advice when you have planned too much, two things overlap, or old tasks pile up
- **Quick add:** type `Study DSA daily 7am for 45m`, `Buy milk tomorrow 6pm` or `Drink water every 2 hours`
- **Visual map:** every area of your life as a branch, for today or the whole week, with progress and time spent
- **Calendar, weekly goals, routine streaks, grocery list, sleep log, and optional cycle tracking**
- **Installable and works offline**
- **Reminders** while the app is open, with Done and Remind me in 10 minutes, at times you choose
- **Phone reminders when it is closed** through a calendar file you import into Google Calendar or Apple Calendar

## Privacy

There is no account, no server and no tracking. Everything stays in your own browser. This repository holds only the code. Backup files contain your personal data, so never commit one here.

Cycle dates are estimates. They are not medical advice and not a method of birth control.

## Run it

It is plain HTML, CSS and JavaScript with no build step.

    python -m http.server 8123

Then open http://localhost:8123. Run the tests with `node --test` (Node 20 or newer).

## Install it on your phone

Open the link above, then choose **Add to Home Screen** (iPhone, Safari) or **Install app** (Android, Chrome).

## Host your own copy

Fork the repository, then in **Settings, Pages** choose the `main` branch and `/ (root)`.

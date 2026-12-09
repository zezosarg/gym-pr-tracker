# Gym PR Tracker

An offline-first workout tracker built with Expo, React Native, Expo Router, and SQLite. It runs on iOS, Android, and the web.

## Features

- Log Push, Pull, and Legs workouts using the built-in exercises or add your own.
- Record weights in kilograms or pounds, bodyweight sets, and optional reps.
- Review recent performance and all-time personal records.
- Browse workout history and a monthly calendar; edit or delete history entries.
- Archive exercises without removing their previous history.
- Import and export workout history as CSV. Exact duplicate rows are skipped during import.

## Data storage

Workout data is stored locally in the SQLite database `gym-pr.db` on the device or browser. The app works offline and does not sync data to a cloud account. Use the CSV export in History to back up or move workout data.

Database migrations run automatically when the app starts. If you change `db/schema.ts`, generate and commit a migration with:

```bash
npm run db:generate
```

The app also adds its built-in exercise list on startup without replacing existing workout entries.

## Run locally

Install dependencies and start the Expo development server:

```bash
npm ci
npx expo start
```

Choose a platform in the Expo CLI, or start it directly:

```bash
npx expo start --android
npx expo start --ios
npx expo start --web
```

Use Expo Go when the installed SDK supports the app's dependencies, or run a compatible development build. Android and iOS emulator workflows require their respective native development tools.

## Checks

```bash
npm run lint
npx tsc --noEmit
```

## Android APK

[Download the latest APK](https://expo.dev/artifacts/eas/40FY6_IkZmoUTRT7Tmmds7juQLDFuquy_taMc7bYEXU.apk)

Once configured, GitHub Actions starts an EAS APK build for every push to `main` and updates this link only when the build succeeds. Add an `EXPO_TOKEN` repository secret under **Settings > Secrets and variables > Actions** to enable it. Create a token at [expo.dev/settings/access-tokens](https://expo.dev/settings/access-tokens).

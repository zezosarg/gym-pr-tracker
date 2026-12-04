# Gym PR Tracker

An offline-first workout log built with Expo, Expo Router, SQLite, and Drizzle ORM. Workout sets and exercise records are stored on-device in `gym-pr.db`. Log Push, Pull, or Legs workouts, add personal exercises, save weights in kilograms or pounds, and review personal records.

## Database migrations

Generate a migration after changing `db/schema.ts`:

```bash
npm run db:generate
```

Migrations are applied when the app starts. The default Push/Pull/Legs exercise list is added without removing existing exercises or workout history. Exercises can be archived from the logger; their previous sets remain visible in History. Existing logged weights are retained as kilograms; new entries record their selected unit and reps are optional.

## Run the app

```bash
npm install
npx expo start
```

Open the app in an iOS or Android development build, Expo Go, or web.

Apk download link: https://expo.dev/artifacts/eas/kuTnDMLr1qhrqpb8NkIuZnUF5ferenql9DhBHC5ERws.apk

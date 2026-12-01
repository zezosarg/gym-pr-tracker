import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

import * as schema from './schema';

type GymDatabase = ExpoSQLiteDatabase<typeof schema>;

const databaseOptions = { enableChangeListener: true };

export let db: GymDatabase;

let databaseInitialization: Promise<GymDatabase> | undefined;

export function initializeDatabase(): Promise<GymDatabase> {
  if (!databaseInitialization) {
    databaseInitialization = (async () => {
      if (Platform.OS === 'web') {
        const workerBootstrap = await SQLite.openDatabaseAsync('gym-pr.db', databaseOptions);
        await workerBootstrap.closeAsync();
      }

      const sqlite = SQLite.openDatabaseSync('gym-pr.db', databaseOptions);
      sqlite.execSync('PRAGMA foreign_keys = ON;');
      db = drizzle(sqlite, { schema });
      return db;
    })();
  }

  return databaseInitialization;
}

export function getDatabase(): GymDatabase {
  if (!db) {
    throw new Error('The workout database has not been initialized.');
  }
  return db;
}

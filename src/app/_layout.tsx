import { eq } from "drizzle-orm";
import { useMigrations } from "drizzle-orm/expo-sqlite/migrator";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { db, getDatabase, initializeDatabase } from "../../db/client";
import { exercises } from "../../db/schema";
import migrations from "../../drizzle/migrations";

type WorkoutType = "Push" | "Pull" | "Legs";

const defaultExercises: { name: string; muscleGroup: WorkoutType }[] = [
  { name: "Bench Press", muscleGroup: "Push" },
  { name: "Overhead Press", muscleGroup: "Push" },
  { name: "Scull Crushers", muscleGroup: "Push" },
  { name: "Pull-Ups", muscleGroup: "Pull" },
  { name: "Back Rows", muscleGroup: "Pull" },
  { name: "Bicep Curl", muscleGroup: "Pull" },
  { name: "Deadlift", muscleGroup: "Legs" },
  { name: "Squat", muscleGroup: "Legs" },
  { name: "Calf Raises", muscleGroup: "Legs" },
];

export default function RootLayout() {
  const [databaseReady, setDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const colorScheme = useColorScheme();

  useEffect(() => {
    let active = true;
    initializeDatabase()
      .then(() => {
        if (active) setDatabaseReady(true);
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setDatabaseError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to open the workout database.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      {databaseError ? (
        <SafeAreaView style={styles.centered}>
          <Text style={styles.errorTitle}>Database setup failed</Text>
          <Text style={styles.errorText}>{databaseError}</Text>
        </SafeAreaView>
      ) : databaseReady ? (
        <MigratedApp />
      ) : (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#315efb" />
          <Text style={styles.loadingText}>Preparing your workout log…</Text>
        </View>
      )}
    </ThemeProvider>
  );
}

function MigratedApp() {
  const { success, error } = useMigrations(getDatabase(), migrations);
  const [initialized, setInitialized] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  useEffect(() => {
    if (!success || error) return;

    let active = true;
    void Promise.resolve()
      .then(() => {
        const existingExercises = db.select().from(exercises).all();
        const exercisesByName = new Map(
          existingExercises.map((exercise) => [
            exercise.name.toLowerCase(),
            exercise,
          ]),
        );

        for (const defaultExercise of defaultExercises) {
          const existingExercise = exercisesByName.get(
            defaultExercise.name.toLowerCase(),
          );
          if (existingExercise) {
            if (existingExercise.muscleGroup !== defaultExercise.muscleGroup) {
              db.update(exercises)
                .set({ muscleGroup: defaultExercise.muscleGroup })
                .where(eq(exercises.id, existingExercise.id))
                .run();
            }
          } else {
            db.insert(exercises).values(defaultExercise).run();
          }
        }
        if (active) setInitialized(true);
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setSeedError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to initialize the exercise list.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [success, error]);

  if (error || seedError) {
    return (
      <SafeAreaView style={styles.centered}>
        <Text style={styles.errorTitle}>Database setup failed</Text>
        <Text style={styles.errorText}>{error?.message ?? seedError}</Text>
      </SafeAreaView>
    );
  }

  if (!initialized) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#315efb" />
        <Text style={styles.loadingText}>Preparing your workout log…</Text>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
    backgroundColor: "#f5f6fa",
  },
  loadingText: {
    color: "#667085",
    fontSize: 15,
  },
  errorTitle: {
    color: "#b42318",
    fontSize: 18,
    fontWeight: "700",
  },
  errorText: {
    color: "#667085",
    textAlign: "center",
    fontSize: 14,
  },
});

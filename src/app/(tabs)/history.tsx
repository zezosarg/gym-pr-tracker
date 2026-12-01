import { asc, eq } from 'drizzle-orm';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getDatabase } from '../../../db/client';
import { exercises, type WeightUnit, workoutSets } from '../../../db/schema';

type WorkoutType = 'Push' | 'Pull' | 'Legs';
type WorkoutFilter = WorkoutType | 'All';
type Exercise = typeof exercises.$inferSelect;

interface HistoryEntry {
  id: number;
  exerciseId: number;
  exerciseName: string;
  isArchived: boolean;
  workoutType: string;
  weight: number;
  unit: WeightUnit;
  reps: number | null;
  notes: string | null;
  loggedAt: Date;
  isWeightPr: boolean;
}

function toKilograms(weight: number, unit: WeightUnit): number {
  return unit === 'lbs' ? weight / 2.2046226218 : weight;
}

function loadHistory(): { exercises: Exercise[]; entries: HistoryEntry[] } {
  const database = getDatabase();
  const exerciseList = database.select().from(exercises).orderBy(asc(exercises.name)).all();
  const chronologicalSets = database
    .select({
      id: workoutSets.id,
      exerciseId: workoutSets.exerciseId,
      exerciseName: exercises.name,
      isArchived: exercises.isArchived,
      workoutType: exercises.muscleGroup,
      weight: workoutSets.weight,
      unit: workoutSets.unit,
      reps: workoutSets.reps,
      notes: workoutSets.notes,
      loggedAt: workoutSets.loggedAt,
    })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .orderBy(asc(workoutSets.loggedAt), asc(workoutSets.id))
    .all();

  const bestByExercise = new Map<number, number>();
  const entries = chronologicalSets.map((set) => {
    const weightInKg = toKilograms(set.weight, set.unit);
    const previousBest = bestByExercise.get(set.exerciseId) ?? 0;
    const isWeightPr = weightInKg > previousBest;
    bestByExercise.set(set.exerciseId, Math.max(previousBest, weightInKg));
    return { ...set, isWeightPr };
  });

  return {
    exercises: exerciseList,
    entries: entries.reverse().slice(0, 100),
  };
}

function formatLoggedAt(date: Date): string {
  return `${date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })} · ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

function formatWeight(weight: number): string {
  return Number(weight.toFixed(1)).toString();
}

export default function HistoryScreen() {
  const [exerciseList, setExerciseList] = useState<Exercise[]>([]);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [workoutFilter, setWorkoutFilter] = useState<WorkoutFilter>('All');
  const [exerciseFilter, setExerciseFilter] = useState<number | 'all'>('all');
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      try {
        const history = loadHistory();
        setExerciseList(history.exercises);
        setEntries(history.entries);
        setError('');
      } catch (caughtError) {
        setError(
          caughtError instanceof Error ? caughtError.message : 'Unable to load workout history.',
        );
      }
    }, []),
  );

  const visibleExercises =
    workoutFilter === 'All'
      ? exerciseList
      : exerciseList.filter((exercise) => exercise.muscleGroup === workoutFilter);
  const filteredEntries = entries.filter(
    (entry) =>
      (workoutFilter === 'All' || entry.workoutType === workoutFilter) &&
      (exerciseFilter === 'all' || entry.exerciseId === exerciseFilter),
  );

  function chooseWorkoutFilter(filter: WorkoutFilter) {
    setWorkoutFilter(filter);
    setExerciseFilter('all');
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>YOUR TRAINING LOG</Text>
        <Text style={styles.title}>History</Text>
        <Text style={styles.subtitle}>Recent lifts, records, and the work behind them.</Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterList}>
          <FilterChip
            label="All"
            selected={workoutFilter === 'All'}
            onPress={() => chooseWorkoutFilter('All')}
          />
          {(['Push', 'Pull', 'Legs'] as const).map((type) => (
            <FilterChip
              key={type}
              label={type}
              selected={workoutFilter === type}
              onPress={() => chooseWorkoutFilter(type)}
            />
          ))}
        </ScrollView>

        {visibleExercises.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterList}>
            <FilterChip
              label="Every exercise"
              selected={exerciseFilter === 'all'}
              onPress={() => setExerciseFilter('all')}
            />
            {visibleExercises.map((exercise) => (
              <FilterChip
                key={exercise.id}
                label={`${exercise.name}${exercise.isArchived ? ' · Archived' : ''}`}
                selected={exerciseFilter === exercise.id}
                onPress={() => setExerciseFilter(exercise.id)}
              />
            ))}
          </ScrollView>
        ) : null}

        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : filteredEntries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No lifts yet</Text>
            <Text style={styles.emptyText}>Record a max and it will show up here.</Text>
          </View>
        ) : (
          <View style={styles.entryList}>
            {filteredEntries.map((entry) => (
              <View key={entry.id} style={styles.entryCard}>
                <View style={styles.entryTopRow}>
                  <View style={styles.entryHeading}>
                    <Text style={styles.workoutType}>{entry.workoutType.toUpperCase()} DAY</Text>
                    <Text style={styles.exerciseName}>{entry.exerciseName}</Text>
                    <Text style={styles.loggedAt}>{formatLoggedAt(entry.loggedAt)}</Text>
                  </View>
                  <View style={styles.badges}>
                    {entry.isArchived ? (
                      <View style={styles.archivedBadge}>
                        <Text style={styles.archivedBadgeText}>ARCHIVED</Text>
                      </View>
                    ) : null}
                    {entry.isWeightPr ? (
                      <View style={styles.prBadge}>
                        <Text style={styles.prBadgeText}>NEW PR</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                <View style={styles.resultRow}>
                  <Text style={styles.weight}>
                    {formatWeight(entry.weight)} {entry.unit}
                  </Text>
                  {entry.reps ? <Text style={styles.reps}>× {entry.reps} reps</Text> : null}
                </View>
                {entry.notes ? <Text style={styles.notes}>{entry.notes}</Text> : null}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

function FilterChip({ label, selected, onPress }: FilterChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.filterChip, selected && styles.filterChipSelected]}>
      <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#080d16',
  },
  content: {
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 112,
  },
  eyebrow: {
    color: '#83f0bd',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  title: {
    color: '#f5f7fb',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 5,
  },
  subtitle: {
    color: '#aeb9ca',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 7,
    marginBottom: 16,
  },
  filterList: {
    gap: 8,
    paddingBottom: 10,
  },
  filterChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#111927',
  },
  filterChipSelected: {
    borderColor: '#83f0bd',
    backgroundColor: '#173328',
  },
  filterText: {
    color: '#aeb9ca',
    fontSize: 12,
    fontWeight: '700',
  },
  filterTextSelected: {
    color: '#9ff3c9',
  },
  entryList: {
    gap: 10,
    marginTop: 9,
  },
  entryCard: {
    padding: 16,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#111927',
  },
  entryTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  entryHeading: {
    flex: 1,
  },
  workoutType: {
    color: '#83f0bd',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  exerciseName: {
    color: '#f5f7fb',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  loggedAt: {
    color: '#758195',
    fontSize: 11,
    marginTop: 4,
  },
  prBadge: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: '#173328',
  },
  prBadgeText: {
    color: '#9ff3c9',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  archivedBadge: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: '#283347',
  },
  archivedBadgeText: {
    color: '#c4cbd6',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 15,
  },
  weight: {
    color: '#fff',
    fontSize: 25,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  reps: {
    color: '#aeb9ca',
    fontSize: 13,
    fontWeight: '700',
  },
  notes: {
    color: '#aeb9ca',
    fontSize: 13,
    lineHeight: 19,
    borderTopWidth: 1,
    borderTopColor: '#263347',
    paddingTop: 10,
    marginTop: 11,
  },
  emptyCard: {
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#111927',
    padding: 28,
    marginTop: 10,
  },
  emptyTitle: {
    color: '#f5f7fb',
    fontSize: 16,
    fontWeight: '800',
  },
  emptyText: {
    color: '#aeb9ca',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 7,
  },
  errorText: {
    color: '#ff938a',
    fontSize: 14,
    marginTop: 8,
  },
});

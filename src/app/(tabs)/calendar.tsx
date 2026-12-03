import { and, asc, eq, gte, lt } from 'drizzle-orm';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getDatabase } from '../../../db/client';
import { exercises, workoutSets } from '../../../db/schema';

type WorkoutType = 'Push' | 'Pull' | 'Legs';

const workoutTypes: WorkoutType[] = ['Push', 'Pull', 'Legs'];
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const workoutColors: Record<WorkoutType, string> = {
  Push: '#f5a1a1',
  Pull: '#9dc8ff',
  Legs: '#f4cf83',
};

function isWorkoutType(value: string): value is WorkoutType {
  return value === 'Push' || value === 'Pull' || value === 'Legs';
}

function dateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function loadWorkoutDays(month: Date): Partial<Record<string, WorkoutType[]>> {
  const start = new Date(month.getFullYear(), month.getMonth(), 1);
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const sets = getDatabase()
    .select({
      workoutType: exercises.muscleGroup,
      loggedAt: workoutSets.loggedAt,
    })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .where(and(gte(workoutSets.loggedAt, start), lt(workoutSets.loggedAt, end)))
    .orderBy(asc(workoutSets.loggedAt))
    .all();

  const workoutsByDay: Partial<Record<string, WorkoutType[]>> = {};
  for (const set of sets) {
    if (!isWorkoutType(set.workoutType)) continue;

    const key = dateKey(set.loggedAt);
    const workouts = workoutsByDay[key] ?? [];
    if (!workouts.includes(set.workoutType)) {
      workouts.push(set.workoutType);
      workouts.sort((left, right) => workoutTypes.indexOf(left) - workoutTypes.indexOf(right));
      workoutsByDay[key] = workouts;
    }
  }

  return workoutsByDay;
}

export default function CalendarScreen() {
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [workoutsByDay, setWorkoutsByDay] = useState<
    Partial<Record<string, WorkoutType[]>>
  >({});
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      try {
        setWorkoutsByDay(loadWorkoutDays(month));
        setError('');
      } catch (caughtError) {
        setError(
          caughtError instanceof Error ? caughtError.message : 'Unable to load the workout calendar.',
        );
      }
    }, [month]),
  );

  const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const calendarCells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);

  const todayKey = dateKey(new Date());
  const hasWorkouts = Object.keys(workoutsByDay).length > 0;

  function changeMonth(amount: number) {
    setMonth((currentMonth) =>
      new Date(currentMonth.getFullYear(), currentMonth.getMonth() + amount, 1),
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>YOUR TRAINING LOG</Text>
        <Text style={styles.title}>Calendar</Text>
        <Text style={styles.subtitle}>See which workout you logged on each day.</Text>

        <View style={styles.monthHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => changeMonth(-1)}
            style={styles.monthButton}>
            <Text style={styles.monthButtonText}>‹</Text>
          </Pressable>
          <Text style={styles.monthTitle}>
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => changeMonth(1)}
            style={styles.monthButton}>
            <Text style={styles.monthButtonText}>›</Text>
          </Pressable>
        </View>

        <View style={styles.weekdayRow}>
          {weekdays.map((weekday) => (
            <Text key={weekday} style={styles.weekday}>
              {weekday}
            </Text>
          ))}
        </View>

        <View style={styles.calendarGrid}>
          {calendarCells.map((day, index) => {
            if (day === null) {
              return <View key={`empty-${index}`} style={styles.emptyDayCell} />;
            }

            const key = dateKey(new Date(month.getFullYear(), month.getMonth(), day));
            const isToday = key === todayKey;
            const workouts = workoutsByDay[key] ?? [];

            return (
              <View
                key={key}
                accessibilityLabel={`${month.toLocaleDateString(undefined, {
                  month: 'long',
                  year: 'numeric',
                })} ${day}${workouts.length > 0 ? `: ${workouts.join(', ')}` : ''}`}
                style={[styles.dayCell, isToday && styles.todayCell]}>
                <Text style={[styles.dayNumber, isToday && styles.todayNumber]}>{day}</Text>
                {workouts.map((workout) => (
                  <Text
                    key={workout}
                    numberOfLines={1}
                    style={[styles.workoutLabel, { color: workoutColors[workout] }]}>
                    {workout}
                  </Text>
                ))}
              </View>
            );
          })}
        </View>

        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : !hasWorkouts ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No workouts logged this month.</Text>
          </View>
        ) : (
          <View style={styles.legend}>
            {workoutTypes.map((workout) => (
              <View key={workout} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: workoutColors[workout] }]} />
                <Text style={styles.legendText}>{workout}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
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
    marginBottom: 18,
  },
  monthHeader: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#111927',
    borderWidth: 1,
    borderColor: '#263347',
  },
  monthButtonText: {
    color: '#f5f7fb',
    fontSize: 28,
    lineHeight: 32,
  },
  monthTitle: {
    color: '#f5f7fb',
    fontSize: 18,
    fontWeight: '800',
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 5,
  },
  weekday: {
    width: '14.2857%',
    color: '#758195',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    paddingVertical: 8,
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: '#263347',
    borderRadius: 12,
    overflow: 'hidden',
  },
  dayCell: {
    width: '14.2857%',
    minHeight: 78,
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 4,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#111927',
  },
  todayCell: {
    backgroundColor: '#173328',
  },
  emptyDayCell: {
    width: '14.2857%',
    minHeight: 78,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#0c131e',
  },
  dayNumber: {
    color: '#dce4ef',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4,
  },
  todayNumber: {
    color: '#9ff3c9',
  },
  workoutLabel: {
    fontSize: 9,
    lineHeight: 13,
    fontWeight: '800',
  },
  emptyCard: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#111927',
    padding: 18,
    marginTop: 14,
  },
  emptyText: {
    color: '#aeb9ca',
    fontSize: 13,
    textAlign: 'center',
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 18,
    marginTop: 18,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    color: '#aeb9ca',
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    color: '#ff938a',
    fontSize: 14,
    marginTop: 14,
  },
});

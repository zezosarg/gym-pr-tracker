import { asc, desc, eq } from 'drizzle-orm';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Modal,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getDatabase } from '../../../db/client';
import { exercises, type RepRange, type WeightUnit, workoutSets } from '../../../db/schema';
import { compareProgressSets } from '../../utils/progress';

type WorkoutType = 'Push' | 'Pull' | 'Legs';
type Exercise = typeof exercises.$inferSelect;

interface BestSet {
  weight: number;
  unit: WeightUnit;
  reps: number | null;
  repsRange: RepRange | null;
}

interface ExerciseRecords {
  lastWorkoutSet: BestSet | null;
  lastWorkoutDate: Date | null;
  overallPr: BestSet | null;
}

const workoutTypes: WorkoutType[] = ['Push', 'Pull', 'Legs'];
const repOptions = ['<6', '6', '8', '10', '12', '>12'] as const;
const emptyRecords: ExerciseRecords = {
  lastWorkoutSet: null,
  lastWorkoutDate: null,
  overallPr: null,
};

function toKilograms(weight: number, unit: WeightUnit): number {
  return unit === 'lbs' ? weight / 2.2046226218 : weight;
}

function fromKilograms(weight: number, unit: WeightUnit): number {
  return unit === 'lbs' ? weight * 2.2046226218 : weight;
}

function formatNumber(value: number): string {
  return Number(value.toFixed(1)).toString();
}

function formatBestSet(set: BestSet | null, unit: WeightUnit): string {
  if (!set) return 'No record yet';
  const repValue = set.repsRange ?? set.reps;
  const repText = repValue === null ? '' : ` × ${repValue}`;
  if (set.weight === 0) return `Bodyweight${repText}`;
  const displayedWeight = formatNumber(fromKilograms(toKilograms(set.weight, set.unit), unit));
  return `${displayedWeight} ${unit}${repText}`;
}

function formatWorkoutDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function heaviestSet(sets: BestSet[]): BestSet | null {
  return sets.reduce<BestSet | null>((best, set) => {
    if (!best || compareProgressSets(set, best) > 0) {
      return set;
    }
    return best;
  }, null);
}

function getExerciseRecords(exerciseId: number): ExerciseRecords {
  const sets = getDatabase()
    .select({
      weight: workoutSets.weight,
      unit: workoutSets.unit,
      reps: workoutSets.reps,
      repsRange: workoutSets.repsRange,
      loggedAt: workoutSets.loggedAt,
    })
    .from(workoutSets)
    .where(eq(workoutSets.exerciseId, exerciseId))
    .orderBy(desc(workoutSets.loggedAt), desc(workoutSets.id))
    .all();

  if (sets.length === 0) return emptyRecords;

  const lastWorkoutDate = sets[0].loggedAt;
  const lastWorkoutKey = localDateKey(lastWorkoutDate);
  const lastWorkoutSets = sets.filter((set) => localDateKey(set.loggedAt) === lastWorkoutKey);

  return {
    lastWorkoutSet: heaviestSet(lastWorkoutSets),
    lastWorkoutDate,
    overallPr: heaviestSet(sets),
  };
}

export default function LogScreen() {
  const database = getDatabase();
  const [exerciseList, setExerciseList] = useState<Exercise[]>(() =>
    database
      .select()
      .from(exercises)
      .where(eq(exercises.isArchived, false))
      .orderBy(asc(exercises.name))
      .all(),
  );
  const [workoutType, setWorkoutType] = useState<WorkoutType>('Push');
  const [selectedExerciseId, setSelectedExerciseId] = useState<number | null>(() =>
    exerciseList.find((exercise) => exercise.muscleGroup === 'Push')?.id ?? null,
  );
  const [records, setRecords] = useState<ExerciseRecords>(() =>
    selectedExerciseId === null ? emptyRecords : getExerciseRecords(selectedExerciseId),
  );
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [weight, setWeight] = useState('');
  const [isBodyWeight, setIsBodyWeight] = useState(false);
  const [reps, setReps] = useState('');
  const [repRange, setRepRange] = useState<RepRange | null>(null);
  const [search, setSearch] = useState('');
  const [customExercise, setCustomExercise] = useState('');
  const [managingExercises, setManagingExercises] = useState(false);
  const [exerciseToArchive, setExerciseToArchive] = useState<Exercise | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      setRecords(
        selectedExerciseId === null ? emptyRecords : getExerciseRecords(selectedExerciseId),
      );
    }, [selectedExerciseId]),
  );

  const selectedExercise = exerciseList.find(({ id }) => id === selectedExerciseId);
  const filteredExercises = exerciseList.filter(
    (exercise) =>
      exercise.muscleGroup === workoutType &&
      exercise.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  function chooseWorkoutType(type: WorkoutType) {
    setWorkoutType(type);
    setSearch('');
    setMessage('');
    setError('');

    const firstExercise = exerciseList.find((exercise) => exercise.muscleGroup === type);
    setSelectedExerciseId(firstExercise?.id ?? null);
    setRecords(firstExercise ? getExerciseRecords(firstExercise.id) : emptyRecords);
  }

  function chooseExercise(exercise: Exercise) {
    setSelectedExerciseId(exercise.id);
    setRecords(getExerciseRecords(exercise.id));
    setMessage('');
    setError('');
  }

  function changeUnit(nextUnit: WeightUnit) {
    if (nextUnit !== unit) {
      const currentWeight = Number(weight);
      if (Number.isFinite(currentWeight) && currentWeight > 0) {
        setWeight(formatNumber(fromKilograms(toKilograms(currentWeight, unit), nextUnit)));
      }
      setUnit(nextUnit);
    }
  }

  function adjustWeight(amount: number) {
    const currentWeight = Number(weight) || 0;
    setWeight(formatNumber(Math.max(0, currentWeight + amount)));
    setIsBodyWeight(false);
  }

  function toggleBodyWeight() {
    const nextIsBodyWeight = !isBodyWeight;
    setIsBodyWeight(nextIsBodyWeight);
    setWeight(nextIsBodyWeight ? '0' : '');
  }

  function addCustomExercise() {
    const name = customExercise.trim();
    if (!name) {
      setError('Enter an exercise name first.');
      return;
    }

    const matchingExercises = getDatabase()
      .select()
      .from(exercises)
      .all()
      .filter((exercise) => exercise.name.toLowerCase() === name.toLowerCase());
    const existing =
      matchingExercises.find(
        (exercise) => exercise.muscleGroup === workoutType && !exercise.isArchived,
      ) ??
      matchingExercises.find((exercise) => exercise.muscleGroup === workoutType) ??
      matchingExercises[0];
    if (existing) {
      if (existing.muscleGroup !== workoutType) {
        setError(`“${existing.name}” is already in ${existing.muscleGroup}.`);
        return;
      }
      if (existing.isArchived) {
        try {
          const restored = getDatabase()
            .update(exercises)
            .set({ isArchived: false })
            .where(eq(exercises.id, existing.id))
            .returning()
            .get();
          if (!restored) throw new Error('Unable to restore this exercise.');
          setExerciseList((current) =>
            [...current, restored].sort((a, b) => a.name.localeCompare(b.name)),
          );
          chooseExercise(restored);
          setSearch('');
          setMessage(`${restored.name} restored to ${workoutType}.`);
          setError('');
        } catch (caughtError) {
          setError(caughtError instanceof Error ? caughtError.message : 'Unable to restore exercise.');
        }
      } else {
        chooseExercise(existing);
      }
      setCustomExercise('');
      return;
    }

    try {
      const inserted = getDatabase()
        .insert(exercises)
        .values({ name, muscleGroup: workoutType })
        .returning()
        .get();
      setExerciseList((current) => [...current, inserted].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedExerciseId(inserted.id);
      setRecords(emptyRecords);
      setCustomExercise('');
      setSearch('');
      setMessage(`${name} added to ${workoutType}.`);
      setError('');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to add this exercise.');
    }
  }

  function archiveExercise() {
    if (!exerciseToArchive) return;

    try {
      getDatabase()
        .update(exercises)
        .set({ isArchived: true })
        .where(eq(exercises.id, exerciseToArchive.id))
        .run();

      const remainingExercises = exerciseList.filter(
        (exercise) => exercise.id !== exerciseToArchive.id,
      );
      setExerciseList(remainingExercises);
      if (selectedExerciseId === exerciseToArchive.id) {
        const nextExercise = remainingExercises.find(
          (exercise) => exercise.muscleGroup === workoutType,
        );
        setSelectedExerciseId(nextExercise?.id ?? null);
        setRecords(nextExercise ? getExerciseRecords(nextExercise.id) : emptyRecords);
        setWeight('');
        setReps('');
        setRepRange(null);
      }
      setMessage(`${exerciseToArchive.name} removed. Its history is preserved.`);
      setExerciseToArchive(null);
      setManagingExercises(false);
      setError('');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to remove this exercise.');
    }
  }

  function saveSet() {
    const parsedWeight = Number(weight);
    const parsedReps = reps.trim() === '' ? null : Number(reps);

    if (selectedExerciseId === null) {
      setError('Choose an exercise before recording a max.');
      return;
    }
    if (weight.trim() === '' || !Number.isFinite(parsedWeight) || parsedWeight < 0) {
      setError('Enter a weight of zero or more.');
      return;
    }
    if (parsedReps !== null && (!Number.isInteger(parsedReps) || parsedReps <= 0)) {
      setError('Reps must be a whole number greater than zero.');
      return;
    }

    try {
      const newSet: BestSet = { weight: parsedWeight, unit, reps: parsedReps, repsRange: repRange };
      getDatabase()
        .insert(workoutSets)
        .values({
          exerciseId: selectedExerciseId,
          weight: parsedWeight,
          unit,
          reps: parsedReps,
          repsRange: repRange,
          notes: null,
          loggedAt: new Date(),
        })
        .run();

      const updatedRecords = getExerciseRecords(selectedExerciseId);
      const isNewRecord =
        records.overallPr === null || compareProgressSets(newSet, records.overallPr) > 0;
      setRecords((current) => ({
        ...updatedRecords,
        lastWorkoutSet: current.lastWorkoutSet,
        lastWorkoutDate: current.lastWorkoutDate,
      }));
      setMessage(isNewRecord ? 'New personal best recorded. Strong work!' : 'Lift saved to your history.');
      setWeight('');
      setIsBodyWeight(false);
      setReps('');
      setRepRange(null);
      setError('');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to record this lift.');
    }
  }

  const step = unit === 'kg' ? 2.5 : 5;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>GYM PR TRACKER</Text>
          <Text style={styles.title}>Log your lift</Text>
        </View>
        <View style={styles.todayBadge}>
          <Text style={styles.todayText}>TODAY</Text>
        </View>
      </View>

      <View style={styles.segmentedControlWrap}>
        <View style={styles.segmentedControl} accessibilityRole="tablist">
          {workoutTypes.map((type) => {
            const selected = type === workoutType;
            return (
              <Pressable
                key={type}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => chooseWorkoutType(type)}
                style={[styles.segment, selected && styles.segmentSelected]}>
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                  {type}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Choose exercise</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setManagingExercises((current) => !current)}
            style={styles.manageButton}>
            <Text style={styles.manageButtonText}>{managingExercises ? 'Done' : 'Edit'}</Text>
          </Pressable>
          <Text style={styles.stepLabel}>STEP 1 OF 3</Text>
        </View>

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search exercises"
          placeholderTextColor="#758195"
          style={styles.searchInput}
          accessibilityLabel="Search exercises"
          returnKeyType="search"
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.exerciseChips}>
          {filteredExercises.map((exercise) => {
            const selected = exercise.id === selectedExerciseId;
            return (
              <View
                key={exercise.id}
                style={[styles.exerciseChip, selected && styles.exerciseChipSelected]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => chooseExercise(exercise)}
                  style={styles.exerciseSelectButton}>
                  <Text
                    style={[
                      styles.exerciseChipText,
                      selected && styles.exerciseChipTextSelected,
                    ]}>
                    {exercise.name}
                  </Text>
                </Pressable>
                {managingExercises ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${exercise.name} from exercises`}
                    onPress={() => {
                      setError('');
                      setExerciseToArchive(exercise);
                    }}
                    style={styles.removeExerciseButton}>
                    <Text style={styles.removeExerciseText}>×</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {filteredExercises.length === 0 ? (
            <Text style={styles.noMatches}>No matching exercises in {workoutType.toLowerCase()}.</Text>
          ) : null}
        </ScrollView>

        <View style={styles.customExerciseRow}>
          <TextInput
            value={customExercise}
            onChangeText={setCustomExercise}
            placeholder={`Add a ${workoutType.toLowerCase()} exercise`}
            placeholderTextColor="#758195"
            style={styles.customExerciseInput}
            accessibilityLabel="New exercise name"
            returnKeyType="done"
            onSubmitEditing={addCustomExercise}
          />
          <Pressable
            accessibilityRole="button"
            onPress={addCustomExercise}
            style={({ pressed }) => [styles.addButton, pressed && styles.buttonPressed]}>
            <Text style={styles.addButtonText}>Add</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Record a max</Text>
          <Text style={styles.stepLabel}>STEP 2 OF 3</Text>
        </View>

        <View style={styles.focusCard}>
          <Text style={styles.focusEyebrow}>{workoutType.toUpperCase()} DAY</Text>
          <Text style={styles.focusTitle}>{selectedExercise?.name ?? 'Choose an exercise'}</Text>
          <View style={styles.recordSummary}>
            <View style={styles.recordMetric}>
              <Text style={styles.recordLabel}>LAST TIME</Text>
              <Text style={styles.recordDate}>
                {records.lastWorkoutDate ? formatWorkoutDate(records.lastWorkoutDate) : '—'}
              </Text>
              <Text style={styles.recordValue}>
                {formatBestSet(records.lastWorkoutSet, unit)}
              </Text>
            </View>
            <View style={styles.recordDivider} />
            <View style={styles.recordMetric}>
              <Text style={styles.recordLabel}>ALL-TIME PR</Text>
              <Text style={styles.recordDate}>Heaviest, then most reps</Text>
              <Text style={styles.recordValue}>{formatBestSet(records.overallPr, unit)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.loggerCard}>
          <View style={styles.loggerHeading}>
            <View>
              <Text style={styles.fieldLabel}>MAX WEIGHT</Text>
              <Text style={styles.fieldHint}>Tap +/- or enter the load</Text>
            </View>
            <View style={styles.unitToggle}>
              {(['kg', 'lbs'] as const).map((option) => (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected: unit === option }}
                  onPress={() => changeUnit(option)}
                  style={[styles.unitOption, unit === option && styles.unitOptionSelected]}>
                  <Text style={[styles.unitText, unit === option && styles.unitTextSelected]}>
                    {option}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Body weight"
            accessibilityState={{ selected: isBodyWeight }}
            onPress={toggleBodyWeight}
            style={[styles.bodyWeightOption, isBodyWeight && styles.bodyWeightOptionSelected]}>
            <View
              style={[
                styles.bodyWeightCheckbox,
                isBodyWeight && styles.bodyWeightCheckboxSelected,
              ]}>
              {isBodyWeight ? <Text style={styles.bodyWeightCheckmark}>✓</Text> : null}
            </View>
            <Text
              style={[
                styles.bodyWeightOptionText,
                isBodyWeight && styles.bodyWeightOptionTextSelected,
              ]}>
              Body weight (0 {unit})
            </Text>
          </Pressable>

          <View style={styles.weightControl}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Subtract ${step} ${unit}`}
              onPress={() => adjustWeight(-step)}
              style={({ pressed }) => [styles.stepperButton, pressed && styles.buttonPressed]}>
              <Text style={styles.stepperText}>−</Text>
            </Pressable>
            <TextInput
              value={weight}
              onChangeText={(value) => {
                setWeight(value);
                setIsBodyWeight(false);
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor="#647084"
              style={styles.weightInput}
              accessibilityLabel={`Max weight in ${unit}`}
              returnKeyType="done"
            />
            <Text style={styles.weightUnit}>{unit}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Add ${step} ${unit}`}
              onPress={() => adjustWeight(step)}
              style={({ pressed }) => [styles.stepperButton, pressed && styles.buttonPressed]}>
              <Text style={styles.stepperText}>+</Text>
            </Pressable>
          </View>

          <View style={styles.repsHeading}>
            <Text style={styles.fieldLabel}>REPS</Text>
            <Text style={styles.optionalLabel}>OPTIONAL</Text>
          </View>
          <View style={styles.repsOptions}>
            {repOptions.map((option) => {
              const isRange = option === '<6' || option === '>12';
              const selected = isRange ? repRange === option : reps === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    if (isRange) {
                      setReps('');
                      setRepRange(selected ? null : option);
                    } else {
                      setRepRange(null);
                      setReps(selected ? '' : option);
                    }
                  }}
                  style={[styles.repPill, selected && styles.repPillSelected]}>
                  <Text style={[styles.repText, selected && styles.repTextSelected]}>{option}</Text>
                </Pressable>
              );
            })}
            <TextInput
              value={repOptions.some((option) => option === reps) || repRange !== null ? '' : reps}
              onChangeText={(value) => {
                setReps(value);
                setRepRange(null);
              }}
              keyboardType="number-pad"
              placeholder="Other"
              placeholderTextColor="#758195"
              style={styles.customRepsInput}
              accessibilityLabel="Custom reps, optional"
              returnKeyType="done"
            />
          </View>

          {error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          ) : null}
          {message ? (
            <Text accessibilityLiveRegion="polite" style={styles.successText}>
              {message}
            </Text>
          ) : null}

          <Text style={styles.stepLabel}>STEP 3 OF 3</Text>
          <Pressable
            accessibilityRole="button"
            onPress={saveSet}
            style={({ pressed }) => [styles.recordButton, pressed && styles.recordButtonPressed]}>
            <Text style={styles.recordButtonText}>Record Max</Text>
            <Text style={styles.recordButtonIcon}>↗</Text>
          </Pressable>
        </View>
      </ScrollView>

      <Modal
        transparent
        visible={exerciseToArchive !== null}
        animationType="fade"
        onRequestClose={() => {
          setExerciseToArchive(null);
          setError('');
        }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>Remove this exercise?</Text>
            <Text style={styles.confirmText}>
              {exerciseToArchive?.name} will be hidden from the logger. Its existing sets will stay
              in History.
            </Text>
            {error ? <Text style={styles.modalErrorText}>{error}</Text> : null}
            <View style={styles.confirmActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setExerciseToArchive(null);
                  setError('');
                }}
                style={styles.cancelButton}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={archiveExercise}
                style={styles.confirmRemoveButton}>
                <Text style={styles.confirmRemoveText}>Remove</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#080d16',
  },
  header: {
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 15,
  },
  eyebrow: {
    color: '#83f0bd',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  title: {
    color: '#f5f7fb',
    fontSize: 25,
    fontWeight: '800',
    marginTop: 3,
  },
  todayBadge: {
    height: 36,
    justifyContent: 'center',
    borderRadius: 18,
    paddingHorizontal: 13,
    borderColor: '#243145',
    borderWidth: 1,
    backgroundColor: '#111927',
  },
  todayText: {
    color: '#aeb9ca',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  segmentedControlWrap: {
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  segmentedControl: {
    flexDirection: 'row',
    padding: 5,
    borderRadius: 16,
    backgroundColor: '#121a28',
    borderColor: '#202c3d',
    borderWidth: 1,
  },
  segment: {
    minHeight: 48,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  segmentSelected: {
    backgroundColor: '#83f0bd',
  },
  segmentText: {
    color: '#aeb9ca',
    fontSize: 14,
    fontWeight: '800',
  },
  segmentTextSelected: {
    color: '#092218',
  },
  scroll: {
    flex: 1,
  },
  content: {
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 112,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 11,
    marginTop: 9,
  },
  sectionTitle: {
    color: '#eff3f9',
    fontSize: 16,
    fontWeight: '800',
  },
  manageButton: {
    minWidth: 48,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  manageButtonText: {
    color: '#83f0bd',
    fontSize: 12,
    fontWeight: '800',
  },
  stepLabel: {
    color: '#758195',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  searchInput: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: '#111927',
    color: '#f5f7fb',
    fontSize: 14,
  },
  exerciseChips: {
    gap: 8,
    paddingVertical: 11,
    minHeight: 62,
  },
  exerciseChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 13,
    backgroundColor: '#111927',
    overflow: 'hidden',
  },
  exerciseChipSelected: {
    borderColor: '#83f0bd',
    backgroundColor: '#173328',
  },
  exerciseChipText: {
    color: '#b3bdcc',
    fontSize: 12,
    fontWeight: '700',
  },
  exerciseChipTextSelected: {
    color: '#9ff3c9',
  },
  exerciseSelectButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 15,
  },
  removeExerciseButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: '#354257',
  },
  removeExerciseText: {
    color: '#ff938a',
    fontSize: 23,
    fontWeight: '500',
    lineHeight: 26,
  },
  noMatches: {
    color: '#8793a7',
    fontSize: 12,
    alignSelf: 'center',
  },
  customExerciseRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 7,
  },
  customExerciseInput: {
    minHeight: 48,
    flex: 1,
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 13,
    paddingHorizontal: 13,
    backgroundColor: '#0e1521',
    color: '#f5f7fb',
    fontSize: 13,
  },
  addButton: {
    minWidth: 64,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#263347',
  },
  addButtonText: {
    color: '#f5f7fb',
    fontSize: 13,
    fontWeight: '800',
  },
  focusCard: {
    padding: 16,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#253247',
    backgroundColor: '#111927',
    marginBottom: 12,
  },
  focusEyebrow: {
    color: '#83f0bd',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  focusTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '800',
    marginTop: 4,
  },
  recordSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
  },
  recordMetric: {
    flex: 1,
  },
  recordLabel: {
    color: '#83f0bd',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  recordDate: {
    color: '#aeb9ca',
    fontSize: 10,
    marginTop: 4,
  },
  recordValue: {
    color: '#f5f7fb',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  recordDivider: {
    width: 1,
    height: 48,
    marginHorizontal: 14,
    backgroundColor: '#354257',
  },
  loggerCard: {
    borderRadius: 20,
    borderColor: '#263347',
    borderWidth: 1,
    padding: 16,
    backgroundColor: '#111927',
  },
  loggerHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    color: '#dce4ef',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  fieldHint: {
    color: '#758195',
    fontSize: 11,
    marginTop: 4,
  },
  unitToggle: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    backgroundColor: '#080d16',
  },
  unitOption: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  unitOptionSelected: {
    backgroundColor: '#263347',
  },
  unitText: {
    color: '#8793a7',
    fontSize: 12,
    fontWeight: '800',
  },
  unitTextSelected: {
    color: '#fff',
  },
  weightControl: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    gap: 8,
  },
  bodyWeightOption: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#0c131e',
  },
  bodyWeightOptionSelected: {
    borderColor: '#83f0bd',
    backgroundColor: '#173328',
  },
  bodyWeightCheckbox: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#758195',
  },
  bodyWeightCheckboxSelected: {
    borderColor: '#83f0bd',
    backgroundColor: '#83f0bd',
  },
  bodyWeightCheckmark: {
    color: '#092218',
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 15,
  },
  bodyWeightOptionText: {
    color: '#aeb9ca',
    fontSize: 12,
    fontWeight: '700',
  },
  bodyWeightOptionTextSelected: {
    color: '#9ff3c9',
  },
  stepperButton: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: '#202c3d',
  },
  stepperText: {
    color: '#f5f7fb',
    fontSize: 26,
    fontWeight: '600',
    lineHeight: 29,
  },
  weightInput: {
    flex: 1,
    minWidth: 52,
    height: 56,
    padding: 0,
    color: '#f8fafc',
    fontSize: 39,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  weightUnit: {
    color: '#aeb9ca',
    fontSize: 14,
    fontWeight: '700',
    marginRight: 4,
  },
  repsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
    marginBottom: 9,
  },
  optionalLabel: {
    color: '#758195',
    fontSize: 9,
    fontWeight: '800',
  },
  repsOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 17,
  },
  repPill: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 12,
    backgroundColor: '#0c131e',
  },
  repPillSelected: {
    borderColor: '#83f0bd',
    backgroundColor: '#173328',
  },
  repText: {
    color: '#aeb9ca',
    fontSize: 12,
    fontWeight: '800',
  },
  repTextSelected: {
    color: '#9ff3c9',
  },
  customRepsInput: {
    minWidth: 72,
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 12,
    paddingHorizontal: 10,
    backgroundColor: '#0c131e',
    color: '#fff',
    fontSize: 12,
    textAlign: 'center',
  },
  errorText: {
    color: '#ff938a',
    fontSize: 12,
    marginBottom: 11,
  },
  successText: {
    color: '#9ff3c9',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 12,
  },
  recordButton: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: '#83f0bd',
    marginTop: 9,
    gap: 8,
  },
  recordButtonPressed: {
    backgroundColor: '#64dca3',
  },
  recordButtonText: {
    color: '#092218',
    fontSize: 15,
    fontWeight: '900',
  },
  recordButtonIcon: {
    color: '#092218',
    fontSize: 18,
    fontWeight: '800',
  },
  buttonPressed: {
    opacity: 0.75,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  confirmCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#354257',
    backgroundColor: '#111927',
    padding: 20,
  },
  confirmTitle: {
    color: '#f5f7fb',
    fontSize: 18,
    fontWeight: '800',
  },
  confirmText: {
    color: '#aeb9ca',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
  },
  modalErrorText: {
    color: '#ff938a',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 20,
  },
  cancelButton: {
    minWidth: 90,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#202c3d',
  },
  cancelButtonText: {
    color: '#dce4ef',
    fontSize: 13,
    fontWeight: '800',
  },
  confirmRemoveButton: {
    minWidth: 90,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#a83d42',
  },
  confirmRemoveText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
  },
});

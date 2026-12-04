import { asc, eq } from 'drizzle-orm';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getDatabase } from '../../../db/client';
import { exercises, type RepRange, type WeightUnit, workoutSets } from '../../../db/schema';
import {
  createWorkoutCsv,
  importWorkoutCsvRows,
  parseWorkoutCsv,
  type WorkoutCsvPreview,
  type WorkoutCsvSet,
} from '../../utils/workout-csv';
import { compareProgressSets } from '../../utils/progress';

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
  repsRange: RepRange | null;
  notes: string | null;
  loggedAt: Date;
  isProgressPr: boolean;
}

const repOptions = ['<6', '6', '8', '10', '12', '>12'] as const;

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
      repsRange: workoutSets.repsRange,
      notes: workoutSets.notes,
      loggedAt: workoutSets.loggedAt,
    })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .orderBy(asc(workoutSets.loggedAt), asc(workoutSets.id))
    .all();

  const bestByExercise = new Map<
    number,
    (typeof chronologicalSets)[number]
  >();
  const entries = chronologicalSets.map((set) => {
    const previousBest = bestByExercise.get(set.exerciseId);
    const isProgressPr = previousBest === undefined || compareProgressSets(set, previousBest) > 0;
    if (isProgressPr) bestByExercise.set(set.exerciseId, set);
    return { ...set, isProgressPr };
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

function getCalendarWeeks(month: Date): (number | null)[][] {
  const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const days: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: dayCount }, (_, index) => index + 1),
  ];
  while (days.length % 7 !== 0) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, index) => days.slice(index * 7, index * 7 + 7));
}

function withDate(original: Date, year: number, month: number, day: number): Date {
  return new Date(
    year,
    month,
    day,
    original.getHours(),
    original.getMinutes(),
    original.getSeconds(),
    original.getMilliseconds(),
  );
}

function formatWeight(weight: number): string {
  return Number(weight.toFixed(1)).toString();
}

function loadAllSetsForCsv(): WorkoutCsvSet[] {
  return getDatabase()
    .select({
      date: workoutSets.loggedAt,
      exercise: exercises.name,
      workoutType: exercises.muscleGroup,
      weight: workoutSets.weight,
      unit: workoutSets.unit,
      reps: workoutSets.reps,
      repsRange: workoutSets.repsRange,
      notes: workoutSets.notes,
    })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .orderBy(asc(workoutSets.loggedAt), asc(workoutSets.id))
    .all()
    .map((set) => {
      if (set.workoutType !== 'Push' && set.workoutType !== 'Pull' && set.workoutType !== 'Legs') {
        throw new Error(`Unknown workout type "${set.workoutType}" cannot be exported.`);
      }

      return { ...set, workoutType: set.workoutType };
    });
}

function downloadCsvInBrowser(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function HistoryScreen() {
  const [exerciseList, setExerciseList] = useState<Exercise[]>([]);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [workoutFilter, setWorkoutFilter] = useState<WorkoutFilter>('All');
  const [exerciseFilter, setExerciseFilter] = useState<number | 'all'>('all');
  const [error, setError] = useState('');
  const [editingEntry, setEditingEntry] = useState<HistoryEntry | null>(null);
  const [editWeight, setEditWeight] = useState('');
  const [editReps, setEditReps] = useState('');
  const [editRepRange, setEditRepRange] = useState<RepRange | null>(null);
  const [editDate, setEditDate] = useState<Date | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [editError, setEditError] = useState('');
  const [deletingEntry, setDeletingEntry] = useState<HistoryEntry | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [csvPreview, setCsvPreview] = useState<WorkoutCsvPreview | null>(null);
  const [csvBusy, setCsvBusy] = useState<'import' | 'export' | null>(null);
  const [csvError, setCsvError] = useState('');
  const [csvStatus, setCsvStatus] = useState('');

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
  const calendarWeeks = getCalendarWeeks(calendarMonth);
  const filteredEntries = entries.filter(
    (entry) =>
      (workoutFilter === 'All' || entry.workoutType === workoutFilter) &&
      (exerciseFilter === 'all' || entry.exerciseId === exerciseFilter),
  );

  function chooseWorkoutFilter(filter: WorkoutFilter) {
    setWorkoutFilter(filter);
    setExerciseFilter('all');
  }

  function openEdit(entry: HistoryEntry) {
    setEditingEntry(entry);
    setEditWeight(String(entry.weight));
    setEditReps(entry.reps === null ? '' : String(entry.reps));
    setEditRepRange(entry.repsRange);
    setEditDate(entry.loggedAt);
    setCalendarMonth(new Date(entry.loggedAt.getFullYear(), entry.loggedAt.getMonth(), 1));
    setShowDatePicker(false);
    setEditError('');
  }

  function closeEdit() {
    setEditingEntry(null);
    setShowDatePicker(false);
    setEditError('');
  }

  function saveEdit() {
    if (!editingEntry) return;

    const parsedWeight = Number(editWeight);
    const parsedReps = editReps.trim() === '' ? null : Number(editReps);
    if (editWeight.trim() === '' || !Number.isFinite(parsedWeight) || parsedWeight < 0) {
      setEditError('Enter a weight of zero or more.');
      return;
    }
    if (parsedReps !== null && (!Number.isInteger(parsedReps) || parsedReps <= 0)) {
      setEditError('Reps must be a whole number greater than zero.');
      return;
    }
    if (!editDate) {
      setEditError('Select a valid date.');
      return;
    }

    try {
      getDatabase()
        .update(workoutSets)
        .set({
          weight: parsedWeight,
          reps: parsedReps,
          repsRange: editRepRange,
          loggedAt: editDate,
        })
        .where(eq(workoutSets.id, editingEntry.id))
        .run();

      const history = loadHistory();
      setExerciseList(history.exercises);
      setEntries(history.entries);
      closeEdit();
    } catch (caughtError) {
      setEditError(
        caughtError instanceof Error ? caughtError.message : 'Unable to update this history entry.',
      );
    }
  }

  function openDelete(entry: HistoryEntry) {
    setDeletingEntry(entry);
    setDeleteError('');
  }

  function closeDelete() {
    setDeletingEntry(null);
    setDeleteError('');
  }

  function deleteEntry() {
    if (!deletingEntry) return;

    try {
      getDatabase()
        .delete(workoutSets)
        .where(eq(workoutSets.id, deletingEntry.id))
        .run();
    } catch (caughtError) {
      setDeleteError(
        caughtError instanceof Error ? caughtError.message : 'Unable to delete this history entry.',
      );
      return;
    }

    const deletedId = deletingEntry.id;
    closeDelete();
    setEntries((currentEntries) => currentEntries.filter((entry) => entry.id !== deletedId));
    try {
      const history = loadHistory();
      setExerciseList(history.exercises);
      setEntries(history.entries);
      setError('');
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? `Entry deleted, but history could not be refreshed: ${caughtError.message}`
          : 'Entry deleted, but history could not be refreshed.',
      );
    }
  }

  async function exportCsv() {
    setCsvBusy('export');
    setCsvError('');
    setCsvStatus('');

    try {
      const sets = loadAllSetsForCsv();
      if (sets.length === 0) {
        setCsvStatus('There are no workout entries to export yet.');
        return;
      }

      const csv = createWorkoutCsv(sets);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `gym-pr-tracker-${timestamp}.csv`;
      if (Platform.OS === 'web') {
        downloadCsvInBrowser(csv, filename);
        setCsvStatus(`Downloaded ${sets.length} workout entries to your browser's download location.`);
        return;
      }

      if (Platform.OS === 'android' && Number(Platform.Version) >= 30) {
        const FileSystem = await import('expo-file-system/legacy');
        const directory = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!directory.granted) {
          setCsvStatus('Folder selection canceled. No CSV was saved.');
          return;
        }

        const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
          directory.directoryUri,
          filename.replace(/\.csv$/i, ''),
          'text/csv',
        );
        await FileSystem.writeAsStringAsync(fileUri, csv, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        setCsvStatus(`Saved ${sets.length} workout entries to the selected folder.`);
        return;
      }

      const [{ File, Paths }, Sharing] = await Promise.all([
        import('expo-file-system'),
        import('expo-sharing'),
      ]);
      const file = new File(Paths.cache, filename);
      await file.write(csv);
      await Sharing.shareAsync(file.uri, {
        dialogTitle: 'Export workout history',
        mimeType: 'text/csv',
        UTI: 'public.comma-separated-values-text',
      });
      setCsvStatus(
        Platform.OS === 'ios'
          ? 'Choose "Save to Files" in the share menu to save a local copy.'
          : 'Choose a destination in the share menu to save a local copy.',
      );
    } catch (caughtError) {
      setCsvError(
        caughtError instanceof Error ? caughtError.message : 'Unable to export workout history.',
      );
    } finally {
      setCsvBusy(null);
    }
  }

  async function chooseCsvToImport() {
    setCsvBusy('import');
    setCsvError('');
    setCsvStatus('');

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset.name.toLowerCase().endsWith('.csv') && !asset.mimeType?.includes('csv')) {
        throw new Error('Choose a .csv file to import.');
      }

      let csv: string;
      if (Platform.OS === 'web') {
        if (!asset.file) throw new Error('The selected CSV file could not be read in this browser.');
        csv = await asset.file.text();
      } else {
        const { File } = await import('expo-file-system');
        csv = await new File(asset.uri).text();
      }

      setCsvPreview(parseWorkoutCsv(csv));
    } catch (caughtError) {
      setCsvError(caughtError instanceof Error ? caughtError.message : 'Unable to read this CSV file.');
    } finally {
      setCsvBusy(null);
    }
  }

  function closeCsvPreview() {
    setCsvPreview(null);
    setCsvError('');
  }

  function confirmCsvImport() {
    if (!csvPreview || csvPreview.invalidCount > 0 || csvPreview.rows.length === 0) return;

    let result;
    try {
      result = importWorkoutCsvRows(csvPreview.rows);
    } catch (caughtError) {
      setCsvError(
        caughtError instanceof Error ? caughtError.message : 'Unable to import workout history.',
      );
      return;
    }

    closeCsvPreview();
    const newExerciseSummary =
      result.exercisesAdded === 1 ? '1 new exercise' : `${result.exercisesAdded} new exercises`;
    setCsvStatus(
      `Imported ${result.imported} entries; added ${newExerciseSummary}; skipped ${result.duplicates} exact duplicates.`,
    );
    try {
      const history = loadHistory();
      setExerciseList(history.exercises);
      setEntries(history.entries);
      setError('');
    } catch (caughtError) {
      setCsvError(
        caughtError instanceof Error
          ? `Import succeeded, but history could not be refreshed: ${caughtError.message}`
          : 'Import succeeded, but history could not be refreshed.',
      );
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>YOUR TRAINING LOG</Text>
        <Text style={styles.title}>History</Text>
        <Text style={styles.subtitle}>Recent lifts, records, and the work behind them.</Text>

        <View style={styles.csvCard}>
          <Text style={styles.csvTitle}>CSV backup</Text>
          <Text style={styles.csvDescription}>
            Save a local copy of your workout history or import a CSV backup. Android lets you pick
            a folder on Android 11 and newer. On iOS and older Android, choose a local destination
            from the share menu. Imports add entries without replacing existing data.
          </Text>
          <View style={styles.csvActions}>
            <Pressable
              accessibilityRole="button"
              disabled={csvBusy !== null}
              onPress={chooseCsvToImport}
              style={[styles.csvButton, csvBusy !== null && styles.csvButtonDisabled]}>
              <Text style={styles.csvButtonText}>
                {csvBusy === 'import' ? 'Choose CSV…' : 'Import CSV'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={csvBusy !== null}
              onPress={exportCsv}
              style={[styles.csvButton, styles.csvExportButton, csvBusy !== null && styles.csvButtonDisabled]}>
              <Text style={[styles.csvButtonText, styles.csvExportButtonText]}>
                {csvBusy === 'export' ? 'Preparing…' : 'Export CSV'}
              </Text>
            </Pressable>
          </View>
          {csvError ? (
            <Text accessibilityRole="alert" style={styles.csvError}>
              {csvError}
            </Text>
          ) : csvStatus ? (
            <Text accessibilityLiveRegion="polite" style={styles.csvStatus}>
              {csvStatus}
            </Text>
          ) : null}
        </View>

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
                    {entry.isProgressPr ? (
                      <View style={styles.prBadge}>
                        <Text style={styles.prBadgeText}>NEW PR</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                <View style={styles.resultRow}>
                  <Text style={styles.weight}>
                    {entry.weight === 0 ? 'Bodyweight' : `${formatWeight(entry.weight)} ${entry.unit}`}
                  </Text>
                  {entry.repsRange ? (
                    <Text style={styles.reps}>× {entry.repsRange} reps</Text>
                  ) : entry.reps ? (
                    <Text style={styles.reps}>× {entry.reps} reps</Text>
                  ) : null}
                </View>
                {entry.notes ? <Text style={styles.notes}>{entry.notes}</Text> : null}
                <View style={styles.entryActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openEdit(entry)}
                    style={styles.editButton}>
                    <Text style={styles.editButtonText}>Edit</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${entry.exerciseName} history entry`}
                    onPress={() => openDelete(entry)}
                    style={styles.deleteButton}>
                    <Text style={styles.deleteButtonText}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal
        transparent
        visible={editingEntry !== null}
        animationType="fade"
        onRequestClose={closeEdit}>
        <View style={styles.modalBackdrop}>
          <View style={styles.editCard}>
            {showDatePicker ? (
              <>
                <Text style={styles.editTitle}>Select date</Text>
                <Text style={styles.editExercise}>{editingEntry?.exerciseName}</Text>
                <View style={styles.calendarHeader}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Previous month"
                    onPress={() =>
                      setCalendarMonth(
                        (month) => new Date(month.getFullYear(), month.getMonth() - 1, 1),
                      )
                    }
                    style={styles.calendarMonthButton}>
                    <Text style={styles.calendarMonthButtonText}>Previous</Text>
                  </Pressable>
                  <Text style={styles.calendarMonth}>
                    {calendarMonth.toLocaleDateString(undefined, {
                      month: 'long',
                      year: 'numeric',
                    })}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Next month"
                    onPress={() =>
                      setCalendarMonth(
                        (month) => new Date(month.getFullYear(), month.getMonth() + 1, 1),
                      )
                    }
                    style={styles.calendarMonthButton}>
                    <Text style={styles.calendarMonthButtonText}>Next</Text>
                  </Pressable>
                </View>
                <View style={styles.calendarWeek}>
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((weekday) => (
                    <Text key={weekday} style={styles.calendarWeekday}>
                      {weekday}
                    </Text>
                  ))}
                </View>
                {calendarWeeks.map((week, weekIndex) => (
                  <View key={weekIndex} style={styles.calendarWeek}>
                    {week.map((day, dayIndex) => {
                      if (day === null) {
                        return <View key={`empty-${dayIndex}`} style={styles.calendarDayCell} />;
                      }

                      const selected =
                        editDate?.getFullYear() === calendarMonth.getFullYear() &&
                        editDate.getMonth() === calendarMonth.getMonth() &&
                        editDate.getDate() === day;
                      return (
                        <Pressable
                          key={day}
                          accessibilityRole="button"
                          accessibilityLabel={new Date(
                            calendarMonth.getFullYear(),
                            calendarMonth.getMonth(),
                            day,
                          ).toLocaleDateString(undefined, {
                            month: 'long',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                          accessibilityState={{ selected }}
                          onPress={() => {
                            if (!editingEntry) return;
                            setEditDate(
                              withDate(
                                editingEntry.loggedAt,
                                calendarMonth.getFullYear(),
                                calendarMonth.getMonth(),
                                day,
                              ),
                            );
                            setShowDatePicker(false);
                            setEditError('');
                          }}
                          style={[
                            styles.calendarDayCell,
                            selected && styles.calendarDaySelected,
                          ]}>
                          <Text
                            style={[
                              styles.calendarDayText,
                              selected && styles.calendarDayTextSelected,
                            ]}>
                            {day}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
                <View style={styles.editActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowDatePicker(false)}
                    style={styles.cancelButton}>
                    <Text style={styles.cancelButtonText}>Back</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.editTitle}>Edit entry</Text>
                <Text style={styles.editExercise}>{editingEntry?.exerciseName}</Text>

                <Text style={styles.editFieldLabel}>Date</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Choose date, currently ${
                    editDate?.toLocaleDateString() ?? 'not selected'
                  }`}
                  onPress={() => setShowDatePicker(true)}
                  style={styles.datePickerButton}>
                  <Text style={styles.datePickerButtonText}>
                    {editDate?.toLocaleDateString(undefined, {
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    }) ?? 'Select date'}
                  </Text>
                  <Text style={styles.datePickerButtonHint}>Choose</Text>
                </Pressable>

                <Text style={styles.editFieldLabel}>Weight ({editingEntry?.unit})</Text>
                <TextInput
                  value={editWeight}
                  onChangeText={setEditWeight}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="#647084"
                  style={styles.editInput}
                  accessibilityLabel={`Weight in ${editingEntry?.unit ?? 'selected unit'}`}
                  returnKeyType="done"
                />

                <Text style={styles.editFieldLabel}>Reps (optional)</Text>
                <View style={styles.editRepOptions}>
                  {repOptions.map((option) => {
                    const isRange = option === '<6' || option === '>12';
                    const selected = isRange
                      ? editRepRange === option
                      : editReps === option && editRepRange === null;
                    return (
                      <Pressable
                        key={option}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => {
                          if (isRange) {
                            setEditReps('');
                            setEditRepRange(selected ? null : option);
                          } else {
                            setEditReps(selected ? '' : option);
                            setEditRepRange(null);
                          }
                        }}
                        style={[styles.editRepOption, selected && styles.editRepOptionSelected]}>
                        <Text
                          style={[
                            styles.editRepOptionText,
                            selected && styles.editRepOptionTextSelected,
                          ]}>
                          {option}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  value={editReps}
                  onChangeText={(value) => {
                    setEditReps(value);
                    setEditRepRange(null);
                  }}
                  keyboardType="number-pad"
                  placeholder="Reps"
                  placeholderTextColor="#647084"
                  style={styles.editInput}
                  accessibilityLabel="Reps, optional"
                  returnKeyType="done"
                />

                {editError ? (
                  <Text accessibilityRole="alert" style={styles.editError}>
                    {editError}
                  </Text>
                ) : null}

                <View style={styles.editActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={closeEdit}
                    style={styles.cancelButton}>
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={saveEdit}
                    style={styles.saveButton}>
                    <Text style={styles.saveButtonText}>Save</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal
        transparent
        visible={deletingEntry !== null}
        animationType="fade"
        onRequestClose={closeDelete}>
        <View style={styles.modalBackdrop}>
          <View style={styles.editCard}>
            <Text style={styles.editTitle}>Delete this entry?</Text>
            <Text style={styles.editExercise}>
              {deletingEntry?.exerciseName} · {deletingEntry?.workoutType} day
            </Text>
            <Text style={styles.deleteConfirmText}>
              This workout history entry will be permanently deleted.
            </Text>

            {deleteError ? (
              <Text accessibilityRole="alert" style={styles.editError}>
                {deleteError}
              </Text>
            ) : null}

            <View style={styles.editActions}>
              <Pressable
                accessibilityRole="button"
                onPress={closeDelete}
                style={styles.cancelButton}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={deleteEntry}
                style={styles.deleteConfirmButton}>
                <Text style={styles.deleteConfirmButtonText}>Delete</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        transparent
        visible={csvPreview !== null}
        animationType="fade"
        onRequestClose={closeCsvPreview}>
        <View style={styles.modalBackdrop}>
          <View style={styles.csvPreviewCard}>
            <Text style={styles.editTitle}>Review CSV import</Text>
            <Text style={styles.editExercise}>
              {csvPreview?.rows.length ?? 0} valid entries from {csvPreview?.totalRows ?? 0} rows
            </Text>
            <Text style={styles.csvPreviewHint}>
              Existing data stays in place. Exact duplicate entries will be skipped.
            </Text>

            {csvPreview?.rows.slice(0, 5).map((row, index) => (
              <Text key={`${row.date.toISOString()}-${index}`} style={styles.csvPreviewRow}>
                {row.date.toLocaleDateString()} · {row.exercise} · {row.workoutType} ·{' '}
                {row.weight === 0 ? 'Bodyweight' : `${row.weight} ${row.unit}`}
                {row.repsRange
                  ? ` × ${row.repsRange}`
                  : row.reps === null
                    ? ''
                    : ` × ${row.reps}`}
              </Text>
            ))}

            {csvPreview?.totalRows === 0 ? (
              <Text style={styles.csvError}>The CSV has no workout entries.</Text>
            ) : null}
            {csvPreview && csvPreview.errors.length > 0 ? (
              <ScrollView style={styles.csvErrors}>
                {csvPreview.errors.map((rowError) => (
                  <Text key={rowError} style={styles.csvError}>
                    {rowError}
                  </Text>
                ))}
              </ScrollView>
            ) : null}
            {csvError ? (
              <Text accessibilityRole="alert" style={styles.csvError}>
                {csvError}
              </Text>
            ) : null}

            <View style={styles.editActions}>
              <Pressable
                accessibilityRole="button"
                onPress={closeCsvPreview}
                style={styles.cancelButton}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={
                  !csvPreview ||
                  csvPreview.rows.length === 0 ||
                  csvPreview.invalidCount > 0
                }
                onPress={confirmCsvImport}
                style={[
                  styles.saveButton,
                  (!csvPreview ||
                    csvPreview.rows.length === 0 ||
                    csvPreview.invalidCount > 0) &&
                    styles.csvButtonDisabled,
                ]}>
                <Text style={styles.saveButtonText}>Import entries</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  csvCard: {
    padding: 16,
    marginBottom: 12,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#263347',
    backgroundColor: '#111927',
  },
  csvTitle: {
    color: '#f5f7fb',
    fontSize: 15,
    fontWeight: '800',
  },
  csvDescription: {
    color: '#aeb9ca',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  csvActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  csvButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#202c3d',
  },
  csvButtonDisabled: {
    opacity: 0.5,
  },
  csvButtonText: {
    color: '#dce4ef',
    fontSize: 12,
    fontWeight: '800',
  },
  csvExportButton: {
    backgroundColor: '#173328',
  },
  csvExportButtonText: {
    color: '#9ff3c9',
  },
  csvError: {
    color: '#ff938a',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  csvStatus: {
    color: '#9ff3c9',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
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
  entryActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 12,
  },
  editButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: '#202c3d',
  },
  editButtonText: {
    color: '#dce4ef',
    fontSize: 12,
    fontWeight: '800',
  },
  deleteButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#663d46',
    backgroundColor: '#34202a',
  },
  deleteButtonText: {
    color: '#ffb1b1',
    fontSize: 12,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  editCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#354257',
    backgroundColor: '#111927',
    padding: 20,
  },
  csvPreviewCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#354257',
    backgroundColor: '#111927',
    padding: 20,
  },
  csvPreviewHint: {
    color: '#aeb9ca',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 10,
  },
  csvPreviewRow: {
    color: '#dce4ef',
    fontSize: 12,
    lineHeight: 18,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#263347',
  },
  csvErrors: {
    maxHeight: 150,
    marginTop: 8,
  },
  editTitle: {
    color: '#f5f7fb',
    fontSize: 18,
    fontWeight: '800',
  },
  editExercise: {
    color: '#aeb9ca',
    fontSize: 14,
    marginTop: 6,
    marginBottom: 16,
  },
  deleteConfirmText: {
    color: '#aeb9ca',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 8,
  },
  editFieldLabel: {
    color: '#aeb9ca',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
  },
  datePickerButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 12,
    paddingHorizontal: 13,
    marginBottom: 14,
    backgroundColor: '#0c131e',
  },
  datePickerButtonText: {
    color: '#fff',
    fontSize: 15,
  },
  datePickerButtonHint: {
    color: '#9ff3c9',
    fontSize: 12,
    fontWeight: '700',
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  calendarMonthButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  calendarMonthButtonText: {
    color: '#9ff3c9',
    fontSize: 12,
    fontWeight: '700',
  },
  calendarMonth: {
    color: '#f5f7fb',
    fontSize: 15,
    fontWeight: '800',
  },
  calendarWeek: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  calendarWeekday: {
    flex: 1,
    color: '#aeb9ca',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 8,
  },
  calendarDayCell: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDaySelected: {
    borderRadius: 20,
    backgroundColor: '#173328',
  },
  calendarDayText: {
    color: '#dce4ef',
    fontSize: 14,
  },
  calendarDayTextSelected: {
    color: '#9ff3c9',
    fontWeight: '800',
  },
  editRepOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 10,
  },
  editRepOption: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 12,
    backgroundColor: '#0c131e',
    paddingHorizontal: 8,
  },
  editRepOptionSelected: {
    borderColor: '#83f0bd',
    backgroundColor: '#173328',
  },
  editRepOptionText: {
    color: '#aeb9ca',
    fontSize: 12,
    fontWeight: '800',
  },
  editRepOptionTextSelected: {
    color: '#9ff3c9',
  },
  editInput: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#263347',
    borderRadius: 12,
    paddingHorizontal: 13,
    marginBottom: 14,
    backgroundColor: '#0c131e',
    color: '#fff',
    fontSize: 15,
  },
  editError: {
    color: '#ff938a',
    fontSize: 12,
    lineHeight: 18,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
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
  saveButton: {
    minWidth: 90,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#83f0bd',
  },
  saveButtonText: {
    color: '#092218',
    fontSize: 13,
    fontWeight: '900',
  },
  deleteConfirmButton: {
    minWidth: 90,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#a83d42',
  },
  deleteConfirmButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '900',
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

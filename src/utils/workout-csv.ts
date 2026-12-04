import { getDatabase } from '../../db/client';
import { exercises, type RepRange, type WeightUnit, workoutSets } from '../../db/schema';

export type WorkoutType = 'Push' | 'Pull' | 'Legs';

export interface WorkoutCsvSet {
  date: Date;
  exercise: string;
  workoutType: WorkoutType;
  weight: number;
  unit: WeightUnit;
  reps: number | null;
  repsRange: RepRange | null;
  notes: string | null;
}

export interface WorkoutCsvPreview {
  rows: WorkoutCsvSet[];
  errors: string[];
  invalidCount: number;
  totalRows: number;
}

export interface WorkoutCsvImportResult {
  imported: number;
  duplicates: number;
  exercisesAdded: number;
}

const headers = [
  'date',
  'exercise',
  'workout_type',
  'weight',
  'unit',
  'reps',
  'rep_range',
  'notes',
] as const;
const maxDisplayedErrors = 8;

function escapeCsvField(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function createWorkoutCsv(sets: WorkoutCsvSet[]): string {
  const rows = sets.map((set) => [
    set.date.toISOString(),
    set.exercise,
    set.workoutType,
    String(set.weight),
    set.unit,
    set.reps === null ? '' : String(set.reps),
    set.repsRange ?? '',
    set.notes ?? '',
  ]);

  return `${[headers, ...rows]
    .map((row) => row.map(escapeCsvField).join(','))
    .join('\r\n')}\r\n`;
}

function readCsvRecords(csv: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let insideQuotes = false;
  let afterQuote = false;

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];

    if (insideQuotes) {
      if (character === '"') {
        if (csv[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          insideQuotes = false;
          afterQuote = true;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === ',') {
      record.push(field);
      field = '';
      afterQuote = false;
      continue;
    }
    if (character === '\r' || character === '\n') {
      record.push(field);
      if (record.some((value) => value.trim() !== '')) records.push(record);
      record = [];
      field = '';
      afterQuote = false;
      if (character === '\r' && csv[index + 1] === '\n') index += 1;
      continue;
    }
    if (character === '"') {
      if (field !== '' || afterQuote) {
        throw new Error('CSV contains a quote in an invalid position.');
      }
      insideQuotes = true;
      continue;
    }
    if (afterQuote && character.trim() !== '') {
      throw new Error('CSV contains extra characters after a quoted field.');
    }
    if (!afterQuote) field += character;
  }

  if (insideQuotes) throw new Error('CSV contains an unclosed quoted field.');
  if (field !== '' || record.length > 0) {
    record.push(field);
    if (record.some((value) => value.trim() !== '')) records.push(record);
  }

  return records;
}

function isWorkoutType(value: string): value is WorkoutType {
  return value === 'Push' || value === 'Pull' || value === 'Legs';
}

function isWeightUnit(value: string): value is WeightUnit {
  return value === 'kg' || value === 'lbs';
}

function isRepRange(value: string): value is RepRange {
  return value === '<6' || value === '>12';
}

function parseWorkoutRow(
  values: string[],
  columnIndexes: Map<string, number>,
): WorkoutCsvSet {
  const getValue = (column: string) => {
    const columnIndex = columnIndexes.get(column);
    return columnIndex === undefined ? '' : (values[columnIndex] ?? '').trim();
  };
  const getRawValue = (column: string) => {
    const columnIndex = columnIndexes.get(column);
    return columnIndex === undefined ? '' : (values[columnIndex] ?? '');
  };

  const dateValue = getValue('date');
  const date = new Date(dateValue);
  if (!dateValue || !Number.isFinite(date.getTime())) {
    throw new Error('Date must be a valid date or timestamp.');
  }

  const exercise = getValue('exercise');
  if (!exercise) throw new Error('Exercise name is required.');

  const workoutTypeValue = getValue('workout_type');
  const normalizedWorkoutType =
    workoutTypeValue.charAt(0).toUpperCase() + workoutTypeValue.slice(1).toLowerCase();
  if (!isWorkoutType(normalizedWorkoutType)) {
    throw new Error('Workout type must be Push, Pull, or Legs.');
  }

  const weightValue = getValue('weight');
  const weight = Number(weightValue);
  if (!weightValue || !Number.isFinite(weight) || weight < 0) {
    throw new Error('Weight must be a number of zero or more.');
  }

  const unitValue = getValue('unit').toLowerCase();
  if (!isWeightUnit(unitValue)) throw new Error('Unit must be kg or lbs.');
  const unit = unitValue;

  const repsValue = getValue('reps');
  const reps = repsValue === '' ? null : Number(repsValue);
  if (reps !== null && (!Number.isInteger(reps) || reps <= 0)) {
    throw new Error('Reps must be a whole number greater than zero.');
  }

  const repsRangeValue = getValue('rep_range');
  const repsRange = repsRangeValue === '' ? null : repsRangeValue;
  if (repsRange !== null && !isRepRange(repsRange)) {
    throw new Error('Rep range must be <6 or >12.');
  }
  if (reps !== null && repsRange !== null) {
    throw new Error('Use either reps or a rep range, not both.');
  }

  return {
    date,
    exercise,
    workoutType: normalizedWorkoutType,
    weight,
    unit,
    reps,
    repsRange,
    notes: getRawValue('notes') || null,
  };
}

export function parseWorkoutCsv(csv: string): WorkoutCsvPreview {
  const records = readCsvRecords(csv.replace(/^\uFEFF/, ''));
  if (records.length === 0) {
    throw new Error('The CSV file is empty.');
  }

  const normalizedHeaders = records[0].map((header) => header.trim().toLowerCase());
  const columnIndexes = new Map(normalizedHeaders.map((header, index) => [header, index]));
  const requiredHeaders = ['date', 'exercise', 'workout_type', 'weight', 'unit'];
  const missingHeaders = requiredHeaders.filter((header) => !columnIndexes.has(header));
  if (missingHeaders.length > 0) {
    throw new Error(`CSV is missing required columns: ${missingHeaders.join(', ')}.`);
  }

  const rows: WorkoutCsvSet[] = [];
  const errors: string[] = [];
  let invalidCount = 0;
  const dataRows = records.slice(1);

  dataRows.forEach((values, index) => {
    try {
      rows.push(parseWorkoutRow(values, columnIndexes));
    } catch (caughtError) {
      invalidCount += 1;
      if (errors.length < maxDisplayedErrors) {
        const message =
          caughtError instanceof Error ? caughtError.message : 'Row contains invalid data.';
        errors.push(`Row ${index + 2}: ${message}`);
      }
    }
  });

  if (invalidCount > errors.length) {
    errors.push(`${invalidCount - errors.length} more invalid rows.`);
  }

  return { rows, errors, invalidCount, totalRows: dataRows.length };
}

function exerciseKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

function setKey(
  exerciseId: number,
  date: Date,
  weight: number,
  unit: WeightUnit,
  reps: number | null,
  repsRange: RepRange | null,
  notes: string | null,
): string {
  return JSON.stringify([
    exerciseId,
    date.getTime(),
    weight,
    unit,
    reps,
    repsRange,
    notes,
  ]);
}

export function importWorkoutCsvRows(rows: WorkoutCsvSet[]): WorkoutCsvImportResult {
  const database = getDatabase();

  return database.transaction((transaction) => {
    const exerciseRows = transaction.select().from(exercises).all();
    const exercisesByName = new Map<string, (typeof exerciseRows)[number][]>();
    for (const exercise of exerciseRows) {
      const key = exerciseKey(exercise.name);
      const matchingExercises = exercisesByName.get(key) ?? [];
      matchingExercises.push(exercise);
      exercisesByName.set(key, matchingExercises);
    }
    const existingSets = transaction
      .select({
        exerciseId: workoutSets.exerciseId,
        weight: workoutSets.weight,
        unit: workoutSets.unit,
        reps: workoutSets.reps,
        repsRange: workoutSets.repsRange,
        notes: workoutSets.notes,
        loggedAt: workoutSets.loggedAt,
      })
      .from(workoutSets)
      .all();
    const existingSetKeys = new Set(
      existingSets.map((set) =>
        setKey(
          set.exerciseId,
          set.loggedAt,
          set.weight,
          set.unit,
          set.reps,
          set.repsRange,
          set.notes,
        ),
      ),
    );

    let imported = 0;
    let duplicates = 0;
    let exercisesAdded = 0;

    for (const row of rows) {
      const currentExerciseKey = exerciseKey(row.exercise);
      const matchingExercises = exercisesByName.get(currentExerciseKey) ?? [];
      let exercise = matchingExercises.find(
        (existingExercise) => existingExercise.muscleGroup === row.workoutType,
      );
      if (!exercise && matchingExercises.length > 0) {
        const existingWorkoutTypes = [
          ...new Set(matchingExercises.map((existingExercise) => existingExercise.muscleGroup)),
        ].join(', ');
        throw new Error(
          `Exercise "${row.exercise}" already belongs to ${existingWorkoutTypes}, but the CSV lists it under ${row.workoutType}.`,
        );
      }
      if (!exercise) {
        exercise = transaction
          .insert(exercises)
          .values({
            name: row.exercise,
            muscleGroup: row.workoutType,
          })
          .returning()
          .get();
        if (!exercise) throw new Error(`Unable to create exercise "${row.exercise}".`);
        matchingExercises.push(exercise);
        exercisesByName.set(currentExerciseKey, matchingExercises);
        exercisesAdded += 1;
      }

      const importedSetKey = setKey(
        exercise.id,
        row.date,
        row.weight,
        row.unit,
        row.reps,
        row.repsRange,
        row.notes,
      );
      if (existingSetKeys.has(importedSetKey)) {
        duplicates += 1;
        continue;
      }

      transaction
        .insert(workoutSets)
        .values({
          exerciseId: exercise.id,
          weight: row.weight,
          unit: row.unit,
          reps: row.reps,
          repsRange: row.repsRange,
          notes: row.notes,
          loggedAt: row.date,
        })
        .run();
      existingSetKeys.add(importedSetKey);
      imported += 1;
    }

    return { imported, duplicates, exercisesAdded };
  });
}

import { sql } from 'drizzle-orm';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export type WeightUnit = 'kg' | 'lbs';
export type RepRange = '<6' | '>12';

export const exercises = sqliteTable('exercises', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  muscleGroup: text('muscle_group').notNull(),
  isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

export const workoutSets = sqliteTable('workout_sets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  exerciseId: integer('exercise_id')
    .notNull()
    .references(() => exercises.id, { onDelete: 'cascade' }),
  weight: real('weight').notNull(),
  reps: integer('reps'),
  repsRange: text('reps_range').$type<RepRange>(),
  unit: text('unit').$type<WeightUnit>().notNull().default('kg'),
  notes: text('notes'),
  loggedAt: integer('logged_at', { mode: 'timestamp_ms' }).notNull(),
});

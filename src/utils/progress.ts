import type { RepRange, WeightUnit } from '../../db/schema';

export interface ProgressSet {
  weight: number;
  unit: WeightUnit;
  reps: number | null;
  repsRange: RepRange | null;
}

function toKilograms(weight: number, unit: WeightUnit): number {
  return unit === 'lbs' ? weight / 2.2046226218 : weight;
}

function repInterval(set: ProgressSet): { minimum: number; maximum: number } | null {
  if (set.reps !== null) return { minimum: set.reps, maximum: set.reps };
  if (set.repsRange === '<6') return { minimum: 1, maximum: 5 };
  if (set.repsRange === '>12') return { minimum: 13, maximum: Number.POSITIVE_INFINITY };
  return null;
}

function compareReps(left: ProgressSet, right: ProgressSet): number {
  const leftInterval = repInterval(left);
  const rightInterval = repInterval(right);
  if (!leftInterval && !rightInterval) return 0;
  if (!leftInterval) return -1;
  if (!rightInterval) return 1;
  if (leftInterval.minimum > rightInterval.maximum) return 1;
  if (leftInterval.maximum < rightInterval.minimum) return -1;
  return 0;
}

export function compareProgressSets(left: ProgressSet, right: ProgressSet): number {
  const weightDifference = toKilograms(left.weight, left.unit) - toKilograms(right.weight, right.unit);
  if (weightDifference !== 0) return weightDifference > 0 ? 1 : -1;

  return compareReps(left, right);
}

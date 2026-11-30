import { add } from './math.js';

export function sum(values) {
  return values.reduce(add, 0);
}

export function mean(values) {
  if (!values.length) throw new Error('mean of empty list');
  return sum(values) / values.length;
}

/** Where a day sits in the year grid: seven columns (Monday to Sunday), one row per week, January at the top. */
import { dayOfYear, weekday } from "./dates";

export function cellOf(date: string, year: number): { row: number; col: number } {
  const offset = weekday(`${year}-01-01`);
  return { row: Math.floor((dayOfYear(date) - 1 + offset) / 7), col: weekday(date) };
}

export function rowsInYear(year: number): number {
  return cellOf(`${year}-12-31`, year).row + 1;
}

/** How many years past the current one a schedule date picker can reach. */
const SCHEDULE_YEARS_AHEAD = 5;

/**
 * `endMonth` for any `<Calendar captionLayout="dropdown">` that picks a FUTURE
 * date. Without it, react-day-picker ends the calendar at December of the
 * current year, which blocks both the dropdowns and the next-month arrow.
 */
export function schedulePickerEndMonth(): Date {
  return new Date(new Date().getFullYear() + SCHEDULE_YEARS_AHEAD, 11);
}

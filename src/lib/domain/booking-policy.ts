export function getBookingCancelLimitHours(): number {
  const raw = Number(process.env.BOOKING_CANCEL_HOURS_LIMIT ?? '24');
  return Number.isFinite(raw) && raw >= 0 ? raw : 24;
}

export function isWithinBookingChangeWindow(
  sessionStart: Date,
  now: Date = new Date(),
  limitHours: number = getBookingCancelLimitHours()
): boolean {
  const diffMs = sessionStart.getTime() - now.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);
  return diffHours >= limitHours;
}

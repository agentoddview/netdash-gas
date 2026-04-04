const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const asDate = (value: string | number | Date | null | undefined): Date | null => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatRelativeTime = (
  value: string | number | Date | null | undefined,
  nowValue: number | Date = Date.now()
): string => {
  const date = asDate(value);
  if (!date) return "-";
  const now = nowValue instanceof Date ? nowValue.getTime() : nowValue;
  const delta = Math.max(0, now - date.getTime());

  if (delta < MIN) {
    const seconds = Math.max(1, Math.round(delta / SEC));
    return `${seconds} sec ago`;
  }
  if (delta < HOUR) {
    const minutes = Math.max(1, Math.round(delta / MIN));
    return `${minutes} min ago`;
  }
  if (delta < DAY) {
    const hours = Math.max(1, Math.round(delta / HOUR));
    return `${hours} hr ago`;
  }
  const days = Math.max(1, Math.round(delta / DAY));
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

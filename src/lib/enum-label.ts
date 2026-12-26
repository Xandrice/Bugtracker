/** "IN_PROGRESS" -> "In progress", for stored enum values that have no label of their own. */
export function enumLabel(value: string) {
  const text = value.replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const ADMINISTRATIVE_WORDS = /[\s　都道府県市区町村郡]/g;

export function normalizeLocation(value: string): string {
  return value.normalize("NFKC").replace(ADMINISTRATIVE_WORDS, "").toLowerCase();
}

export function locationMatches(query: string, values: Array<string | null | undefined>): boolean {
  const normalizedQuery = normalizeLocation(query);
  if (!normalizedQuery) return false;
  return normalizeLocation(values.filter(Boolean).join("")).includes(normalizedQuery);
}

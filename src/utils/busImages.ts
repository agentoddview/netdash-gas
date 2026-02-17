const busImageModules = import.meta.glob("../assets/busses/*.png", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const hasValue = (value: string | null | undefined): value is string =>
  typeof value === "string" && value.trim().length > 0;

const stripBusPrefix = (value: string) => value.replace(/^bus:/i, "");

const lastToken = (value: string) => {
  const tokens = value.split(":").filter((token) => token.length > 0);
  return tokens.length > 0 ? tokens[tokens.length - 1] : value;
};

const normalizeBusKey = (value: string) =>
  value
    .toLowerCase()
    .replace(/[_\s]+/g, " ")
    .replace(/[^a-z0-9]+/g, "");

const buildImageLookup = () => {
  const byNormalized = new Map<string, string>();
  for (const [filePath, src] of Object.entries(busImageModules)) {
    const fileName = filePath.split("/").pop();
    if (!fileName) continue;
    const stem = fileName.replace(/\.png$/i, "");
    const normalized = normalizeBusKey(stem);
    if (!normalized) continue;
    if (!byNormalized.has(normalized)) {
      byNormalized.set(normalized, src);
    }
  }
  return byNormalized;
};

const BUS_IMAGE_LOOKUP = buildImageLookup();

export const prettifyBusName = (value: string | null | undefined): string | null => {
  if (!hasValue(value)) return null;
  const raw = value.trim();
  const cleaned = stripBusPrefix(raw);
  const token = lastToken(cleaned);
  const spaced = token
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return raw;
  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((segment) =>
      /[a-z]/.test(segment) ? `${segment.charAt(0).toUpperCase()}${segment.slice(1)}` : segment
    )
    .join(" ");
};

const buildCandidates = (rawInput: string) => {
  const candidates = new Set<string>();
  const trimmed = rawInput.trim();
  const stripped = stripBusPrefix(trimmed);
  const token = lastToken(stripped);
  const prettyTrimmed = prettifyBusName(trimmed);
  const prettyToken = prettifyBusName(token);

  candidates.add(trimmed);
  candidates.add(stripped);
  candidates.add(token);
  if (prettyTrimmed) candidates.add(prettyTrimmed);
  if (prettyToken) candidates.add(prettyToken);

  return Array.from(candidates);
};

export const getBusImageSrc = (busDisplayNameOrRaw: string | null | undefined): string | null => {
  if (!hasValue(busDisplayNameOrRaw)) return null;
  const candidates = buildCandidates(busDisplayNameOrRaw);
  for (const candidate of candidates) {
    const normalized = normalizeBusKey(candidate);
    if (!normalized) continue;
    const found = BUS_IMAGE_LOOKUP.get(normalized);
    if (found) return found;
  }
  return null;
};


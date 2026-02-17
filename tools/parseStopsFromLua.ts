import fs from "node:fs/promises";
import path from "node:path";

const INPUT_PATH = "C:\\Users\\Fritz\\netgas\\netdash-gas\\sadadsdasads.lua";
const OUTPUT_PATH = path.resolve(process.cwd(), "src/assets/stops.json");
const DIGITS_ONLY_RE = /^\d+$/;

type Stop = { route: string; name: string; x: number; y: number; z: number };

type InstanceInfo = {
  varName: string;
  className: string;
  declaredLine: number;
  name?: string;
  position?: { x: number; y: number; z: number };
  parentVar?: string;
};

const declarationRe = /^local\s+(.+?)\s*=\s*Instance\.new\("([^"]+)"\)\s*$/;
const nameRe = /^(.+?)\.Name\s*=\s*"([^"]*)"\s*$/;
const positionRe =
  /^(.+?)\.Position\s*=\s*Vector3\.new\(([^,]+),\s*([^,]+),\s*([^)]+)\)\s*$/;
const parentRe = /^(.+?)\.Parent\s*=\s*([^\s]+)\s*$/;

const parseNumber = (value: string): number | null => {
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
};

const ensureInstance = (
  instances: Map<string, InstanceInfo>,
  varName: string,
  line: number
): InstanceInfo => {
  const existing = instances.get(varName);
  if (existing) {
    return existing;
  }
  const created: InstanceInfo = {
    varName,
    className: "Unknown",
    declaredLine: line,
  };
  instances.set(varName, created);
  return created;
};

const isRouteModel = (instance: InstanceInfo) =>
  instance.className === "Model" &&
  typeof instance.name === "string" &&
  DIGITS_ONLY_RE.test(instance.name);

const resolveRouteForPart = (
  partVar: string,
  partLine: number,
  instances: Map<string, InstanceInfo>,
  routeModelVars: Set<string>,
  routesFolderVars: Set<string>,
  routeModelsByLine: InstanceInfo[]
): string | null => {
  const routesAncestorMemo = new Map<string, boolean>();
  const hasRoutesAncestor = (varName: string): boolean => {
    if (routesFolderVars.size === 0) return false;
    const cached = routesAncestorMemo.get(varName);
    if (typeof cached === "boolean") return cached;
    let current = instances.get(varName)?.parentVar;
    const visited = new Set<string>();
    while (current && !visited.has(current)) {
      if (routesFolderVars.has(current)) {
        routesAncestorMemo.set(varName, true);
        return true;
      }
      visited.add(current);
      current = instances.get(current)?.parentVar;
    }
    routesAncestorMemo.set(varName, false);
    return false;
  };

  let current = instances.get(partVar)?.parentVar;
  const visited = new Set<string>();
  let nearestDigitModel: string | null = null;

  while (current && !visited.has(current)) {
    visited.add(current);
    if (routeModelVars.has(current)) {
      const model = instances.get(current);
      if (model?.name) {
        if (nearestDigitModel === null) {
          nearestDigitModel = model.name;
        }
        if (routesFolderVars.size === 0 || hasRoutesAncestor(current)) {
          return model.name;
        }
      }
    }
    current = instances.get(current)?.parentVar;
  }

  if (nearestDigitModel) {
    return nearestDigitModel;
  }

  let fallbackByLine: string | null = null;
  for (const model of routeModelsByLine) {
    if (model.declaredLine > partLine) break;
    if (model.name) fallbackByLine = model.name;
  }
  return fallbackByLine;
};

const main = async () => {
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : INPUT_PATH;
  const luaSource = await fs.readFile(inputPath, "utf8");
  const lines = luaSource.split(/\r?\n/);
  const instances = new Map<string, InstanceInfo>();

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;
    const lineNumber = index + 1;

    const declarationMatch = declarationRe.exec(line);
    if (declarationMatch) {
      const [, rawVarName, className] = declarationMatch;
      const varName = rawVarName.trim();
      const instance = ensureInstance(instances, varName, lineNumber);
      instance.className = className;
      instance.declaredLine = lineNumber;
      return;
    }

    const nameMatch = nameRe.exec(line);
    if (nameMatch) {
      const [, rawVarName, assignedName] = nameMatch;
      const varName = rawVarName.trim();
      const instance = ensureInstance(instances, varName, lineNumber);
      instance.name = assignedName;
      return;
    }

    const positionMatch = positionRe.exec(line);
    if (positionMatch) {
      const [, rawVarName, rawX, rawY, rawZ] = positionMatch;
      const x = parseNumber(rawX);
      const y = parseNumber(rawY);
      const z = parseNumber(rawZ);
      if (x === null || y === null || z === null) return;
      const varName = rawVarName.trim();
      const instance = ensureInstance(instances, varName, lineNumber);
      instance.position = { x, y, z };
      return;
    }

    const parentMatch = parentRe.exec(line);
    if (parentMatch) {
      const [, rawVarName, rawParentVar] = parentMatch;
      const varName = rawVarName.trim();
      const parentVar = rawParentVar.trim();
      const instance = ensureInstance(instances, varName, lineNumber);
      instance.parentVar = parentVar;
    }
  });

  const routeModelsByLine = Array.from(instances.values())
    .filter(isRouteModel)
    .sort((a, b) => a.declaredLine - b.declaredLine);
  const routeModelVars = new Set(routeModelsByLine.map((item) => item.varName));
  const routesFolderVars = new Set(
    Array.from(instances.values())
      .filter((item) => item.className === "Folder" && item.name === "Routes")
      .map((item) => item.varName)
  );

  const partInstances = Array.from(instances.values())
    .filter((instance) => instance.className === "Part")
    .sort((a, b) => a.declaredLine - b.declaredLine);

  const extractedStops: Stop[] = [];
  let missingPositionCount = 0;
  let unresolvedRouteCount = 0;

  for (const instance of partInstances) {
    if (!instance.position) {
      missingPositionCount += 1;
      continue;
    }
    const resolvedRoute =
      resolveRouteForPart(
        instance.varName,
        instance.declaredLine,
        instances,
        routeModelVars,
        routesFolderVars,
        routeModelsByLine
      ) ?? "unknown";
    if (resolvedRoute === "unknown") {
      unresolvedRouteCount += 1;
    }
    const stopName = (instance.name ?? instance.varName).trim();
    extractedStops.push({
      route: resolvedRoute,
      name: stopName,
      x: instance.position.x,
      y: instance.position.y,
      z: instance.position.z,
    });
  }

  const dedupedStops: Stop[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;

  for (const stop of extractedStops) {
    const key = `${stop.route}::${stop.name}`;
    if (seen.has(key)) {
      duplicateCount += 1;
      console.warn(`[dup] ${key}`);
      continue;
    }
    seen.add(key);
    dedupedStops.push(stop);
  }

  dedupedStops.sort((a, b) => {
    const routeCmp = a.route.localeCompare(b.route, undefined, { numeric: true });
    if (routeCmp !== 0) return routeCmp;
    return a.name.localeCompare(b.name);
  });

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(dedupedStops, null, 2)}\n`, "utf8");

  console.log(`Input: ${inputPath}`);
  console.log(`Instances: ${instances.size}`);
  console.log(`Route models: ${routeModelsByLine.length}`);
  console.log(`Parts found: ${partInstances.length}`);
  console.log(`Missing position: ${missingPositionCount}`);
  console.log(`Extracted stops: ${extractedStops.length}`);
  console.log(`Duplicates skipped: ${duplicateCount}`);
  console.log(`Unresolved routes: ${unresolvedRouteCount}`);
  console.log(`Wrote ${dedupedStops.length} stops to ${OUTPUT_PATH}`);
};

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Failed to parse stops: ${message}`);
  process.exitCode = 1;
});

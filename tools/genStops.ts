import fs from "node:fs/promises";
import path from "node:path";

const INPUT_DIR = "C:\\Users\\Fritz\\netgas\\netdash-gas\\stopdata\\";
const OUTPUT_PATH = path.resolve(process.cwd(), "src/assets/stops.json");
const INPUT_FILE_RE = /^(\d+)Data\.lua$/;
const MAX_POSITION_DELTA = 5;

export type Stop = { name: string; routes: string[]; x: number; y: number; z: number };

type ParsedStop = {
  name: string;
  x: number;
  y: number;
  z: number;
};

type InstanceInfo = {
  className: string;
  name?: string;
  position?: { x: number; y: number; z: number };
};

type StopAggregate = {
  name: string;
  routes: Set<string>;
  x: number;
  y: number;
  z: number;
};

const declarationRe = /^local\s+(.+?)\s*=\s*Instance\.new\("([^"]+)"\)\s*$/;
const nameRe = /^(.+?)\.Name\s*=\s*"([^"]*)"\s*$/;
const positionRe =
  /^(.+?)\.Position\s*=\s*Vector3\.new\(([^,]+),\s*([^,]+),\s*([^)]+)\)\s*$/;

const parseNumber = (value: string): number | null => {
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
};

const getOrCreateInstance = (
  instances: Map<string, InstanceInfo>,
  varName: string
): InstanceInfo => {
  const existing = instances.get(varName);
  if (existing) return existing;
  const created: InstanceInfo = { className: "Unknown" };
  instances.set(varName, created);
  return created;
};

const parseStopsFromLua = (source: string): ParsedStop[] => {
  const instances = new Map<string, InstanceInfo>();
  const lines = source.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const declarationMatch = declarationRe.exec(line);
    if (declarationMatch) {
      const [, rawVarName, className] = declarationMatch;
      const instance = getOrCreateInstance(instances, rawVarName.trim());
      instance.className = className;
      continue;
    }

    const nameMatch = nameRe.exec(line);
    if (nameMatch) {
      const [, rawVarName, assignedName] = nameMatch;
      const instance = getOrCreateInstance(instances, rawVarName.trim());
      instance.name = assignedName;
      continue;
    }

    const positionMatch = positionRe.exec(line);
    if (positionMatch) {
      const [, rawVarName, rawX, rawY, rawZ] = positionMatch;
      const x = parseNumber(rawX);
      const y = parseNumber(rawY);
      const z = parseNumber(rawZ);
      if (x === null || y === null || z === null) continue;
      const instance = getOrCreateInstance(instances, rawVarName.trim());
      instance.position = { x, y, z };
    }
  }

  const stops: ParsedStop[] = [];
  for (const instance of instances.values()) {
    if (instance.className !== "Part") continue;
    if (!instance.name || !instance.position) continue;
    const stopName = instance.name.trim();
    if (!stopName) continue;
    stops.push({
      name: stopName,
      x: instance.position.x,
      y: instance.position.y,
      z: instance.position.z,
    });
  }
  return stops;
};

const sortRoutes = (routes: string[]) =>
  [...routes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const main = async () => {
  const inputDir = process.argv[2] ? path.resolve(process.argv[2]) : INPUT_DIR;
  const dirEntries = await fs.readdir(inputDir, { withFileTypes: true });
  const routeFiles = dirEntries
    .filter((entry) => entry.isFile() && INPUT_FILE_RE.test(entry.name))
    .map((entry) => {
      const match = INPUT_FILE_RE.exec(entry.name);
      if (!match) return null;
      return { fileName: entry.name, routeId: match[1] };
    })
    .filter((entry): entry is { fileName: string; routeId: string } => entry !== null)
    .sort((a, b) => a.routeId.localeCompare(b.routeId, undefined, { numeric: true }));

  if (routeFiles.length === 0) {
    throw new Error(`No route files matching /^\\d+Data\\.lua$/ found in ${inputDir}`);
  }

  const mergedByName = new Map<string, StopAggregate>();
  let conflictsCount = 0;

  for (const routeFile of routeFiles) {
    const fullPath = path.join(inputDir, routeFile.fileName);
    const luaSource = await fs.readFile(fullPath, "utf8");
    const stops = parseStopsFromLua(luaSource);

    for (const stop of stops) {
      const existing = mergedByName.get(stop.name);
      if (!existing) {
        mergedByName.set(stop.name, {
          name: stop.name,
          routes: new Set([routeFile.routeId]),
          x: stop.x,
          y: stop.y,
          z: stop.z,
        });
        continue;
      }

      existing.routes.add(routeFile.routeId);

      const dx = Math.abs(existing.x - stop.x);
      const dz = Math.abs(existing.z - stop.z);
      if (dx > MAX_POSITION_DELTA || dz > MAX_POSITION_DELTA) {
        conflictsCount += 1;
        console.warn(
          [
            `[conflict] stop="${stop.name}" route="${routeFile.routeId}" file="${routeFile.fileName}"`,
            `existing=(${existing.x}, ${existing.y}, ${existing.z})`,
            `incoming=(${stop.x}, ${stop.y}, ${stop.z})`,
          ].join(" ")
        );
      }
    }
  }

  const mergedStops: Stop[] = Array.from(mergedByName.values())
    .map((stop) => ({
      name: stop.name,
      routes: sortRoutes(Array.from(stop.routes)),
      x: stop.x,
      y: stop.y,
      z: stop.z,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const totalRouteAssignments = mergedStops.reduce((acc, stop) => acc + stop.routes.length, 0);

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(mergedStops, null, 2)}\n`, "utf8");

  console.log(`Input dir: ${inputDir}`);
  console.log(`Files processed: ${routeFiles.length}`);
  console.log(`Unique stops: ${mergedStops.length}`);
  console.log(`Total route assignments: ${totalRouteAssignments}`);
  console.log(`Position conflicts: ${conflictsCount}`);
  console.log(`Wrote ${OUTPUT_PATH}`);
};

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Failed to generate stops: ${message}`);
  process.exitCode = 1;
});

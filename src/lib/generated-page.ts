import { getByPath, type Spec, type StateStore } from "@json-render/core";

type State = Record<string, unknown>;

function isRecord(value: unknown): value is State {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameEntries(a: object, b: object): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) && isEqual((a as State)[key], (b as State)[key]),
    )
  );
}

export function isEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return sameEntries(a, b);
  return isRecord(a) && isRecord(b) && sameEntries(a, b);
}

// A page that contains itself would render forever.
function hasCycle(elements: Spec["elements"], root: string): boolean {
  const open = new Set<string>();
  const done = new Set<string>();

  function visit(key: string): boolean {
    if (open.has(key)) return true;
    const element = elements[key];
    if (done.has(key) || !element) return false;
    open.add(key);
    const children = [
      ...(element.children ?? []),
      ...Object.values(element.slots ?? {}).flat(),
    ];
    const found = children.some(visit);
    open.delete(key);
    done.add(key);
    return found;
  }

  return visit(root);
}

export function isPage(spec: Spec | null): spec is Spec {
  if (!spec?.root || !spec.elements[spec.root]) return false;
  return !hasCycle(spec.elements, spec.root);
}

function pointer(key: string): string {
  return `/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`;
}

// The paths to write so a store that holds `previous` also holds `next`.
// Paths that didn't change are left out, so what the user typed there stays.
export function stateChanges(
  previous: State,
  next: State,
  base = "",
): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    const path = base + pointer(key);
    const before = previous[key];
    const after = next[key];
    if (isRecord(after) && (before === undefined || isRecord(before))) {
      Object.assign(changes, stateChanges(before ?? {}, after, path));
      continue;
    }
    // A copy, because json-render changes arrays in place.
    if (!isEqual(before, after)) changes[path] = structuredClone(after);
  }
  return changes;
}

export function restoreState(store: StateStore, snapshot: State): void {
  const keys = new Set([
    ...Object.keys(store.getSnapshot()),
    ...Object.keys(snapshot),
  ]);
  store.update(
    Object.fromEntries([...keys].map((key) => [pointer(key), snapshot[key]])),
  );
}

// Puts the given paths back to the values the page came with.
export function resetPaths(
  store: StateStore,
  original: State,
  paths: string[],
): void {
  store.update(
    Object.fromEntries(
      paths.map((path) => [path, structuredClone(getByPath(original, path))]),
    ),
  );
}

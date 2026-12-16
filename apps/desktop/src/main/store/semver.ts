const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export type SemverTuple = [number, number, number];

export function parseSemver(version: string): SemverTuple | null {
  const match = SEMVER_RE.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isValidSemver(version: string): boolean {
  return parseSemver(version) !== null;
}

/**
 * Compare two strict `x.y.z` semver strings.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b.
 * Throws if either string is not a valid `x.y.z` semver.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid semver comparison: "${a}" vs "${b}"`);
  }
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

/**
 * Check whether `version` satisfies a range: exact `x.y.z`, caret `^x.y.z`, or `*`.
 */
export function satisfiesRange(version: string, range: string): boolean {
  const trimmed = range.trim();
  const v = parseSemver(version);
  if (!v) return false;

  if (trimmed === '*') {
    return true;
  }

  if (trimmed.startsWith('^')) {
    const base = parseSemver(trimmed.slice(1));
    if (!base) return false;
    if (compareSemver(version, trimmed.slice(1)) < 0) return false;
    if (base[0] > 0) return v[0] === base[0];
    if (base[1] > 0) return v[0] === 0 && v[1] === base[1];
    return v[0] === 0 && v[1] === 0 && v[2] === base[2];
  }

  const exact = parseSemver(trimmed);
  if (!exact) return false;
  return v[0] === exact[0] && v[1] === exact[1] && v[2] === exact[2];
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const pc = parseSemver(candidate);
  const pi = parseSemver(current);
  if (!pc || !pi) return false;
  return compareSemver(candidate, current) > 0;
}

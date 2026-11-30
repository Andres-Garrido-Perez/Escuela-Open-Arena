const SNAPSHOT_PREFIX = 'openarena_closure_snapshot_';

export const getMonthSnapshotKey = (adminId, sportOrMonth, maybeMonth) => {
  const sport = maybeMonth ? sportOrMonth : null;
  const monthYear = maybeMonth || sportOrMonth;
  const aid = adminId || 'global';
  if (sport) {
    return `${SNAPSHOT_PREFIX}${aid}_${sport}_${monthYear}`;
  }
  return `${SNAPSHOT_PREFIX}${aid}_${monthYear}`;
};

export const saveMonthSnapshot = (adminId, sportOrMonth, maybeMonthOrData, maybeData) => {
  let sport = null;
  let monthYear = null;
  let data = null;

  if (maybeData !== undefined) {
    // 4 arguments: (adminId, sport, monthYear, data)
    sport = sportOrMonth;
    monthYear = maybeMonthOrData;
    data = maybeData;
  } else if (typeof maybeMonthOrData === 'object' && maybeMonthOrData !== null) {
    // 3 arguments: (adminId, monthYear, data)
    monthYear = sportOrMonth;
    data = maybeMonthOrData;
  } else {
    // 3 arguments without data: (adminId, sport, monthYear)
    sport = sportOrMonth;
    monthYear = maybeMonthOrData;
    data = {};
  }

  if (!monthYear) return null;
  try {
    const key = getMonthSnapshotKey(adminId, sport, monthYear);
    const existing = getMonthSnapshot(adminId, sport, monthYear) || {};
    const payload = {
      ...existing,
      ...data,
      monthYear,
      sport,
      adminId,
      timestamp: Date.now(),
    };
    localStorage.setItem(key, JSON.stringify(payload));
    return payload;
  } catch (err) {
    console.warn('Error saving month closure snapshot to localStorage:', err);
    return null;
  }
};

export const getMonthSnapshot = (adminId, sportOrMonth, maybeMonth) => {
  const sport = maybeMonth ? sportOrMonth : null;
  const monthYear = maybeMonth || sportOrMonth;
  if (!monthYear) return null;
  try {
    if (sport) {
      const sportKey = getMonthSnapshotKey(adminId, sport, monthYear);
      const raw = localStorage.getItem(sportKey);
      if (raw) return JSON.parse(raw);
    }
    // Fallback to legacy key without sport if not found
    const legacyKey = getMonthSnapshotKey(adminId, monthYear);
    const legacyRaw = localStorage.getItem(legacyKey);
    if (legacyRaw) return JSON.parse(legacyRaw);
    return null;
  } catch (err) {
    console.warn('Error reading month closure snapshot from localStorage:', err);
    return null;
  }
};

export const hasMonthSnapshot = (adminId, sportOrMonth, maybeMonth) => {
  const sport = maybeMonth ? sportOrMonth : null;
  const monthYear = maybeMonth || sportOrMonth;
  if (!monthYear) return false;
  try {
    if (sport) {
      const key = getMonthSnapshotKey(adminId, sport, monthYear);
      if (localStorage.getItem(key)) return true;
    }
    const legacyKey = getMonthSnapshotKey(adminId, monthYear);
    return Boolean(localStorage.getItem(legacyKey));
  } catch {
    return false;
  }
};

export const deleteMonthSnapshot = (adminId, sportOrMonth, maybeMonth) => {
  const sport = maybeMonth ? sportOrMonth : null;
  const monthYear = maybeMonth || sportOrMonth;
  if (!monthYear) return;
  try {
    if (sport) {
      const key = getMonthSnapshotKey(adminId, sport, monthYear);
      localStorage.removeItem(key);
    }
    const legacyKey = getMonthSnapshotKey(adminId, monthYear);
    localStorage.removeItem(legacyKey);
  } catch (err) {
    console.warn('Error deleting month closure snapshot:', err);
  }
};

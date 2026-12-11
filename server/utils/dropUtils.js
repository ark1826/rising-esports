export const DROP_MAPS = ['erangel', 'miramar', 'rondo', 'sanhok', 'vikendi'];

const sanitizeDropVal = (val) => {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  return str === '0' ? '' : str;
};

/**
 * Normalize a team/booking dropLocations object across all 5 official BGMI maps.
 */
export function normalizeDropLocations(rawDrops = {}, legacyUser = null) {
  const src = rawDrops && typeof rawDrops === 'object' ? rawDrops : {};
  const erangel =
    sanitizeDropVal(src.erangel) ||
    sanitizeDropVal(src.erangle) ||
    sanitizeDropVal(legacyUser?.erangelDrop);
  const miramar = sanitizeDropVal(src.miramar) || sanitizeDropVal(legacyUser?.miramarDrop);
  const rondo = sanitizeDropVal(src.rondo) || sanitizeDropVal(legacyUser?.rondoDrop);
  const sanhok = sanitizeDropVal(src.sanhok) || sanitizeDropVal(legacyUser?.sanhokDrop);
  const vikendi = sanitizeDropVal(src.vikendi) || sanitizeDropVal(legacyUser?.vikendiDrop);

  return {
    erangel,
    miramar,
    rondo,
    sanhok,
    vikendi,
  };
}

/**
 * Build a concise display string from map-wise drop locations.
 */
export function formatDropsSummary(dropLocations = {}, fallbackText = '') {
  const vals = DROP_MAPS.map((m) => sanitizeDropVal(dropLocations[m])).filter(Boolean);
  if (vals.length > 0) {
    return vals.join(', ');
  }
  return sanitizeDropVal(fallbackText);
}

/**
 * Resolve map key ('erangel', 'miramar', 'rondo', 'sanhok', 'vikendi') from a map name string.
 */
export function resolveMapKey(mapName = '') {
  const norm = String(mapName || '').toLowerCase().trim();
  if (norm.includes('erang')) return 'erangel';
  if (norm.includes('miram')) return 'miramar';
  if (norm.includes('rond')) return 'rondo';
  if (norm.includes('sanh')) return 'sanhok';
  if (norm.includes('vikend')) return 'vikendi';
  return norm || 'erangel';
}

/**
 * Upsert or update a booked team's per-match entries inside Slot.dropDetails
 * according to the slot's scheduled match maps and the team's dropLocations.
 */
export function applyTeamDropsToSlotDoc(slotDoc, {
  userId,
  teamId,
  teamName,
  teamTag = '',
  teamLogo = '',
  registrationNumber = '',
  dropLocations = {},
}) {
  if (!slotDoc) return false;
  const normalized = normalizeDropLocations(dropLocations);
  const matches = Array.isArray(slotDoc.scheduleMatches) && slotDoc.scheduleMatches.length > 0
    ? slotDoc.scheduleMatches
    : [
        { matchNumber: 1, label: 'MATCH 1', map: 'ERANGEL' },
        { matchNumber: 2, label: 'MATCH 2', map: 'RONDO' },
        { matchNumber: 3, label: 'MATCH 3', map: 'MIRAMAR' },
      ];

  if (!Array.isArray(slotDoc.dropDetails)) {
    slotDoc.dropDetails = [];
  }

  let modified = false;
  const cleanTeamNameLower = String(teamName || '').trim().toLowerCase();

  matches.forEach((m) => {
    const matchNumber = Number(m.matchNumber) || 1;
    const mapUpper = String(m.map || 'ERANGEL').toUpperCase().trim() || 'ERANGEL';
    const mapKey = resolveMapKey(mapUpper);
    const dropLoc = normalized[mapKey] || '';

    const existingIdx = slotDoc.dropDetails.findIndex((d) => {
      if (Number(d.matchNumber) !== matchNumber) return false;
      if (teamId && d.teamId && String(d.teamId) === String(teamId)) return true;
      if (userId && d.teamId && String(d.teamId) === String(userId)) {
        return !cleanTeamNameLower || String(d.teamName || '').trim().toLowerCase() === cleanTeamNameLower;
      }
      return cleanTeamNameLower && String(d.teamName || '').trim().toLowerCase() === cleanTeamNameLower;
    });

    if (dropLoc) {
      if (existingIdx >= 0) {
        const entry = slotDoc.dropDetails[existingIdx];
        entry.map = mapUpper;
        entry.matchLabel = m.label || `MATCH ${matchNumber}`;
        entry.teamName = teamName || entry.teamName;
        entry.teamLogo = teamLogo !== undefined ? teamLogo : entry.teamLogo;
        if (teamTag) entry.teamTag = teamTag;
        if (registrationNumber) entry.registrationNumber = registrationNumber;
        entry.dropLocation = dropLoc;
        modified = true;
      } else {
        slotDoc.dropDetails.push({
          matchNumber,
          matchLabel: m.label || `MATCH ${matchNumber}`,
          map: mapUpper,
          teamId: teamId || userId,
          teamName: teamName || 'Unknown Team',
          teamTag: teamTag || '',
          teamLogo: teamLogo || '',
          registrationNumber: registrationNumber || '',
          dropLocation: dropLoc,
        });
        modified = true;
      }
    }
  });

  if (modified) {
    slotDoc.markModified('dropDetails');
  }
  return modified;
}

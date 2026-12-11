export const OFFICIAL_DROP_MAPS = [
  { key: 'erangel', label: 'Erangel', shortLabel: 'ER', badgeClass: 'map-erangel', color: '#10b981' },
  { key: 'miramar', label: 'Miramar', shortLabel: 'MI', badgeClass: 'map-miramar', color: '#f59e0b' },
  { key: 'rondo', label: 'Rondo', shortLabel: 'RO', badgeClass: 'map-rondo', color: '#06b6d4' },
  { key: 'sanhok', label: 'Sanhok', shortLabel: 'SA', badgeClass: 'map-sanhok', color: '#22c55e' },
  { key: 'vikendi', label: 'Vikendi', shortLabel: 'VI', badgeClass: 'map-vikendi', color: '#38bdf8' },
];

// Predefined drop locations for all official BGMI Drop Details maps
export const MAP_DROP_PRESETS = {
  ERANGEL: [
    'Pochinki',
    'School / Apartments',
    'Rozhok',
    'Georgopol (City & Crates)',
    'Military Base (Sosnovka)',
    'Yasnaya Polyana',
    'Novorepnoye',
    'Mylta / Mylta Power',
    'Severny',
    'Gatka',
    'Primorsk',
    'Lipovka',
    'Shelter / Prison',
    'Mansion',
    'Quarry / Ferry Pier',
    'Zharki',
    'Kameshki / Stalber',
    'Hospital',
    'Shooting Range',
    'Water City',
    'Farm',
  ],
  MIRAMAR: [
    'Pecado',
    'Hacienda del Patron',
    'Los Leones',
    'San Martin',
    'El Pozo',
    'Chumacera',
    'Impala',
    'Monte Nuevo',
    'Campo Militar',
    'Valle del Mar',
    'Minas Generales',
    'Puerto Paraiso',
    'La Cobreria',
    'Tierra Robada',
    'Water Treatment',
    'Crater Fields',
  ],
  RONDO: [
    'Jadena City',
    'Neoox',
    'Stadium',
    'Yu Lin',
    'Tin Long Garden',
    'Mey Ran',
    'Dan Sang',
    'Bei Li',
    'Rin Jiang',
    'Lo Hua Xing',
    'Hung Shan',
    'Fang',
  ],
  SANHOK: [
    'Bootcamp',
    'Paradise Resort',
    'Ruins',
    'Camp Alpha',
    'Camp Bravo',
    'Camp Charlie',
    'Pai Nan',
    'Ha Tinh',
    'Sahmee',
    'Khai',
    'Cave',
  ],
  VIKENDI: [
    'Castle',
    'Villa',
    'Goroka',
    'Cosmodrome',
    'Dino Park',
    'Volnova',
    'Peshkova',
    'Podvosto',
    'Cement Factory',
  ],
};

export const getMapDropOptions = (mapName) => {
  const norm = (mapName || '').toUpperCase().trim();
  if (norm.includes('ERANG')) return MAP_DROP_PRESETS.ERANGEL;
  if (norm.includes('MIRAM')) return MAP_DROP_PRESETS.MIRAMAR;
  if (norm.includes('ROND')) return MAP_DROP_PRESETS.RONDO;
  if (norm.includes('SANH')) return MAP_DROP_PRESETS.SANHOK;
  if (norm.includes('VIKEND')) return MAP_DROP_PRESETS.VIKENDI;
  return MAP_DROP_PRESETS.ERANGEL;
};

export const normalizeTeamDropLocations = (team) => {
  const dl = team?.dropLocations && typeof team.dropLocations === 'object' ? team.dropLocations : {};
  const clean = (v) => {
    const s = v != null ? String(v).trim() : '';
    return s === '0' ? '' : s;
  };
  return {
    erangel: clean(dl.erangel) || clean(dl.erangle) || clean(team?.erangelDrop),
    miramar: clean(dl.miramar) || clean(team?.miramarDrop),
    rondo: clean(dl.rondo) || clean(team?.rondoDrop),
    sanhok: clean(dl.sanhok) || clean(team?.sanhokDrop),
    vikendi: clean(dl.vikendi) || clean(team?.vikendiDrop),
  };
};

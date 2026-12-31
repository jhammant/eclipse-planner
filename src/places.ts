export interface Place {
  name: string;
  country: string;
  lat: number;
  lng: number;
  zone: string;
}

// Town centres. Use explicit zones here as a boundary grid can put a point
// on the wrong side of the Strait of Gibraltar.
function group(country: string, zone: string, rows: [string, number, number][]): Place[] {
  return rows.map(([name, lat, lng]) => ({ name, lat, lng, country, zone }));
}

export const route = [
  ...group('Spain', 'Europe/Madrid', [
    ['Cádiz', 36.5271, -6.2886],
    ['Tarifa', 36.0143, -5.6044],
    ['Algeciras', 36.1408, -5.4562],
    ['Marbella', 36.5101, -4.8824],
    ['Málaga', 36.7213, -4.4214],
    ['Granada', 37.1773, -3.5986],
    ['Seville', 37.3891, -5.9845],
  ]),
  ...group('Gibraltar', 'Europe/Gibraltar', [['Gibraltar', 36.1408, -5.3536]]),
  ...group('Spain', 'Africa/Ceuta', [['Ceuta', 35.8894, -5.3213]]),
  ...group('Morocco', 'Africa/Casablanca', [
    ['Tangier', 35.7595, -5.834],
    ['Tétouan', 35.5785, -5.3684],
  ]),
  ...group('Algeria', 'Africa/Algiers', [
    ['Oran', 35.6971, -0.6308],
    ['Algiers', 36.7538, 3.0588],
    ['Constantine', 36.365, 6.6147],
  ]),
  ...group('Tunisia', 'Africa/Tunis', [
    ['Tunis', 36.8, 10.18],
    ['Sfax', 34.7406, 10.7603],
    ['Sousse', 35.8256, 10.63699],
  ]),
  ...group('Libya', 'Africa/Tripoli', [
    ['Tripoli', 32.8872, 13.1913],
    ['Benghazi', 32.1167, 20.0667],
  ]),
  ...group('Egypt', 'Africa/Cairo', [
    ['Cairo', 30.0444, 31.2357],
    ['Luxor', 25.6872, 32.6396],
    ['Aswan', 24.0889, 32.8998],
  ]),
  ...group('Saudi Arabia', 'Asia/Riyadh', [
    ['Jeddah', 21.5433, 39.1728],
    ['Mecca', 21.3891, 39.8579],
  ]),
  ...group('Yemen', 'Asia/Aden', [['Sana’a', 15.3694, 44.191]]),
];

export const uk = group('UK', 'Europe/London', [
  ['Belfast', 54.5973, -5.9301],
  ['Birmingham', 52.4862, -1.8904],
  ['Bristol', 51.4545, -2.5879],
  ['Cardiff', 51.4816, -3.1791],
  ['Edinburgh', 55.9533, -3.1883],
  ['Glasgow', 55.8642, -4.2518],
  ['Leeds', 53.8008, -1.5491],
  ['Lerwick', 60.155, -1.145],
  ['Liverpool', 53.4084, -2.9916],
  ['London', 51.5074, -0.1278],
  ['Manchester', 53.4808, -2.2426],
  ['Newcastle', 54.9783, -1.6178],
  ['Norwich', 52.6309, 1.2974],
  ['Plymouth', 50.3755, -4.1427],
  ['Southampton', 50.9097, -1.4044],
  ['York', 53.959, -1.0815],
]);

export const places = [...route, ...uk];

// Only accept a regional qualifier for towns in that region. Other details may be an address.
const regions = [
  { names: ['Andalusia'], towns: ['Cádiz', 'Tarifa', 'Algeciras', 'Marbella', 'Málaga', 'Granada', 'Seville'] },
  { names: ['Cádiz'], towns: ['Cádiz', 'Tarifa', 'Algeciras'] },
  { names: ['Málaga'], towns: ['Málaga', 'Marbella'] },
  { names: ['Granada'], towns: ['Granada'] },
  { names: ['Seville'], towns: ['Seville'] },
  { names: ['Ceuta'], towns: ['Ceuta'] },
  { names: ['Tangier-Tétouan-Al Hoceima'], towns: ['Tangier', 'Tétouan'] },
  { names: ['Mecca'], towns: ['Jeddah', 'Mecca'] },
  { names: ['Northern Ireland'], towns: ['Belfast'] },
  { names: ['Wales'], towns: ['Cardiff'] },
  { names: ['Scotland'], towns: ['Edinburgh', 'Glasgow', 'Lerwick'] },
  { names: ['England'], towns: ['Birmingham', 'Bristol', 'Leeds', 'Liverpool', 'London', 'Manchester', 'Newcastle', 'Norwich', 'Plymouth', 'Southampton', 'York'] },
];

// What people there call the names above, without accents or capitals.
const localNames = new Map([['andalucia', 'andalusia'], ['espana', 'spain'], ['makkah', 'mecca'], ['sevilla', 'seville']]);

export function findPlace(query: string): Place | undefined {
  // Sana’a, Sana'a and Sanaa are one town, whatever the keyboard makes of the apostrophe.
  const fold = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\p{M}'’‘ʼʻ`´]/gu, '');
  const [name, ...parts] = query.replace(/,\s*$/, '').split(',').map(fold).map(part => localNames.get(part) ?? part);
  const place = places.find(p => fold(p.name) === name);
  if (!place) return;
  const qualifiers = regions.flatMap(r => r.towns.includes(place.name) ? r.names : []);
  if (place.country === 'UK') {
    qualifiers.push('United Kingdom');
    if (place.name !== 'Belfast') qualifiers.push('Great Britain');
  }
  const allowed = [place.country, ...qualifiers].map(fold);
  if (parts.every(part => allowed.includes(part))) return place;
}

/**
 * Towns on our list that share their name with a place people really do mean. Without asking, a
 * hotel in Nicaragua would get Spain's times. Read from OpenStreetMap's address service on
 * 24 December 2026: the namesakes it ranks close to ours. UK towns are left out, because their
 * answer names the country, promises no totality and offers a search for the others.
 */
export interface Namesake { label: string; lat: number; lng: number }

export const namesakes: Record<string, Namesake[]> = {
  Granada: [{ label: 'Granada, Nicaragua', lat: 11.9299, lng: -85.956 }],
  Tripoli: [{ label: 'Tripoli, Lebanon', lat: 34.4374, lng: 35.8349 }, { label: 'Tripoli, Greece', lat: 37.5103, lng: 22.3724 }],
  Cádiz: [{ label: 'Cadiz, Philippines', lat: 10.956, lng: 123.3101 }],
};

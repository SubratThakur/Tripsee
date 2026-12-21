export function isCoordinateQuery(query: string): boolean {
  return query.includes(",") && /^[+\d.\s,-]+$/.test(query);
}

export function pinText(lat: number, lng: number) {
  return `Pin (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
}

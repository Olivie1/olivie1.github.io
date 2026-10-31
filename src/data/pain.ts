export const painRegions = [
  { id: 'head_neck', label: 'Голова/шея' },
  { id: 'shoulder', label: 'Плечо' },
  { id: 'elbow', label: 'Локоть' },
  { id: 'wrist', label: 'Кисть' },
  { id: 'back', label: 'Спина' },
  { id: 'hip', label: 'Таз/бедро' },
  { id: 'knee', label: 'Колено' },
  { id: 'shin', label: 'Голень' },
  { id: 'foot', label: 'Стопа' },
] as const;
export type PainRegion = typeof painRegions[number]['id'];
export interface PainLocation { region: PainRegion; severity: 1 | 2 | 3 | null }
export interface SavedPainLocation { region: PainRegion; severity: 1 | 2 | 3 }
export const painLabel = (region: string) => painRegions.find(p => p.id === region)?.label || 'Место не указано';

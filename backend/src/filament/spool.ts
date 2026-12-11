import type { SpoolLevel } from '../generated/prisma/enums.js';

// Até essa % o carretel conta como acabando (entra nos alertas).
export const SPOOL_LOW_MAX_PERCENT = 25;

export function spoolLevelFromPercent(percent: number): SpoolLevel {
  if (percent <= 0) return 'FINISHED';
  return percent <= SPOOL_LOW_MAX_PERCENT ? 'LOW' : 'FULL';
}

// % aproximada quando só o nível é marcado.
export const SPOOL_LEVEL_PERCENT: Record<SpoolLevel, number> = {
  FULL: 100,
  LOW: 20,
  FINISHED: 0,
};

// Quanto sobra no carretel depois de gastar essas gramas. Duas casas: várias
// impressões pequenas não somem no arredondamento.
export function spoolPercentAfter(
  percent: number,
  grams: number,
  spoolWeightGrams: number,
) {
  if (spoolWeightGrams <= 0) return percent;
  const left = percent - (grams / spoolWeightGrams) * 100;
  return Math.max(0, Math.round(left * 100) / 100);
}

"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { spoolPercentAfter } from "@/lib/api/filament";
import {
  PrintFilament,
  PrintFilamentUsage,
  describePrintFilament,
} from "@/lib/api/print";
import { cn } from "@/lib/utils";

function formatPercent(percent: number) {
  return `~${Math.round(percent)}%`;
}

export type DeductFilamentToggleProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  // O que a impressão gasta (na falha, o que gastou até parar).
  usages: PrintFilamentUsage[];
  // A lista de escolha, que tem a % atual de cada carretel.
  filaments: PrintFilament[];
};

// "Descontar do carretel": a impressão tira as gramas da % de cada filamento.
// Mostra a previsão de como cada carretel fica.
export function DeductFilamentToggle({
  checked,
  onCheckedChange,
  usages,
  filaments,
}: DeductFilamentToggleProps) {
  const predictions = usages.flatMap((usage) => {
    const spool = filaments.find((f) => f.id === usage.filament.id);
    if (
      !spool ||
      spool.spoolPercent == null ||
      !spool.spoolWeightGrams ||
      !(usage.grams > 0)
    ) {
      return [];
    }
    const after = spoolPercentAfter(
      spool.spoolPercent,
      usage.grams,
      spool.spoolWeightGrams,
    );
    return [{ filament: spool, before: spool.spoolPercent, after }];
  });

  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex items-center gap-2.25 text-[12.5px]">
        <Checkbox
          checked={checked}
          onCheckedChange={(next) => onCheckedChange(next)}
        />
        Descontar o filamento do carretel
      </label>
      {checked && predictions.length > 0 && (
        <ul className="flex flex-col gap-0.5 pl-6.25 text-[11.5px] tabular-nums text-muted-foreground">
          {predictions.map(({ filament, before, after }) => (
            <li key={filament.id}>
              {describePrintFilament(filament)}: {formatPercent(before)} →{" "}
              <span
                className={cn(
                  after <= 0 ? "text-destructive" : "text-foreground/80",
                )}
              >
                {after <= 0 ? "acaba" : formatPercent(after)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

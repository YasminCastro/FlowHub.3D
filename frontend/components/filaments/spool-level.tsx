"use client";

import { useState } from "react";

import {
  SPOOL_LEVEL_LABELS,
  SPOOL_LOW_MAX_PERCENT,
  formatSpoolWeight,
  spoolLevelFromPercent,
} from "@/lib/api/filament";
import { cn } from "@/lib/utils";

function fillColor(percent: number) {
  return percent <= SPOOL_LOW_MAX_PERCENT ? "bg-brand-300" : "bg-brand";
}

// Barra fina com quanto ainda tem no carretel. A % é marcada à mão, então é
// uma estimativa, não uma pesagem.
export function SpoolPercentBar({
  percent,
  className,
}: {
  percent: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block h-1.5 w-full overflow-hidden rounded-full bg-foreground/10",
        className,
      )}
    >
      <span
        className={cn("block h-full rounded-full", fillColor(percent))}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

const STEP = 5;

export type SpoolPercentInputProps = {
  value: number;
  spoolWeightGrams: number;
  // Chamado ao soltar a barra (ou a tecla), não a cada passo do arraste.
  onCommit: (percent: number) => void;
  disabled?: boolean;
};

// Arrastar a barra marca mais ou menos quanto ainda tem no carretel.
export function SpoolPercentInput({
  value,
  spoolWeightGrams,
  onCommit,
  disabled,
}: SpoolPercentInputProps) {
  const [draft, setDraft] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  // O valor salvo mudou por fora (ex.: recompra): a barra acompanha.
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(value);
  }

  const level = spoolLevelFromPercent(draft);
  const grams = Math.round((spoolWeightGrams * draft) / 100);

  function commit() {
    if (draft !== value) onCommit(draft);
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-heading text-2xl font-medium tabular-nums">
          ~{Math.round(draft)}%
        </span>
        <span className="text-[12.5px] tabular-nums text-muted-foreground">
          {draft > 0
            ? `≈ ${formatSpoolWeight(grams)} de ${formatSpoolWeight(spoolWeightGrams)}`
            : "carretel vazio"}
        </span>
        <span
          className={cn(
            "ml-auto text-[12.5px] font-medium",
            level === "LOW" ? "text-brand-300" : "text-muted-foreground",
          )}
        >
          {SPOOL_LEVEL_LABELS[level]}
        </span>
      </div>

      <div className={cn("relative h-5", disabled && "opacity-50")}>
        <input
          type="range"
          min={0}
          max={100}
          step={STEP}
          value={draft}
          disabled={disabled}
          aria-label="Quanto ainda tem no carretel"
          aria-valuetext={`${Math.round(draft)}%, ${SPOOL_LEVEL_LABELS[level]}`}
          onChange={(e) => setDraft(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
          className="peer absolute inset-0 z-10 w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <div className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/10">
          <div
            className={cn("h-full", fillColor(draft))}
            style={{ width: `${draft}%` }}
          />
        </div>
        {/* Onde começa o "acabando": abaixo disso entra nos alertas. */}
        <div
          aria-hidden="true"
          className="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-foreground/30"
          style={{ left: `${SPOOL_LOW_MAX_PERCENT}%` }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
          style={{ left: `${draft}%` }}
        />
      </div>

      <div className="relative h-3 text-[11px] tabular-nums text-muted-foreground/70">
        <span className="absolute left-0">vazio</span>
        <span
          className="absolute -translate-x-1/2"
          style={{ left: `${SPOOL_LOW_MAX_PERCENT}%` }}
        >
          {SPOOL_LOW_MAX_PERCENT}%
        </span>
        <span className="absolute right-0">cheio</span>
      </div>
    </div>
  );
}

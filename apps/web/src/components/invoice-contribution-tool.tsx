"use client";

import { useState } from "react";
import type { InvoiceLineItemDto } from "@interface/shared";
import { Button } from "@/components/ui";

export function InvoiceContributionTool({
  lineItems,
  onAdd,
}: {
  lineItems: InvoiceLineItemDto[];
  onAdd: (item: InvoiceLineItemDto) => void;
}) {
  const [percent, setPercent] = useState("10");
  const percentage = Number(percent);
  const labourCents = lineItems
    .filter((item) => item.type === "time" && item.quantity * item.unitCents > 0)
    .reduce((sum, item) => sum + Math.round(item.quantity * item.unitCents), 0);
  const contributionCents = Math.round(labourCents * percentage / 100);
  const valid = Number.isFinite(percentage) && percentage > 0 && percentage <= 100 && contributionCents > 0;

  return (
    <div className="my-4 flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="contribution-percent">In-kind contribution</label>
      <input
        id="contribution-percent"
        type="number"
        min="0.01"
        max="100"
        step="0.01"
        value={percent}
        onChange={(event) => setPercent(event.target.value)}
        className="w-20 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-right"
      />
      <span>% of labour</span>
      <Button
        variant="secondary"
        disabled={!valid}
        onClick={() => onAdd({
          type: "fee",
          description: `In-kind contribution (${percentage}% of labour)`,
          quantity: -1,
          unitCents: contributionCents,
        })}
      >
        Add Contribution
      </Button>
      <p className="w-full text-xs text-gray-500 dark:text-gray-400">
        Calculated from positive labour lines when added. You can also enter a negative quantity or rate on any line.
      </p>
    </div>
  );
}

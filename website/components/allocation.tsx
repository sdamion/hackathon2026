import { contributionAllocation, FEE_BUDGET_MINOR } from "@/lib/audit";
import { money } from "./shell";

export function Allocation({
  amountMinor,
  feeBudgetMinor = FEE_BUDGET_MINOR,
}: {
  amountMinor: number;
  feeBudgetMinor?: number;
}) {
  const allocation = contributionAllocation(amountMinor, feeBudgetMinor);
  return (
    <dl className="allocation">
      <div>
        <dt>Project allocation</dt>
        <dd>{money(allocation.projectMinor)}</dd>
      </div>
      <div>
        <dt>Recordkeeping budget</dt>
        <dd>{money(allocation.feeBudgetMinor)}</dd>
      </div>
    </dl>
  );
}

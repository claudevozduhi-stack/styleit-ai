// Строка сметы капсулы после замены: сумма и остаток или перерасход бюджета.
import type { CapsuleTotal } from '../../types/lookAi'
import { formatKzt } from '../capsule/labels'

/** Сумма капсулы и остаток бюджета; перерасход выделен, но вещь не скрывается. */
export function BudgetLine({ total }: { total: CapsuleTotal }) {
  return (
    <span className="block text-xs">
      Капсула: <span className="tabular-nums">{formatKzt(total.total_kzt)}</span>
      {' · '}
      {total.over_budget_kzt > 0 ? (
        <span className="font-medium text-red-700">
          выходит за бюджет на {formatKzt(total.over_budget_kzt)}
        </span>
      ) : (
        <span className="text-stone">остаток {formatKzt(total.remaining_kzt)}</span>
      )}
    </span>
  )
}

import type { PermanentView } from '../../protocol/generated/views';
import { handNeeds, type ManaCostParts, type ManaReach } from './autoPay';
import { savedPays, type ManaAnswer } from './manaAnswers';
import { manaOptions } from './manaOptions';
import { bestPlan, type ManaPlan, type PlanSource } from './manaPlan';

export interface AutoPayRequest {
  /** the ways to read the cost (see parseCostOptions) */
  readings: ManaCostParts[];
  /** the permanents auto-pay may use: a tapped one only for what doesn't tap it (see manaOptions) */
  permanents: readonly PermanentView[];
  reach: ManaReach;
  /** what the deck's games learned about restricted mana */
  answers: readonly ManaAnswer[];
  /** what the mana pays for: casting the spell, or activating an ability of it */
  spell: string;
  activating: boolean;
  /** the costs of the cards in hand ("{1}{G}"), whose colors stay untapped when they can */
  handCosts: readonly string[];
}

/** How auto-pay would pay: the plan for the best reading of the cost, and the sources it chose among. Null when nothing pays. */
export function planAutoPay(request: AutoPayRequest): { plan: ManaPlan; sources: PlanSource[] } | null {
  const { readings, permanents, reach, answers, spell, activating, handCosts } = request;
  const sources: PlanSource[] = [];
  for (const permanent of permanents) {
    const source = permanent.name ?? '';
    const options = manaOptions(permanent, reach, () => savedPays(answers, { source, spell, activating }));
    if (options.length > 0) sources.push({ id: permanent.id!, options });
  }
  if (readings.length === 0) return null;
  const fewest = Math.min(...readings.map((cost) => cost.generic + Object.values(cost.colored).reduce((sum, value) => sum + (value ?? 0), 0)));
  const best = bestPlan(readings, sources, handNeeds([...handCosts], sources.length - fewest));
  return best && best.plan.length > 0 ? { plan: best.plan, sources } : null;
}

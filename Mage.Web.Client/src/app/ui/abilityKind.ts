import type { CardView } from '../../protocol/generated/views';
import type { MessageKey } from '../i18n';

/** "Triggered ability", "Activated ability", or plain "Ability" for a stack ability of another kind. */
export function abilityKind(card: CardView): MessageKey {
  const type = card.abilityType ?? '';
  if (type.startsWith('TRIGGERED')) return 'ui.ability.triggered';
  if (type.startsWith('ACTIVATED')) return 'ui.ability.activated';
  return 'ui.ability';
}

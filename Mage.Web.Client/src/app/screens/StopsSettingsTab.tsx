import type { CombatStops } from '../../core/game/autoPass';
import type { SkipPrioritySteps } from '../../protocol/generated/views';
import { useT } from '../i18n';
import { useSettings } from '../stores/settings';
import { Row, Switch } from './SettingsRows';
import styles from './SettingsDialog.module.css';

type Turn = 'yourTurn' | 'opponentTurn';
type Phase = 'upkeep' | 'draw' | 'main1' | 'combat' | 'attackers' | 'blockers' | 'damage' | 'main2' | 'end' | 'nextTurn';
type StopRow = ({ step: keyof SkipPrioritySteps } | { combat: keyof CombatStops }) & { from: Phase; to: Phase };

/**
 * The stops in turn order, each the end of a step: the last moment to act in it, before the next one starts. The
 * server's steps, and the client's combat stops among them (as on the phase ladder).
 */
const STOP_ROWS: StopRow[] = [
  { step: 'upkeep', from: 'upkeep', to: 'draw' },
  { step: 'draw', from: 'draw', to: 'main1' },
  { step: 'main1', from: 'main1', to: 'combat' },
  { step: 'beforeCombat', from: 'combat', to: 'attackers' },
  { combat: 'attackers', from: 'attackers', to: 'blockers' },
  { combat: 'blockers', from: 'blockers', to: 'damage' },
  { step: 'endOfCombat', from: 'damage', to: 'main2' },
  { step: 'main2', from: 'main2', to: 'end' },
  { step: 'endOfTurn', from: 'end', to: 'nextTurn' },
];

/** Settings → Stops: where the game gives the player priority, per step and per side of the table. */
export function StopsSettingsTab() {
  const t = useT();
  const settings = useSettings((state) => state.settings);
  const update = useSettings((state) => state.update);

  const stopOn = (turn: Turn, row: StopRow) => ('step' in row ? !!settings.stops[turn]?.[row.step] : !!settings.combatStops[turn]?.[row.combat]);
  const setStop = (turn: Turn, row: StopRow, value: boolean) => {
    if ('step' in row) update({ stops: { ...settings.stops, [turn]: { ...settings.stops[turn], [row.step]: value } } });
    else update({ combatStops: { ...settings.combatStops, [turn]: { ...settings.combatStops[turn], [row.combat]: value } } });
  };

  return (
    <>
      <p className={styles.intro}>{t('settings.stops.intro')}</p>
      <table className={styles.stops}>
        <thead>
          <tr><th scope="col">{t('settings.stops.step')}</th><th scope="col">{t('settings.stops.yourTurn')}</th><th scope="col">{t('settings.stops.theirTurn')}</th></tr>
        </thead>
        <tbody>
          {STOP_ROWS.map((row) => {
            const key = 'step' in row ? row.step : row.combat;
            const label = t('settings.stops.between', { from: t(`settings.phase.${row.from}`), to: t(`settings.phase.${row.to}`) });
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td><Switch label={t('settings.stops.yourTurnOf', { step: label })} checked={stopOn('yourTurn', row)} onChange={(value) => setStop('yourTurn', row, value)} /></td>
                <td><Switch label={t('settings.stops.theirTurnOf', { step: label })} checked={stopOn('opponentTurn', row)} onChange={(value) => setStop('opponentTurn', row, value)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={styles.intro}>{t('settings.stops.combatNote')}</p>
      <Row label={t('settings.stops.attackers')}>
        <Switch checked={!!settings.stops.stopOnDeclareAttackers} onChange={(value) => update({ stops: { ...settings.stops, stopOnDeclareAttackers: value } })} />
      </Row>
    </>
  );
}

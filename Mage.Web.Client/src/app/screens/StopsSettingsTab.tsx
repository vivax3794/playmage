import type { CombatStops } from '../../core/game/autoPass';
import type { SkipPrioritySteps } from '../../protocol/generated/views';
import { useT } from '../i18n';
import { useSettings } from '../stores/settings';
import { Row, Switch } from './SettingsRows';
import styles from './SettingsDialog.module.css';

type Turn = 'yourTurn' | 'opponentTurn';
type StopRow = { step: keyof SkipPrioritySteps } | { combat: keyof CombatStops };

/** The stops in turn order: the server's steps, and the client's combat stops between them (as on the phase ladder). */
const STOP_ROWS: StopRow[] = [
  { step: 'upkeep' }, { step: 'draw' }, { step: 'main1' }, { step: 'beforeCombat' },
  { combat: 'attackers' }, { combat: 'blockers' },
  { step: 'endOfCombat' }, { step: 'main2' }, { step: 'endOfTurn' },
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
            const label = t(`settings.step.${key}`);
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

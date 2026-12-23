import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import type { CombatStops } from '../../core/game/autoPass';
import type { PhaseStep, SkipPrioritySteps } from '../../protocol/generated/views';
import { useT } from '../i18n';
import './matchMessages';
import { useSettings } from '../stores/settings';
import { useStage } from './stageContext';
import { useCoarsePointer } from './useLongPress';
import { DayNightBadge } from './DayNightBadge';
import styles from './PhaseLadder.module.css';

interface Rung {
  label: string;
  steps: PhaseStep[];
  /** the stop setting this rung toggles */
  stop?: keyof SkipPrioritySteps;
  /** a combat stop (kept by the client: the server always offers priority there) */
  combat?: keyof CombatStops;
  /** the name in the touch menu of stops, where the two mains need telling apart */
  menuLabel?: string;
}

const RUNGS: Rung[] = [
  { label: 'Upkeep', steps: ['UNTAP', 'UPKEEP'], stop: 'upkeep' },
  { label: 'Draw', steps: ['DRAW'], stop: 'draw' },
  { label: 'Main', steps: ['PRECOMBAT_MAIN'], stop: 'main1', menuLabel: 'Main, before combat' },
  { label: 'Combat', steps: ['BEGIN_COMBAT'], stop: 'beforeCombat' },
  { label: 'Attack', steps: ['DECLARE_ATTACKERS'], combat: 'attackers' },
  { label: 'Block', steps: ['DECLARE_BLOCKERS'], combat: 'blockers' },
  { label: 'Damage', steps: ['FIRST_COMBAT_DAMAGE', 'COMBAT_DAMAGE', 'END_COMBAT'], stop: 'endOfCombat' },
  { label: 'Main', steps: ['POSTCOMBAT_MAIN'], stop: 'main2', menuLabel: 'Main, after combat' },
  { label: 'End', steps: ['END_TURN', 'CLEANUP'], stop: 'endOfTurn' },
];

type Side = 'yourTurn' | 'opponentTurn';

/**
 * Where the turn is, printed down the right edge (across the middle of the table in the tall layout): the
 * opponent's turn and yours mirrored, the current step lit on the side whose turn it is. Each stop is a dot after
 * its step, between it and the next (the end of the step); click a dot to toggle it, for either turn. On a touch
 * screen the dots are too small to aim at: the whole ladder is one button that opens the stops as a menu of
 * full-size rows.
 */
export function PhaseLadder({ step, myTurn, turn, started = true, activeName = null, daytime }: {
  step: PhaseStep | undefined;
  myTurn: boolean;
  turn: number;
  /** false before the first turn (no active player yet): the turn belongs to nobody */
  started?: boolean;
  /** watching: whose turn it is, by name (a spectator has no turn of their own) */
  activeName?: string | null;
  /** true when it is day, false when it is night, undefined when neither (#407) */
  daytime?: boolean;
}) {
  const t = useT();
  const settings = useSettings((state) => state.settings);
  const update = useSettings((state) => state.update);
  const fullControl = useSettings((state) => state.fullControl);
  const coarse = useCoarsePointer();
  const tall = useStage().layout === 'tall';
  const activeSide: Side | null = !started ? null : activeName ? null : myTurn ? 'yourTurn' : 'opponentTurn';
  // a spectator has no stops, only the turn
  const sides: (Side | null)[] = activeName
    ? [null]
    : settings.ladderBothTurns ? ['opponentTurn', 'yourTurn'] : [activeSide ?? 'yourTurn'];

  const stopOf = (side: Side, rung: Rung) => (rung.stop ? !!settings.stops[side]?.[rung.stop] : rung.combat ? !!settings.combatStops[side]?.[rung.combat] : false);
  const toggle = (side: Side, rung: Rung, on: boolean) => {
    if (rung.stop) update({ stops: { ...settings.stops, [side]: { ...settings.stops[side], [rung.stop]: on } } });
    else if (rung.combat) update({ combatStops: { ...settings.combatStops, [side]: { ...settings.combatStops[side], [rung.combat]: on } } });
  };
  // a rung's stop is the end of its step, between it and the next: named by the two
  const stopName = (side: Side, index: number) => {
    const rung = RUNGS[index];
    const next = RUNGS[index + 1]?.label.toLowerCase() ?? t('match.stop.nextTurn');
    const name = t(side === 'yourTurn' ? 'match.stop.yours' : 'match.stop.theirs', { from: rung.label.toLowerCase(), to: next });
    return rung.combat ? t('match.stop.attacking', { stop: name }) : name;
  };

  return (
    <nav
      className={[styles.ladder, started && myTurn ? styles.mine : styles.theirs].join(' ')}
      aria-label={!started
        ? t('match.turn.aria.starting')
        : activeName ? t('match.turn.aria.player', { turn, name: activeName }) : t(myTurn ? 'match.turn.aria.yours' : 'match.turn.aria.theirs', { turn })}
    >
      <div className={styles.turn}>
        <span className={styles.turnNumber}>{started ? t('match.turn', { turn }) : t('match.turn.starting')}</span>
        {started && <span className={[styles.whose, activeName ? styles.whoseName : ''].join(' ')}>{activeName ?? t(myTurn ? 'match.turn.yours' : 'match.turn.theirs')}</span>}
        <DayNightBadge daytime={daytime} />
        {fullControl && <span className={styles.full}>Full control</span>}
      </div>
      <div className={styles.rungs} data-sides={sides.length}>
        {sides.map((side) => {
          const place = side === 'opponentTurn' ? 'theirs' : side === 'yourTurn' ? 'yours' : 'watch';
          return (
            <ol key={place} className={styles.side} data-side={place} data-active={side === activeSide || side === null || undefined}
              aria-label={side ? t(side === 'yourTurn' ? 'match.stop.menu.yours' : 'match.stop.menu.theirs') : undefined}>
              {side && <li className={styles.heading} aria-hidden="true">{t(side === 'yourTurn' ? 'match.turn.yours' : 'match.turn.theirs')}</li>}
              {RUNGS.map((rung, index) => {
                const current = !!step && rung.steps.includes(step) && (side === activeSide || side === null);
                if (!side) {
                  return (
                    <li key={index} className={styles.step}>
                      <span className={[styles.rung, current ? styles.current : ''].join(' ')} aria-current={current ? 'step' : undefined}>{rung.label}</span>
                    </li>
                  );
                }
                const ownStop = stopOf(side, rung);
                // under full control the game stops everywhere; the player's own stops come back when it is turned off
                const stopOn = fullControl || ownStop;
                const dot = <span className={[styles.dot, stopOn ? styles.dotOn : ''].join(' ')} aria-hidden="true" />;
                return (
                  <li key={index} className={styles.step}>
                    <span className={[styles.rung, current ? styles.current : ''].join(' ')} aria-current={current ? 'step' : undefined}>
                      {rung.label}
                    </span>
                    <span className={styles.rail}>
                      {coarse
                        ? <span className={styles.stop}>{dot}</span>
                        : (
                          <button
                            type="button"
                            className={styles.stop}
                            aria-pressed={stopOn}
                            aria-label={stopName(side, index)}
                            disabled={fullControl}
                            title={fullControl ? t('match.stop.fullControl') : stopName(side, index)}
                            onClick={() => toggle(side, rung, !ownStop)}
                          >
                            {dot}
                          </button>
                        )}
                    </span>
                  </li>
                );
              })}
            </ol>
          );
        })}
      </div>
      {coarse && (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            className={styles.touchTrigger}
            disabled={fullControl}
            aria-label={fullControl ? t('match.stop.fullControl') : t('match.stop.menu')}
          />
          <DropdownMenu.Portal>
            <DropdownMenu.Content className={styles.menu} side={tall ? 'top' : 'left'} align="center" sideOffset={8} collisionPadding={8}>
              {(['yourTurn', 'opponentTurn'] as const).map((side) => (
                <DropdownMenu.Group key={side}>
                  <DropdownMenu.Label className={styles.menuLabel}>{t(side === 'yourTurn' ? 'match.stop.menu.yours' : 'match.stop.menu.theirs')}</DropdownMenu.Label>
                  {RUNGS.map((rung, index) => {
                    const on = stopOf(side, rung);
                    const next = RUNGS[index + 1];
                    return (
                      <DropdownMenu.CheckboxItem
                        key={rung.stop ?? rung.combat}
                        className={styles.menuItem}
                        checked={on}
                        onCheckedChange={(checked) => toggle(side, rung, checked)}
                        // several stops are often changed at once: the menu stays open
                        onSelect={(event) => event.preventDefault()}
                      >
                        {rung.menuLabel ?? rung.label} → {next ? next.menuLabel ?? next.label : t('match.stop.nextTurn')}
                        <span className={[styles.dot, on ? styles.dotOn : ''].join(' ')} aria-hidden="true" />
                      </DropdownMenu.CheckboxItem>
                    );
                  })}
                </DropdownMenu.Group>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
    </nav>
  );
}

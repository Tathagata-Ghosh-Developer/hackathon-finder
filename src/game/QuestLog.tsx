import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../lib/focus.ts';
import { AnimatePresence, motion, Reorder, useReducedMotion } from 'motion/react';
import { IsoCube } from './IsoCube.tsx';
import { Mascot } from './Mascot.tsx';
import { motionTokens } from '../lib/motion-tokens.ts';
import { Icon } from '../components/Icon.tsx';
import { dateOnly, daysLeft, deadlineDay } from '../lib/format.ts';
import { LEVEL, LEVEL_TONE, LOOT_COLOR, LOOT_LABEL, rankOf, XP } from './loot.ts';
import { ACHIEVEMENTS, reorderQuests, sortQuestsByDeadline, unlockedAchievements, useQuests, xpOf, type Quest } from './questLog.ts';

function questsIcs(quests: Quest[]): string {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const now = stamp(new Date().toISOString());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hackathon-finder//quest-log//EN'];
  for (const q of quests) {
    if (!q.deadline) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${q.id}-quest@hackathon-finder`,
      `DTSTAMP:${now}`,
      // A date without a time is an all-day entry on that date; a timed deadline is a short slot ending at it.
      ...(dateOnly(q.deadline)
        ? [`DTSTART;VALUE=DATE:${q.deadline.slice(0, 10).replace(/-/g, '')}`, `DTEND;VALUE=DATE:${new Date(Date.parse(q.deadline.slice(0, 10)) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, '')}`]
        : [`DTSTART:${stamp(new Date(Date.parse(q.deadline) - 15 * 60_000).toISOString())}`, `DTEND:${stamp(q.deadline)}`]),
      `SUMMARY:Deadline: ${q.title.replace(/([,;])/g, '\\$1')}`,
      `URL:${q.url}`,
      'BEGIN:VALARM',
      'TRIGGER:-P2D',
      'ACTION:DISPLAY',
      'DESCRIPTION:Hackathon deadline in two days',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function QuestLog({ open, onClose, onOpenId, onRemove }: {
  open: boolean;
  onClose: () => void;
  onOpenId: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const quests = useQuests();
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const xp = xpOf(quests);
  const { rank, into, need } = rankOf(xp);
  const unlocked = unlockedAchievements(quests);
  // Achievements unlocked since the log was last opened pulse once when it opens; the rest stay still.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    const seen = new Set<string>(JSON.parse(localStorage.getItem('hf.ach.seen.v1') ?? '[]'));
    setFresh(new Set([...unlocked].filter((id) => !seen.has(id))));
    localStorage.setItem('hf.ach.seen.v1', JSON.stringify([...unlocked]));
    // Only on opening: unlocks while open are announced by the toasts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useFocusTrap(panel, open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Keyboard reordering: Alt+Up / Alt+Down on a quest moves it, keeping focus on its title.
  const move = (id: string, by: -1 | 1) => {
    const ids = quests.map((q) => q.id);
    const i = ids.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderQuests(ids);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>(`[data-quest="${CSS.escape(id)}"]`)?.focus());
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([questsIcs(quests)], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hackathon-quest-log.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="scrim"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          />
          <motion.aside
            ref={panel}
            tabIndex={-1}
            className="questlog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ql-title"
            initial={reduce ? { opacity: 0 } : { x: '100%', rotateY: -14 }}
            animate={reduce ? { opacity: 1 } : { x: 0, rotateY: 0 }}
            exit={reduce ? { opacity: 0 } : { x: '100%', rotateY: -14 }}
            style={{ transformPerspective: 1400, transformOrigin: 'right center' }}
            transition={{ type: 'spring', stiffness: 380, damping: 38 }}
          >
            <header className="ql-head">
              <h2 id="ql-title">Quest log</h2>
              <button className="icon-btn" onClick={onClose} aria-label="Close quest log">
                <Icon name="close" />
              </button>
            </header>

            <section className="ql-rank" aria-label="Your rank">
              <p className="ql-rank-line">
                <span className="display">Explorer rank <span className="pixel num">{rank}</span></span>
                <span className="pixel num muted">{xp.toLocaleString('en')} XP</span>
              </p>
              <div className="xpbar" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={into} aria-label="Progress to the next rank">
                <motion.span
                  className="xpbar-fill"
                  initial={false}
                  animate={{ width: `${(into / need) * 100}%` }}
                  transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                />
              </div>
              <p className="small muted">
                {need - into} XP to rank {rank + 1}. Accepting a quest earns XP by its level: {XP.beginner} for Lv 1, {XP.intermediate} for Lv 2, {XP.advanced} for Lv 3 and{' '}
                {XP.specialised} for Lv S.
              </p>
            </section>

            <section aria-labelledby="ql-quests">
              <h3 id="ql-quests" className="ql-sub">
                Accepted quests <span className="mono muted">{quests.length}</span>
              </h3>
              {quests.length === 0 ? (
                <div className="ql-empty">
                  <Mascot size={72} say="Pick a quest" />
                  <p className="muted small">
                    Press Accept quest on any hackathon to track its deadline and earn XP. Your log stays in this browser.
                  </p>
                </div>
              ) : (
                <Reorder.Group axis="y" values={quests.map((q) => q.id)} onReorder={reorderQuests} className="ql-list">
                  <AnimatePresence initial={false}>
                    {quests.map((q) => {
                      const d = daysLeft(q.deadline);
                      return (
                        <Reorder.Item
                          key={q.id}
                          value={q.id}
                          tabIndex={-1}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: motionTokens.duration.normal }}
                          whileDrag={{ scale: motionTokens.scale.pop, boxShadow: '0 16px 32px -12px rgb(0 0 0 / 0.6)' }}
                        >
                          <span className="loot-dot" style={{ background: LOOT_COLOR[q.loot] }} title={LOOT_LABEL[q.loot]} />
                          <button
                            className="ql-title"
                            data-quest={q.id}
                            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                            onClick={() => onOpenId(q.id)}
                            onKeyDown={(e) => {
                              if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                              e.preventDefault();
                              move(q.id, e.key === 'ArrowUp' ? -1 : 1);
                            }}
                          >
                            {q.title}
                          </button>
                          <span className="ql-meta">
                            <span className="iso-inline">
                              <IsoCube tone={LEVEL_TONE[q.tier]} size={10} tilt={false} />
                            </span>
                            <span className="pixel lvl-n">{LEVEL[q.tier].n}</span>
                            {q.deadline ? (
                              <span className={d !== undefined && d <= 3 ? `cd k-${q.kind ?? 'reg'} urgent` : 'muted'}>
                                {d !== undefined && d < 0 ? 'Deadline passed' : `Due ${deadlineDay(q.deadline)}`}
                              </span>
                            ) : (
                              <span className="muted">No deadline listed</span>
                            )}
                          </span>
                          <button className="icon-btn ql-remove" onClick={() => {
                              const ids = quests.map((x) => x.id);
                              const i = ids.indexOf(q.id);
                              const next = ids[i + 1] ?? ids[i - 1];
                              onRemove(q.id);
                              // Keep keyboard focus in the list: the next quest, the previous one, or the panel.
                              requestAnimationFrame(() => {
                                const el = next ? panel.current?.querySelector<HTMLElement>(`[data-quest="${CSS.escape(next)}"]`) : null;
                                if (el) el.focus();
                                else panel.current?.focus();
                              });
                            }}
                            aria-label={`Remove ${q.title} from the quest log`}
                          >
                            <Icon name="close" size={16} />
                          </button>
                        </Reorder.Item>
                      );
                    })}
                  </AnimatePresence>
                </Reorder.Group>
              )}
              {quests.length > 1 && (
                <p className="muted small ql-hint">
                  Drag to reorder (or Alt + arrow keys on a quest), or{' '}
                  <button className="linkish" onClick={sortQuestsByDeadline}>
                    sort by deadline
                  </button>
                </p>
              )}
              {quests.some((q) => q.deadline) && (
                <button className="btn" onClick={download}>
                  <Icon name="calendar" size={15} />
                  Download all deadlines (.ics)
                </button>
              )}
            </section>

            <section aria-labelledby="ql-ach">
              <h3 id="ql-ach" className="ql-sub">
                Achievements <span className="mono muted">{unlocked.size}/{ACHIEVEMENTS.length}</span>
              </h3>
              <ul className="ach-grid">
                {ACHIEVEMENTS.map((a) => {
                  const on = unlocked.has(a.id);
                  return (
                    <motion.li
                      key={a.id}
                      className={on ? 'ach on' : 'ach'}
                      initial={false}
                      animate={fresh.has(a.id) ? (reduce ? { opacity: [0.4, 1] } : { scale: [1, 1.06, 1] }) : {}}
                      transition={{ duration: motionTokens.duration.slow, ease: motionTokens.easing.out, delay: 0.25 }}
                    >
                      <IsoCube tone={on ? 'gold' : 'slate'} size={14} tilt={false} />
                      <span className="ach-name">{a.name}</span>
                      <span className="ach-desc">{a.detail}</span>
                      <span className="sr-only">{on ? 'Unlocked' : 'Locked'}</span>
                    </motion.li>
                  );
                })}
              </ul>
            </section>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

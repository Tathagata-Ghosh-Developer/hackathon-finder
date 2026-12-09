import { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Icon } from '../components/Icon.tsx';
import { daysLeft, shortDate } from '../lib/format.ts';
import { LEVEL, LOOT_COLOR, LOOT_LABEL, rankOf, XP } from './loot.ts';
import { ACHIEVEMENTS, unlockedAchievements, useQuests, xpOf, type Quest } from './questLog.ts';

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
      `DTSTART:${stamp(q.deadline)}`,
      `DTEND:${stamp(q.deadline)}`,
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
  const sorted = [...quests].sort((a, b) => Date.parse(a.deadline ?? '9999') - Date.parse(b.deadline ?? '9999'));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
            initial={reduce ? { opacity: 0 } : { x: '100%' }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            exit={reduce ? { opacity: 0 } : { x: '100%' }}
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
                <span className="display">Explorer rank {rank}</span>
                <span className="mono muted">{xp.toLocaleString('en')} XP</span>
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
                {need - into} XP to rank {rank + 1}. Accepting a quest earns XP by its level: Lv 1 {XP.beginner}, Lv 2 {XP.intermediate}, Lv 3 {XP.advanced}.
              </p>
            </section>

            <section aria-labelledby="ql-quests">
              <h3 id="ql-quests" className="ql-sub">
                Accepted quests <span className="mono muted">{quests.length}</span>
              </h3>
              {sorted.length === 0 ? (
                <p className="muted small">
                  Nothing here yet. Press "Accept quest" on any hackathon to track its deadline and earn XP. Your log stays in this browser.
                </p>
              ) : (
                <ul className="ql-list">
                  <AnimatePresence initial={false}>
                    {sorted.map((q) => {
                      const d = daysLeft(q.deadline);
                      return (
                        <motion.li
                          key={q.id}
                          layout
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.22 }}
                        >
                          <span className="loot-dot" style={{ background: LOOT_COLOR[q.loot] }} title={LOOT_LABEL[q.loot]} />
                          <button className="ql-title" onClick={() => onOpenId(q.id)}>
                            {q.title}
                          </button>
                          <span className="ql-meta">
                            <span className="lvl">{LEVEL[q.tier].n}</span>
                            {q.deadline ? (
                              <span className={d !== undefined && d <= 3 ? 'urgent' : 'muted'}>
                                {d !== undefined && d < 0 ? 'Deadline passed' : `Due ${shortDate(q.deadline)}`}
                              </span>
                            ) : (
                              <span className="muted">No deadline listed</span>
                            )}
                          </span>
                          <button className="icon-btn ql-remove" onClick={() => onRemove(q.id)} aria-label={`Remove ${q.title} from the quest log`}>
                            <Icon name="close" size={16} />
                          </button>
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              )}
              {quests.some((q) => q.deadline) && (
                <button className="btn" onClick={download}>
                  <Icon name="calendar" size={15} />
                  Add every deadline to my calendar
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
                    <li key={a.id} className={on ? 'ach on' : 'ach'}>
                      <span className="ach-name">{a.name}</span>
                      <span className="ach-desc">{a.detail}</span>
                      <span className="sr-only">{on ? 'Unlocked' : 'Locked'}</span>
                    </li>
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

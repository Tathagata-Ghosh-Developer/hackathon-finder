import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { motionTokens } from '../lib/motion-tokens.ts';
import { fetchFeedback, loadTurnstile, ratingsFailed, ratingsSettled, submitRating, TURNSTILE_SITE_KEY, useSummary, type Feedback } from '../game/ratings.ts';
import { shortDate } from '../lib/format.ts';
import { useTheme } from '../lib/theme.ts';

function Star({ filled }: { filled: number }) {
  // filled: 0, 0.5 or 1
  const id = `half${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" className="star">
      <defs>
        <linearGradient id={id}>
          <stop offset={`${filled * 100}%`} stopColor="var(--gold)" />
          <stop offset={`${filled * 100}%`} stopColor="var(--line-2)" />
        </linearGradient>
      </defs>
      <path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" fill={`url(#${id})`} />
    </svg>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="stars" aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} filled={value >= i ? 1 : value >= i - 0.5 ? 0.5 : 0} />
      ))}
    </span>
  );
}

function Scale({ name, label, value, onChange, low, high }: {
  name: string;
  label: string;
  value: number;
  onChange: (n: number) => void;
  low: string;
  high: string;
}) {
  return (
    <fieldset className="scale">
      <legend>{label}</legend>
      <div className="scale-row">
        <span className="scale-end">{low}</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={`scale-pip${value >= n ? ' on' : ''}`}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
            <span className="sr-only">{n}</span>
          </label>
        ))}
        <span className="scale-end">{high}</span>
      </div>
    </fieldset>
  );
}

/** Visitor ratings and anonymous feedback for one hackathon. Submissions pass a Turnstile check; no account needed. */
export function Ratings({ id }: { id: string }) {
  const summary = useSummary()[id];
  const [feedback, setFeedback] = useState<Feedback[] | null>(null);
  const [stars, setStars] = useState(0);
  const [learn, setLearn] = useState(0);
  const [verdict, setVerdict] = useState<'legit' | 'suspicious' | null>(null);
  const [tookPart, setTookPart] = useState(false);
  const [comment, setComment] = useState('');
  const [token, setToken] = useState('');
  const [state, setState] = useState<{ phase: 'idle' | 'sending' | 'done' | 'error'; message?: string }>({ phase: 'idle' });
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const theme = useTheme();

  useEffect(() => {
    fetchFeedback(id).then(setFeedback, () => setFeedback([]));
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((t) => {
        if (cancelled || !box.current || widget.current) return;
        widget.current = t.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme,
          // The flexible widget needs 300px; narrower panels (320px phones) get the compact one.
          size: box.current.clientWidth < 300 ? 'compact' : 'flexible',
          callback: (tok: string) => setToken(tok),
          'expired-callback': () => setToken(''),
        });
      })
      .catch(() => setState({ phase: 'error', message: 'The human check could not load. Reload the page to try again.' }));
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
      setToken('');
    };
    // A theme change re-draws the human check in the new colours; the visitor passes it again.
  }, [theme]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stars || !learn) {
      setState({ phase: 'error', message: 'Pick a rating and a learning score first.' });
      return;
    }
    if (!token) {
      setState({ phase: 'error', message: 'Complete the human check above the Submit button first.' });
      return;
    }
    setState({ phase: 'sending' });
    const r = await submitRating({ id, stars, learn, verdict, tookPart, comment, token }).catch((err: Error) => ({ ok: false, error: err.message }));
    if (r.ok) {
      setState({ phase: 'done', message: 'Thanks. Your rating is in.' });
    } else {
      setState({ phase: 'error', message: `Your rating was not saved: ${r.error ?? 'unknown error'}.` });
      if (widget.current) window.turnstile?.reset(widget.current);
      setToken('');
    }
  };

  return (
    <section className="detail-sec ratings" aria-labelledby="ratings-title">
      <h3 id="ratings-title">Ratings from visitors</h3>
      {summary ? (
        <div className="rate-summary">
          <p>
            <Stars value={summary.stars} /> <strong className="mono">{summary.stars.toFixed(1)}</strong>
            <span className="muted"> from {summary.n} {summary.n === 1 ? 'rating' : 'ratings'}</span>
          </p>
          {summary.n > 5 && (
            <div className="dist" aria-label="Ratings by stars">
              {([5, 4, 3, 2, 1] as const).map((k) => {
                const c = summary[`s${k}`];
                return (
                  <div key={k} className="dist-row">
                    <span>{k} star</span>
                    <span className="dist-bar">
                      <motion.span initial={{ width: 0 }} animate={{ width: `${(c / summary.n) * 100}%` }} transition={{ duration: motionTokens.duration.slow, ease: motionTokens.easing.out }} />
                    </span>
                    <span className="num">{c}</span>
                  </div>
                );
              })}
            </div>
          )}
          <p className="small">
            Learning score <strong className="mono">{summary.learn.toFixed(1)}</strong>/5
            <span className="muted"> · {summary.took_part} took part</span>
          </p>
          <p className="small">
            <span className="ok">Legit votes: {summary.legit}</span>
            <span className="warn"> · Suspicious votes: {summary.suspicious}</span>
            <span className="muted"> (one vote per network)</span>
          </p>
        </div>
      ) : (
        <p className="muted small">{!ratingsSettled() ? 'Loading ratings' : ratingsFailed() ? 'Ratings could not be loaded right now. Try again later.' : 'No ratings yet. Yours would be the first.'}</p>
      )}

      {feedback && feedback.length > 0 && (
        <ul className="feedback">
          {feedback.map((f, i) => (
            <li key={i}>
              <p className="fb-head">
                <Stars value={f.stars} />
                {f.tookPart ? <span className="lvl">Took part</span> : null}
                {f.verdict === 'suspicious' && <span className="warn small">Reported as suspicious</span>}
                <span className="muted small">{shortDate(f.at)}</span>
              </p>
              <p>{f.comment}</p>
            </li>
          ))}
        </ul>
      )}

      {state.phase === 'done' ? (
        <p className="ok" role="status">
          {state.message}
        </p>
      ) : (
        <form className="rate-form" onSubmit={send} noValidate>
          <Scale name="stars" label="Your rating" value={stars} onChange={setStars} low="Poor" high="Great" />
          <Scale name="learn" label="How much did you (or would you) learn?" value={learn} onChange={setLearn} low="Little" high="A lot" />
          <fieldset className="verdict">
            <legend>Is this hackathon genuine?</legend>
            <label className="toggle">
              <input type="radio" name="verdict" checked={verdict === 'legit'} onChange={() => setVerdict('legit')} />
              <span>Looks legit</span>
            </label>
            <label className="toggle">
              <input type="radio" name="verdict" checked={verdict === 'suspicious'} onChange={() => setVerdict('suspicious')} />
              <span>Looks suspicious</span>
            </label>
          </fieldset>
          <label className="toggle">
            <input type="checkbox" checked={tookPart} onChange={(e) => setTookPart(e.target.checked)} />
            <span>I took part in this or an earlier edition</span>
          </label>
          <label className="field">
            <span>Feedback for other participants (optional). Published as written with no name. Links and contact details are refused.</span>
            <textarea value={comment} maxLength={500} rows={3} onChange={(e) => setComment(e.target.value)} />
          </label>
          <div ref={box} className="turnstile" />
          {state.phase === 'error' && (
            <p className="warn small" role="alert">
              {state.message}
            </p>
          )}
          <button className="btn btn-primary" type="submit" disabled={state.phase === 'sending'}>
            {state.phase === 'sending' ? 'Sending' : 'Submit rating'}
          </button>
          <p className="muted small">
            Anonymous: no account needed. Your IP address is not stored, only a one-way code of it that limits ratings per network. One
            rating per browser per hackathon; sending again replaces yours.
          </p>
        </form>
      )}
    </section>
  );
}

import { topicsOf } from '../../data/topics';
import { useT } from '../../lib/i18n';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/ui';
import { CITY_THEMES } from '../../data/cityThemes';
import { sfx } from '../../lib/fx';
import { navigate } from '../../lib/router';
import { recognitionSupported } from '../../lib/speech';
import { useStore } from '../../lib/store';
import { levelIdx } from '../../lib/platform/level';
import { useLevelAccess } from '../../lib/platform/useLevelAccess';
import { AREA_LABEL, GAMES, gameFit, type GameArea, type GameInfo } from './registry';

/** One game on the arcade page. `why` is shown on the games picked for this learner. */
function GameCard({ g, i, why, big, fresh }: { g: GameInfo; i: number; why?: string; big?: boolean; fresh?: boolean }) {
  const { state } = useStore();
  const rec = state.games[g.id];
  const { t, stage } = useT();
  const dark = g.bg !== 'bg-saffron';
  return (
    <motion.button
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04, duration: 0.25 }} whileTap={{ scale: 0.97 }}
      onClick={() => { sfx.tap(); navigate(`game/${g.id}`); }} data-testid={`game-${g.id}`} data-fresh={fresh || undefined}
      className={`group relative flex min-w-0 flex-col items-start overflow-hidden ${g.bg} text-left ${dark ? 'text-white' : 'text-ink'} shadow-lift transition-transform duration-200 hover:-translate-y-1 ${fresh ? 'ring-4 ring-saffron' : ''} ${big ? 'min-h-[150px] rounded-4xl p-4 sm:min-h-[190px] sm:p-6' : 'min-h-[124px] rounded-3xl p-3.5 sm:min-h-[132px] sm:rounded-4xl sm:p-5'}`}
    >
      <span className={`pointer-events-none absolute -bottom-5 -right-3 leading-none opacity-25 transition-transform duration-300 group-hover:scale-110 ${big ? 'text-[96px] sm:text-[110px]' : 'text-[64px] sm:text-[84px]'}`} aria-hidden>{g.emoji}</span>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-bold uppercase tracking-[0.14em] opacity-85 sm:text-[11px]"><span className={`rounded-full px-2 py-0.5 ${dark ? 'bg-white/20' : 'bg-ink/10'}`}>{t(AREA_LABEL[g.area])}</span><span className={big ? '' : 'hidden sm:inline'}>{stage >= 2 ? g.title : g.es}</span></p>
      <h2 className={`mt-1 font-display font-semibold leading-tight ${big ? 'text-2xl sm:text-4xl' : 'text-lg sm:text-2xl'}`} data-title={g.title}>{stage >= 2 ? g.es : g.title}</h2>
      {big ? <p className="mt-1.5 hidden max-w-xs text-sm opacity-90 sm:block">{g.trains}</p> : <p className="mt-1 hidden max-w-[16rem] text-sm opacity-90 sm:line-clamp-2">{g.trains.split(' — ')[0]}</p>}
      {why && <p className={`mt-2 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${dark ? 'bg-black/20' : 'bg-white/50'}`} data-testid="game-why">{why}</p>}
      <div className={`mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 ${big ? 'pt-3 sm:pt-4' : 'pt-2.5 sm:pt-3'}`}>
        <span className={`inline-flex items-center gap-1.5 rounded-full font-bold shadow-soft ${big ? 'px-4 py-2 sm:px-5 sm:py-2.5' : 'px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm'} ${dark ? 'bg-white text-ink' : 'bg-ink text-cream'}`}><Icon name="play" size={big ? 16 : 12} filled /> {t('Play')}</span>
        {fresh ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${dark ? 'bg-saffron text-ink' : 'bg-ink text-cream'}`}>🔓 {t('Just unlocked')}</span> : rec ? <span className="text-xs font-semibold opacity-90 sm:text-sm">🏆 {rec.best}<span className="hidden sm:inline"> · {rec.plays} play{rec.plays === 1 ? '' : 's'}</span></span> : <span className="text-xs opacity-80 sm:text-sm">{t('New!')}</span>}
      </div>
    </motion.button>
  );
}

export function Arcade() {
  const { state, update } = useStore();
  const city = CITY_THEMES[state.profile?.city ?? 'madrid'];
  const { t } = useT();
  const [area, setArea] = useState<GameArea | 'all'>('all');
  // Games the device cannot run (speaking without speech recognition) are left out, not shown broken.
  const { level, topics } = useLevelAccess();
  const open = (g: GameInfo) => levelIdx(g.minLevel) <= levelIdx(level);
  // Only the games of the learner's level and below are listed. Higher ones are not shown at all: they appear,
  // marked as just unlocked, when the teacher moves the learner up.
  const ranked = useMemo(() => GAMES.filter((g) => (!g.needsMic || recognitionSupported) && open(g)).map((g) => ({ g, ...gameFit(g, state) })).sort((a, b) => b.score - a.score), [state.profile, state.games, level]); // eslint-disable-line react-hooks/exhaustive-deps
  // Up to three, each for a different reason, so the picks cover different ways of practising.
  const picks = ranked.filter((r) => r.score >= 2.5 && r.why).filter((r, i, all) => all.findIndex((x) => x.why === r.why) === i).slice(0, 3);
  const areas = [...new Set(ranked.map((r) => r.g.area))];
  // A game of the learner's current level that they have never played is new to them: it goes first, with a badge.
  const fresh = (g: GameInfo) => g.minLevel === level && level !== 'A1' && !state.games[g.id];
  const shown = ranked.filter((r) => area === 'all' || r.g.area === area).sort((a, b) => Number(fresh(b.g)) - Number(fresh(a.g)));
  return (
    <div>
      <PageHeader
        eyebrow={`Juegos · ${city.name}`}
        title={t('The arcade')}
        subtitle="Short games for verbs, words and listening."
        right={
          <button className="ctrl" onClick={() => update((s) => ({ ...s, settings: { ...s.settings, sound: !s.settings.sound } }))} aria-pressed={state.settings.sound}>
            <Icon name={state.settings.sound ? 'volume' : 'volumeOff'} size={16} /> Sound {state.settings.sound ? 'on' : 'off'}
          </button>
        }
      />
      {topicsOf(topics).length > 0 && <p className="mb-4 flex items-start gap-1.5 rounded-2xl bg-saffron/20 px-3 py-1.5 text-sm text-ink ring-1 ring-saffron/40" data-testid="arcade-topics"><Icon name="star" size={14} className="mt-0.5 shrink-0" /> <span>Made for you: games about {topicsOf(topics).map((x) => x.blurb).join(', ').replace(/, ([^,]*)$/, ' and $1')}.</span></p>}
      {picks.length > 0 && (
        <section className="mb-6" data-testid="arcade-picks">
          <p className="eyebrow mb-2">Para ti · Picked for you</p>
          <div className={`grid gap-3 ${picks.length > 1 ? 'sm:grid-cols-2' : ''} ${picks.length > 2 ? 'lg:grid-cols-3' : ''}`}>
            {picks.map((r, i) => <GameCard key={r.g.id} g={r.g} i={i} why={r.why} big />)}
          </div>
        </section>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-xl font-semibold">{t('All games')}</h2>
        <button className="chip !py-1.5" aria-pressed={area === 'all'} onClick={() => setArea('all')}>{t('All')}</button>
        {areas.map((a) => <button key={a} className="chip !py-1.5" aria-pressed={area === a} onClick={() => setArea(a)} data-testid={`area-${a}`}>{t(AREA_LABEL[a])}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3" data-testid="arcade-all">
        {shown.map((r, i) => <GameCard key={r.g.id} g={r.g} i={i} fresh={fresh(r.g)} />)}
      </div>
    </div>
  );
}

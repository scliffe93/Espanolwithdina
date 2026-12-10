# 3. Verbs, grammar and practice

What the student practises on their own: verbs, sentences, words, games and the city stories.

## Built
- Verb gym with a structured front page, full sessions, grid drill, and 335 verbs from A1 to C2 across the tenses.
- Verb families: stem-change groups that change the same way, with a game.
- Only forms Spanish uses (`src/data/verbUsage.ts`), from a check of all 376 verbs in December 2026: no present progressive for state verbs (estar, saber, querer, poder, necesitar and others); no commands where nobody can be told to (poder, nacer, parecer and others); soler only suelo, solía, suela, soliera; llover and nevar "it" alone (llueve, with no subject); events (ocurrir, surgir and others) "it" and "they" alone, asked with a noun ("el accidente ___"); doler works like gustar. Every drill, game, table, homework and review card follows it, and old progress for those forms, or with an answer that is no longer the form (an old "duelo"), is dropped on load. A teacher's text never makes a gap of a bare "gustan" or "duelen".
- The same check fixed wrong forms (siguió, sigamos, seguido; construido; elijamos; enviemos; vos da, ve, hui) and misleading glosses and pattern notes. Tests: `tests/verb-research.test.ts`.
- Growing sentences and "from words to sentences": a 1 to 5 scale the teacher sets per student, so practice moves from single words to longer sentences with linking words.
- Gradual release: the teacher releases verbs and word packs a block at a time, or verb by verb.
- Word packs A1 to C2, memory review, placement to C2, exam practice in the style of the DELE.
- Picture word bank: twelve everyday topics with a picture for every word, and practice that uses the pictures (match, listen, el or la, letter tiles). Needs Dina's proofread of the words.
- Arcade games picked by level; six city storylines.
- Students see one consistent level on every screen.
- "Reflexive or not" drill, built on verb-bank verbs and on what each student has open; teachers can search the verb bank to release single verbs.
- Personal practice: the teacher ticks what a student loves (golf, tennis, classic cars and more) and their sentences, growing sentences, new words and games come from it. Students can also write what they are into in their own words. Interests chosen at sign-up or on the Me page (including golf, tennis and classic cars) drive practice too.
- Learning support (for reading and spelling difficulties such as dyslexia): read aloud and a reading pen, questions read out, easier reading and a page colour, kind spelling, less typing, shorter sets and more time. Set by the learner in Settings or by the teacher on the student's page, with reminders for the teacher on her lesson notes. See PLATFORM.md, "Learning support".

## Where
`src/screens/Verbs.tsx`, `VerbFamilies.tsx`, `WordBank.tsx` (with `src/data/wordBank.ts`, `src/lib/wordQuiz.ts`), `src/data/` (verbs, families, ladders, vocab, blocks, topics), `src/lib/exercises.ts`, `src/lib/platform/level.ts`, `useLevelAccess.ts`, `src/screens/teach/ReleaseBlocks.tsx`, `LevelAccess.tsx`, learning support in `src/lib/support.tsx`, `src/lib/supportOptions.ts`, `src/components/SupportSettings.tsx`, `src/screens/teach/StudentSupport.tsx`.

## Check
`npx vitest run tests/ladders.test.ts tests/families.test.ts tests/not-said.test.ts tests/verb-research.test.ts`, then `scripts/verbs-e2e.cjs`, `estar-e2e.cjs`, `families-e2e.cjs`, `sentence-e2e.cjs`, `release-e2e.cjs`, `level-shown-e2e.cjs`, `support-e2e.cjs`.

## Open
- Learning support does not yet reach the city stories, the lesson room or the grammar games' timers beyond the shared game clock; word packs could be shown as a mind map.
- The Spanish written for ladders, families and topics needs Dina's proofread.
- Topics personalise the verb gym, memory cards and most arcade games, but not grammar drills, the grammar games or the city stories. A new topic has to be written in `src/data/topics.ts`.
- Banked words from lessons are a list; only those the app already has a card for become flashcards.

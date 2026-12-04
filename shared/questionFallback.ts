import { cleanBookText } from './syllabus.js';

export interface PassageDraftQuestion {
  recallPrompt: string;
  reflectPrompt: string;
  keyPoints: string[];
  modelAnswer: string;
  difficulty: 1 | 2 | 3;
}

export interface PassageQuestionInput {
  subject: string;
  topicTitle: string;
  pageRange?: string;
  sourceText: string;
  teacherHint: string;
  count: number;
  alreadyHave: string[];
}

interface ParsedPageChunk {
  page: number;
  text: string;
}

interface CandidateItem {
  page: number;
  kind: 'textbook_q' | 'dialogue' | 'glossary' | 'narrative';
  recallPrompt: string;
  reflectPrompt: string;
  keyPoints: string[];
  modelAnswer: string;
  difficulty: 1 | 2 | 3;
  score: number;
}

const STOP_ACTORS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'When', 'Where', 'Why', 'How', 'What', 'Then', 'Soon',
  'After', 'Before', 'During', 'Once', 'Unit', 'Prose', 'Poem', 'Supplementary', 'Read', 'Answer',
  'Glossary', 'But', 'And', 'However', 'Meanwhile', 'Suddenly', 'Surely', 'Beneath', 'There', 'Here',
  'For', 'From', 'With', 'Without', 'About', 'Into', 'Over', 'Under', 'Now', 'Today', 'Yesterday',
]);

function splitExcerptByPage(raw: string): ParsedPageChunk[] {
  const cleaned = cleanBookText(raw);
  if (!cleaned) return [];

  const blocks: ParsedPageChunk[] = [];
  const markerRe = /\[Page\s+(\d+)\]\s*(?:\(Printed\s+p\.(\d+)\))?/gi;
  const matches = [...raw.matchAll(markerRe)];

  if (!matches.length) {
    return [{ page: 1, text: cleaned }];
  }

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? raw.length) : raw.length;
    const printed = m[2] ? Number(m[2]) : Number(m[1]);
    const body = cleanBookText(raw.slice(start, end))
      .replace(/^\d+\s+/, '')
      .trim();
    if (body) blocks.push({ page: printed, text: body });
  }
  return blocks;
}

function shortTopicName(topicTitle: string): string {
  return topicTitle
    .replace(/^(prose|poem\*?|supplementary)\s*:\s*/i, '')
    .trim();
}

function isBoilerplateSentence(sentence: string): boolean {
  return /\b(answer the following|read the following lines|identify the rhym|based on your understanding|complete the following|write a paragraph|about the author|about the poet|tb-\d+|acknowledgement|textbook corporation|printed on)\b/i.test(
    sentence,
  );
}

function extractSentences(pageText: string): string[] {
  const withoutPrompts = pageText.replace(/(?:^|\s)[a-j]\.\s+[^?]{8,140}\?/g, ' ');
  // Temporarily protect common abbreviations so "Mrs. Hudson" or "M. Hamel" doesn't split mid-name.
  const shielded = withoutPrompts.replace(
    /\b(Mr|Mrs|Ms|Dr|St|Sr|Jr|Prof|Rev|Capt|Col|Gen|Hon|p|pp|n|v|adj|adv|prep|M)\./g,
    '$1\u0000',
  );
  return shielded
    .split(/(?<=[.!?])\s+|(?<=;)\s+(?=[A-Z])/)
    .map((s) => s.replace(/\u0000/g, '.').replace(/^\d+(?:\.\d+)*\s+/, '').trim())
    .filter((s) => s.length >= 36 && s.length <= 380 && /[a-z]{3,}/.test(s) && !isBoilerplateSentence(s));
}

function findActorOrFocus(sentence: string): string | null {
  const lowerMatch = sentence.match(
    /\b(the young seagull|young bird|his mother|his father|his brothers|prospero|miranda|ariel|caliban|sycorax|ferdinand|mrs\.?\s*hudson|sherlock holmes|mr\.?\s*holmes|watson|culverton smith|m\.?\s*hamel|franz|aditya|sasanka sanyal|nagen uncle|dr\.?\s*krishnan|somu|zigzag|aravind|maya|mulan|the poet|the speaker|the sailor|the cricket|the ant|the farmer|his aged mother|peter|francis bennett|uncle philip)\b/i,
  );
  if (lowerMatch) return lowerMatch[1];

  // Look after the sentence-initial word so line-starters like "Not" or "From" aren't mistaken for names.
  const midSentence = sentence.replace(/^\s*\S+/, '');
  const properMatch = midSentence.match(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/);
  if (properMatch && !STOP_ACTORS.has(properMatch[1].split(' ')[0])) {
    return properMatch[1];
  }
  return null;
}

function compactPhrase(sentence: string, maxLen = 78): string {
  const clean = sentence.replace(/^[‘“"']+|[’”"']+$/g, '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).replace(/\s+\S*$/, '')}…`;
}

function hintScore(text: string, hintWords: string[]): number {
  if (!hintWords.length) return 0;
  const lower = text.toLowerCase();
  return hintWords.reduce((acc, w) => acc + (lower.includes(w) ? 3 : 0), 0);
}

function buildCandidatesForPage(
  chunk: ParsedPageChunk,
  topicTitle: string,
  hintWords: string[],
): CandidateItem[] {
  const topic = shortTopicName(topicTitle) || topicTitle;
  const items: CandidateItem[] = [];
  const sentences = extractSentences(chunk.text);
  const supportSentences = sentences.slice(0, 2);

  // 1. Direct textbook comprehension questions printed on this exact page
  const qRegex = /(?:^|\s)[a-j]\.\s+([A-Z][^?]{14,140}\?)/g;
  for (const m of chunk.text.matchAll(qRegex)) {
    const qText = m[1].trim();
    if (/____|rhym|identify the figure|pick out the/i.test(qText)) continue;
    const context = supportSentences[0] || '';
    items.push({
      page: chunk.page,
      kind: 'textbook_q',
      recallPrompt: `From page ${chunk.page} ("${topic}"): ${qText}`,
      reflectPrompt: context
        ? `Based on what happens on page ${chunk.page}, explain why this moment matters to the story or lesson in 2–3 spoken sentences.`
        : `Speak for 2–3 sentences explaining the reason or lesson behind this detail on page ${chunk.page}.`,
      keyPoints: [
        `Page ${chunk.page} question: ${qText}`,
        ...(context ? [`[p.${chunk.page}] ${compactPhrase(context, 105)}`] : []),
      ],
      modelAnswer: context
        ? `On page ${chunk.page} of ${topic}: ${context}`
        : `Answer this question using specific events and details from page ${chunk.page} of ${topic}.`,
      difficulty: 1,
      score: 10 + hintScore(qText, hintWords),
    });
  }

  // 2. Spoken dialogue quotes on this exact page (double quotes or full single-quote speech, ignoring contractions)
  const quoteMatches = [
    ...chunk.text.matchAll(/“([^”]{8,75})”/g),
    ...chunk.text.matchAll(/(?:^|[\s(])‘([^’]{8,75})’(?=$|[\s.,!?])/g),
  ];
  for (const m of quoteMatches) {
    const quote = m[1].trim();
    if (quote.split(/\s+/).length < 2) continue;
    const matchingSentence = sentences.find((s) => s.includes(quote)) ?? supportSentences[0] ?? '';
    if (!matchingSentence) continue;
    const actor = findActorOrFocus(matchingSentence);
    items.push({
      page: chunk.page,
      kind: 'dialogue',
      recallPrompt: `On page ${chunk.page} of "${topic}", who expresses "${quote}", and what is happening in that scene?`,
      reflectPrompt: actor
        ? `What does this line tell us about ${actor}'s feelings or intention on page ${chunk.page}?`
        : `What mood or turning point does this line create on page ${chunk.page}?`,
      keyPoints: [
        `[p.${chunk.page}] Quote: "${quote}"`,
        `[p.${chunk.page}] Context: ${compactPhrase(matchingSentence, 105)}`,
      ],
      modelAnswer: `On page ${chunk.page}: ${matchingSentence}`,
      difficulty: 2,
      score: 9 + hintScore(`${quote} ${matchingSentence}`, hintWords),
    });
  }

  // 3. Glossary vocabulary appearing on this page (stop before next glossary entry)
  const glossRegex = /\b([a-z][a-z-]{2,22})\*?\s*\((n|v|adj|adv|prep|phr\.?\s*v)\.?\)[\s:\-–—]+(.{10,120}?)(?=\s+[a-z][a-z-]{2,22}\*?\s*\((?:n|v|adj|adv|prep|phr\.?\s*v)\.?\)[\s:\-–—]|[.\n]|$)/gi;
  for (const m of chunk.text.matchAll(glossRegex)) {
    const word = m[1].trim();
    const pos = m[2].trim();
    const meaning = compactPhrase(m[3].trim(), 95);
    items.push({
      page: chunk.page,
      kind: 'glossary',
      recallPrompt: `On page ${chunk.page} of "${topic}", what is the meaning of "${word}" (${pos}.)?`,
      reflectPrompt: `Speak one original English sentence using "${word}" and connect it to "${topic}".`,
      keyPoints: [`[p.${chunk.page}] "${word}" (${pos}.): ${meaning}`, 'Clear original example sentence'],
      modelAnswer: `On page ${chunk.page}, "${word}" (${pos}.) means ${meaning}.`,
      difficulty: 1,
      score: 7 + hintScore(`${word} ${meaning}`, hintWords),
    });
  }

  // 4. Character / action narrative facts from this exact page
  for (const s of sentences.slice(0, 8)) {
    const actor = findActorOrFocus(s);
    const clue = compactPhrase(s, 72);
    const recallPrompt = actor
      ? `On page ${chunk.page} of "${topic}", what specific action, detail, or situation involves ${actor} ("${clue}")?`
      : `On page ${chunk.page} of "${topic}", recall what is described here: "${clue}".`;
    const reflectPrompt = actor
      ? `Why does ${actor} behave or respond this way on page ${chunk.page}, and how does it move the lesson forward?`
      : `Explain in your own words why this detail on page ${chunk.page} is significant to "${topic}".`;

    items.push({
      page: chunk.page,
      kind: 'narrative',
      recallPrompt,
      reflectPrompt,
      keyPoints: [`[p.${chunk.page}] ${compactPhrase(s, 115)}`, 'Clear spoken explanation in 2–3 English sentences'],
      modelAnswer: `On page ${chunk.page}: ${s}`,
      difficulty: actor ? 2 : 1,
      score: (actor ? 8 : 5) + hintScore(s, hintWords),
    });
  }

  return items;
}

/**
 * Deterministic passage-grounded fallback when Gemini/Groq API keys are not active.
 * Always anchors questions in concrete [Page N] characters, quotes, vocabulary, and events.
 */
export function buildPassageSpecificQuestions(input: PassageQuestionInput): PassageDraftQuestion[] {
  const count = Math.max(1, Math.min(6, input.count || 3));
  const hintWords = input.teacherHint
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length >= 3);
  const chunks = splitExcerptByPage(input.sourceText);

  const byPage = chunks
    .map((chunk) => {
      const candidates = buildCandidatesForPage(chunk, input.topicTitle, hintWords)
        .sort((a, b) => b.score - a.score);
      return { page: chunk.page, candidates };
    })
    .filter((g) => g.candidates.length > 0);

  const existingSet = new Set(input.alreadyHave.map((q) => q.toLowerCase().trim()));
  const selected: PassageDraftQuestion[] = [];
  const usedSignatures = new Set<string>();

  // Round-robin across pages so selecting p.4-7 covers multiple pages evenly!
  let round = 0;
  while (selected.length < count && round < 12) {
    let addedInRound = false;
    for (const group of byPage) {
      if (selected.length >= count) break;
      const pick = group.candidates.find((cand) => {
        const sig = `${cand.page}:${cand.kind}:${cand.recallPrompt.slice(0, 42).toLowerCase()}`;
        return !usedSignatures.has(sig) && !existingSet.has(cand.recallPrompt.toLowerCase());
      });
      if (!pick) continue;
      usedSignatures.add(`${pick.page}:${pick.kind}:${pick.recallPrompt.slice(0, 42).toLowerCase()}`);
      selected.push({
        recallPrompt: pick.recallPrompt,
        reflectPrompt: pick.reflectPrompt,
        keyPoints: pick.keyPoints,
        modelAnswer: pick.modelAnswer,
        difficulty: pick.difficulty,
      });
      addedInRound = true;
    }
    if (!addedInRound) break;
    round++;
  }

  if (selected.length > 0) return selected;

  // Minimal clean fallback only when zero source text pages exist
  const topic = shortTopicName(input.topicTitle) || input.topicTitle;
  const focus = input.teacherHint.trim() ? ` Focus on ${input.teacherHint.trim()}.` : '';
  const pageNote = input.pageRange?.trim() ? ` (pages ${input.pageRange.trim()})` : '';
  return [
    {
      recallPrompt: `In "${topic}"${pageNote}, name the central character, setting, or key event studied today.`,
      reflectPrompt: `Retell that event in 2–3 clear English sentences and share what it teaches us.${focus}`,
      keyPoints: [`Character or key event in ${topic}`, 'Clear 2–3 sentence English explanation'],
      modelAnswer: `${topic} highlights key characters and events from Class 10 English; explain clearly with one supporting detail.`,
      difficulty: 1 as const,
    },
  ].slice(0, count);
}

import {
  buildClass10EnglishBundle,
  buildClass10EnglishTopics,
  CLASS_10_ENGLISH_BOOK_ID,
  CLASS_10_ENGLISH_META,
} from '@shared/catalog';
import { collectPagesExcerpt } from '@shared/syllabus';
import type { BookBundle, BookPage, ClassBundle, Teacher } from '@shared/types';

export const DEMO_TEACHER: Teacher = {
  id: 'demo-teacher-1',
  email: 'demo@thulir.app',
  name: 'Mr. Karthik Raja',
  schoolName: 'Government Model High School (Demo)',
  createdAt: Date.now() - 86_400_000 * 30,
};

export const DEMO_CLASS_ID = 'demo-class-10a-eng';

const INITIAL_DEMO_PAGES: readonly BookPage[] = [
  {
    pageNumber: 6,
    text: '2 The young seagull was alone on his ledge. His two brothers and his sister had already flown away the day before. He had been afraid to fly with them. Somehow, when he had taken a little run forward to the brink of the ledge and attempted to flap his wings, he became afraid.',
  },
  {
    pageNumber: 7,
    text: '3 Now, there was not a single scrap of food left. He had searched every inch, rooting among the rough, dirt-caked straw nest where he and his brothers and sister had been hatched. c. What was the first catch of the young seagull’s older brother? d. What did the young seagull manage to find in his search for food on the ledge?',
  },
  {
    pageNumber: 8,
    text: '4 ‘Ga, ga, ga,’ he cried, begging her to bring him over some food. ‘Gawl-ool-ah,’ she screamed back mockingly. His mother had picked up a piece of fish and was flying across to him with it. When she was just opposite to him, abreast of the ledge, she halted, the piece of fish in her beak almost within reach of his beak. Maddened by hunger, he dived at the fish. With a loud scream, he fell outwards and downwards into space. The next moment, he felt his wings spread outwards. e. What did the young bird do to seek the attention of his parents? f. What made the young seagull go mad?',
  },
  {
    pageNumber: 9,
    text: '5 He was floating on it. And around him, his family was screaming, praising him, and their beaks were offering him scraps of dog-fish. He had made his first flight. ledge (n)- a narrow shelf that juts out from a vertical surface shrilly (adv.)- producing a high-pitched and piercing voice or sound devour (v)- to eat something eagerly and in large amounts, so that nothing is left',
  },
  {
    pageNumber: 21,
    text: '17 Poem 1 Life* Henry Van Dyke Let me but live my life from year to year, With forward face and unreluctant soul; Not hurrying to, nor turning from the goal; Not mourning for the things that disappear In the dim past, nor holding back in fear From what the future veils; but with a whole And happy heart, that pays its toll To Youth and Age, and travels on with cheer.',
  },
  {
    pageNumber: 25,
    text: "21 Supplementary 1 The Tempest An Extract from Charles Lamb's Tales From Shakespeare There was an island in the sea, the only inhabitants of which were an old man, named Prospero, and his daughter Miranda, a very beautiful young lady. Prospero released many good spirits from a witch called Sycorax. Of these Ariel was the chief, and Ariel tormented Caliban.",
  },
];

export function createDemoBook(): BookBundle {
  return {
    book: { ...CLASS_10_ENGLISH_META },
    topics: buildClass10EnglishTopics(),
    pages: [...INITIAL_DEMO_PAGES],
  };
}

let fullDemoBookPromise: Promise<BookBundle> | null = null;

/** Dynamically loads the full 224-page Class 10 English textbook for Demo mode on demand. */
export async function loadFullDemoBook(): Promise<BookBundle> {
  if (!fullDemoBookPromise) {
    fullDemoBookPromise = import('@shared/data/class10EnglishBook').then((mod) =>
      buildClass10EnglishBundle(mod.CLASS_10_ENGLISH_PAGES),
    );
  }
  return fullDemoBookPromise;
}

export function createDemoSeedBundles(): ClassBundle[] {
  const now = Date.now();
  const day = 86_400_000;
  const classId = DEMO_CLASS_ID;
  const book = createDemoBook();

  const fmtDate = (ts: number) => new Date(ts).toISOString().slice(0, 10);

  const students = [
    { id: 'stu-1', rollNo: 1, name: 'Ananya S.', active: true, timesAssessed: 2, lastAssessedAt: now - day * 2 },
    { id: 'stu-2', rollNo: 2, name: 'Bala Murugan', active: true, timesAssessed: 2, lastAssessedAt: now - day * 3 },
    { id: 'stu-3', rollNo: 3, name: 'Divya K.', active: true, timesAssessed: 1, lastAssessedAt: now - day * 4 },
    { id: 'stu-4', rollNo: 4, name: 'Harish V.', active: true, timesAssessed: 1, lastAssessedAt: now - day * 2 },
    { id: 'stu-5', rollNo: 5, name: 'Kavya R.', active: true, timesAssessed: 1, lastAssessedAt: now - day * 4 },
    { id: 'stu-6', rollNo: 6, name: 'Manoj P.', active: true, timesAssessed: 1, lastAssessedAt: now - day * 3 },
    { id: 'stu-7', rollNo: 7, name: 'Nandhini M.', active: true, timesAssessed: 0, lastAssessedAt: null },
    { id: 'stu-8', rollNo: 8, name: 'Praveen T.', active: true, timesAssessed: 0, lastAssessedAt: null },
    { id: 'stu-9', rollNo: 9, name: 'Roshni A.', active: true, timesAssessed: 0, lastAssessedAt: null },
    { id: 'stu-10', rollNo: 10, name: 'Sanjay L.', active: true, timesAssessed: 0, lastAssessedAt: null },
    { id: 'stu-11', rollNo: 11, name: 'Tamilselvi N.', active: true, timesAssessed: 0, lastAssessedAt: null },
    { id: 'stu-12', rollNo: 12, name: 'Vikram D.', active: true, timesAssessed: 0, lastAssessedAt: null },
  ].map((s, idx) => ({
    ...s,
    classId,
    createdAt: now - day * 20 + idx * 1000,
  }));

  const questionSets = [
    {
      id: 'set-3',
      classId,
      title: 'Prose: His First Flight (Climax & Sea Landing)',
      planDate: fmtDate(now),
      unitLabel: 'Unit 1 (June)',
      pageRange: '4-5',
      sourceText: collectPagesExcerpt(book.pages, '4-5', 8000, book.book.pageOffset),
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now - 3600_000,
    },
    {
      id: 'set-2',
      classId,
      title: 'Poem*: Life (Henry Van Dyke)',
      planDate: fmtDate(now - day * 2),
      unitLabel: 'Unit 1 (June)',
      pageRange: '17',
      sourceText: collectPagesExcerpt(book.pages, '17', 8000, book.book.pageOffset),
      usedCount: 1,
      lastUsedAt: now - day * 2,
      createdAt: now - day * 3,
    },
    {
      id: 'set-1',
      classId,
      title: 'Supplementary: The Tempest (Prospero & Ariel)',
      planDate: fmtDate(now - day * 4),
      unitLabel: 'Unit 1 (June)',
      pageRange: '21',
      sourceText: collectPagesExcerpt(book.pages, '21', 8000, book.book.pageOffset),
      usedCount: 1,
      lastUsedAt: now - day * 4,
      createdAt: now - day * 5,
    },
  ];

  const questions = [
    {
      id: 'q-4',
      setId: 'set-3',
      recallPrompt: 'On page 4 of "His First Flight", why did the mother seagull halt abreast of the ledge with a piece of fish in her beak?',
      reflectPrompt: 'How did the mother’s wise trick finally overcome the young seagull’s fear of flying? Answer in 2–3 clear English sentences.',
      keyPoints: [
        '[p.4] Mother halted just opposite the ledge with fish almost within reach',
        '[p.4] Maddened by hunger, the young seagull dived at the fish',
        '[p.4] His wings spread outward and he discovered he could soar',
      ],
      modelAnswer:
        'On page 4, the mother stopped just out of reach with a piece of fish so hunger forced the young seagull to dive forward. Once he fell into space, his wings spread naturally and he began to fly.',
      difficulty: 2 as const,
      origin: 'ai' as const,
      approved: true,
      createdAt: now - 3500_000,
    },
    {
      id: 'q-5',
      setId: 'set-3',
      recallPrompt: 'On page 5, after the young seagull landed on the green sea, what did his family offer him?',
      reflectPrompt: 'Why do you think his family praised him by offering scraps of dog-fish instead of scolding his earlier fear?',
      keyPoints: [
        '[p.5] He floated on the green sea with his belly touching the water',
        '[p.5] Family screamed, praised him, and offered scraps of dog-fish',
      ],
      modelAnswer:
        'On page 5, his family screamed joyfully, praised him, and offered scraps of dog-fish with their beaks as a reward for conquering his fear.',
      difficulty: 1 as const,
      origin: 'teacher' as const,
      approved: true,
      createdAt: now - 3400_000,
    },
    {
      id: 'q-3',
      setId: 'set-2',
      recallPrompt: 'In the poem "Life" (p.17), what two things does Henry Van Dyke refuse to do regarding the past and the future?',
      reflectPrompt: 'Explain in your own words how living with an "unreluctant soul" can help a Class 10 student handle exams and challenges.',
      keyPoints: [
        '[p.17] Not mourning for things that disappear in the dim past',
        '[p.17] Not holding back in fear from what the future veils',
        'Travels cheerfully through Youth and Age',
      ],
      modelAnswer:
        'Henry Van Dyke advises us neither to mourn over the dim past nor hold back in fear of an unknown future, but to move forward cheerfully with courage.',
      difficulty: 1 as const,
      origin: 'ai' as const,
      approved: true,
      createdAt: now - day * 3,
    },
    {
      id: 'q-1',
      setId: 'set-1',
      recallPrompt: 'On page 21 of "The Tempest", who were the two main human inhabitants of the island, and whom did Prospero release?',
      reflectPrompt: 'How did Prospero’s magic books help him protect Miranda and guide the spirits on the island?',
      keyPoints: [
        '[p.21] Prospero and his daughter Miranda lived in a rock cave',
        '[p.21] Released good spirits like Ariel from the witch Sycorax',
      ],
      modelAnswer:
        'Prospero and his daughter Miranda lived on the island in a cave, where Prospero used his magic books to free good spirits like Ariel from Sycorax.',
      difficulty: 1 as const,
      origin: 'ai' as const,
      approved: true,
      createdAt: now - day * 5,
    },
    {
      id: 'q-2',
      setId: 'set-1',
      recallPrompt: 'Why did Ariel torment Caliban according to page 21?',
      reflectPrompt: 'Do you think Ariel acted rightly in tormenting Caliban? Give one clear reason in spoken English.',
      keyPoints: ['[p.21] Caliban was the son of Prospero’s old enemy Sycorax', 'Ariel obeyed Prospero'],
      modelAnswer:
        'Ariel tormented Caliban because Caliban was the son of Sycorax, who had previously imprisoned the gentle spirits inside large trees.',
      difficulty: 2 as const,
      origin: 'teacher' as const,
      approved: true,
      createdAt: now - day * 5 + 1000,
    },
  ];

  const sessions = [
    { id: 'sess-1', classId, setId: 'set-1', targetCount: 5, startedAt: now - day * 4, endedAt: now - day * 4 + 260_000 },
    { id: 'sess-2', classId, setId: 'set-2', targetCount: 5, startedAt: now - day * 2, endedAt: now - day * 2 + 275_000 },
  ];

  const responses = [
    {
      id: 'resp-1',
      sessionId: 'sess-1',
      studentId: 'stu-1',
      questionId: 'q-1',
      setId: 'set-1',
      transcript: 'Prospero and his daughter Miranda lived in a rock cave on the island. Prospero used magic books to free good spirits like Ariel from the witch Sycorax.',
      durationSec: 42,
      wordCount: 27,
      fillerCount: 0,
      aiKnowledge: 9,
      aiCommunication: 8,
      teacherKnowledge: 9,
      teacherCommunication: 9,
      confidence: 'confident' as const,
      coveredPoints: [
        '[p.21] Prospero and his daughter Miranda lived in a rock cave',
        '[p.21] Released good spirits like Ariel from the witch Sycorax',
      ],
      aiFeedback: 'Excellent recall of characters and magical context from page 21.',
      toneAnalysis: 'Clear projection, steady pacing, and zero filler words.',
      englishExcellence: 'Well-structured complete sentences with accurate past-tense verbs.',
      practiceTip: 'Keep elaborating character motives with strong connecting words.',
      teacherNote: 'Fluent storytelling!',
      createdAt: now - day * 4 + 60_000,
    },
    {
      id: 'resp-2',
      sessionId: 'sess-1',
      studentId: 'stu-2',
      questionId: 'q-1',
      setId: 'set-1',
      transcript: 'Prospero and um Miranda stay on island. Prospero have magic books and uh free Ariel from witch Sycorax.',
      durationSec: 44,
      wordCount: 19,
      fillerCount: 2,
      aiKnowledge: 7,
      aiCommunication: 4,
      teacherKnowledge: 7,
      teacherCommunication: 4,
      confidence: 'hesitant' as const,
      coveredPoints: ['[p.21] Released good spirits like Ariel from the witch Sycorax'],
      aiFeedback: 'Accurate facts from page 21! Focus on smooth past-tense English phrasing.',
      toneAnalysis: 'Paused before nouns with two short hesitation fillers ("um", "uh").',
      englishExcellence: 'Correct nouns and characters; practice past tense ("stayed", "had", "freed").',
      practiceTip: 'Slow down slightly and speak in complete past-tense sentences without "um".',
      teacherNote: 'Good story recall, guide on verb tense.',
      createdAt: now - day * 4 + 125_000,
    },
    {
      id: 'resp-3',
      sessionId: 'sess-1',
      studentId: 'stu-3',
      questionId: 'q-2',
      setId: 'set-1',
      transcript: 'Caliban is actually the son of Sycorax so Ariel was teasing him, maybe a little unfair I think.',
      durationSec: 38,
      wordCount: 19,
      fillerCount: 0,
      aiKnowledge: 6,
      aiCommunication: 7,
      teacherKnowledge: 6,
      teacherCommunication: 8,
      confidence: 'confident' as const,
      coveredPoints: ['[p.21] Caliban was the son of Prospero’s old enemy Sycorax'],
      aiFeedback: 'Clear personal opinion! Connect back to Sycorax imprisoning the spirits.',
      toneAnalysis: 'Confident conversational tone and fluent delivery.',
      englishExcellence: 'Natural expression; use "because" to justify both sides.',
      practiceTip: 'Cite one specific detail from the text to support your moral judgment.',
      teacherNote: null,
      createdAt: now - day * 4 + 190_000,
    },
    {
      id: 'resp-4',
      sessionId: 'sess-2',
      studentId: 'stu-1',
      questionId: 'q-3',
      setId: 'set-2',
      transcript: 'Henry Van Dyke says we should not mourn for the past or fear what the future hides. As a student, an unreluctant soul helps us face board exams bravely.',
      durationSec: 40,
      wordCount: 29,
      fillerCount: 0,
      aiKnowledge: 9,
      aiCommunication: 9,
      teacherKnowledge: 9,
      teacherCommunication: 9,
      confidence: 'confident' as const,
      coveredPoints: [
        '[p.17] Not mourning for things that disappear in the dim past',
        '[p.17] Not holding back in fear from what the future veils',
      ],
      aiFeedback: 'Outstanding! Connected the poem’s phrasing directly to Class 10 student life.',
      toneAnalysis: 'Warm, articulate voice with strong emphasis on poem imagery.',
      englishExcellence: 'Strong vocabulary ("unreluctant soul") and smooth complex sentences.',
      practiceTip: 'Try quoting a brief poetic phrase smoothly mid-explanation.',
      teacherNote: null,
      createdAt: now - day * 2 + 80_000,
    },
    {
      id: 'resp-5',
      sessionId: 'sess-2',
      studentId: 'stu-4',
      questionId: 'q-3',
      setId: 'set-2',
      transcript: 'Do not cry for past and um do not scare for future. Be happy always.',
      durationSec: 34,
      wordCount: 15,
      fillerCount: 1,
      aiKnowledge: 5,
      aiCommunication: 5,
      teacherKnowledge: 5,
      teacherCommunication: 5,
      confidence: 'steady' as const,
      coveredPoints: [],
      aiFeedback: 'Good core message! Mention the poem’s exact words ("mourn", "future veils").',
      toneAnalysis: 'Steady, earnest tone; slightly rushed at the end.',
      englishExcellence: 'Simple, clear idea; expand phrases like "be afraid of" instead of "scare for".',
      practiceTip: 'Echo one line from the stanza before giving your personal reflection.',
      teacherNote: null,
      createdAt: now - day * 2 + 145_000,
    },
    {
      id: 'resp-6',
      sessionId: 'sess-2',
      studentId: 'stu-2',
      questionId: 'q-3',
      setId: 'set-2',
      transcript: 'Poet says do not mourn past things and do not fear future. Live life happily from youth to old age.',
      durationSec: 39,
      wordCount: 21,
      fillerCount: 0,
      aiKnowledge: 8,
      aiCommunication: 6,
      teacherKnowledge: 8,
      teacherCommunication: 6,
      confidence: 'steady' as const,
      coveredPoints: [
        '[p.17] Not mourning for things that disappear in the dim past',
        'Travels cheerfully through Youth and Age',
      ],
      aiFeedback: 'Great improvement! Covered both ideas clearly and dropped filler words.',
      toneAnalysis: 'Clearer pronunciation and steadier cadence than last week.',
      englishExcellence: 'Crisp direct sentences; add "that" or "for" after verbs ("mourn for", "fear the").',
      practiceTip: 'Connect the poem theme to a concrete student goal next time.',
      teacherNote: 'Communication improving nicely!',
      createdAt: now - day * 2 + 215_000,
    },
    {
      id: 'resp-7',
      sessionId: 'sess-1',
      studentId: 'stu-5',
      questionId: 'q-2',
      setId: 'set-1',
      transcript: 'Ariel teased Caliban because his mother Sycorax was Prospero’s enemy who trapped spirits inside trees.',
      durationSec: 36,
      wordCount: 16,
      fillerCount: 0,
      aiKnowledge: 8,
      aiCommunication: 7,
      teacherKnowledge: 8,
      teacherCommunication: 7,
      confidence: 'steady' as const,
      coveredPoints: ['[p.21] Caliban was the son of Prospero’s old enemy Sycorax', 'Ariel obeyed Prospero'],
      aiFeedback: 'Accurate causal explanation directly linked to page 21 details.',
      toneAnalysis: 'Calm, confident delivery with zero fillers.',
      englishExcellence: 'Accurate cause-and-effect sentence structure.',
      practiceTip: 'Add one reflection sentence about forgiveness vs punishment.',
      teacherNote: null,
      createdAt: now - day * 4 + 245_000,
    },
    {
      id: 'resp-8',
      sessionId: 'sess-2',
      studentId: 'stu-6',
      questionId: 'q-3',
      setId: 'set-2',
      transcript: 'Life poem tells us to be brave and happy.',
      durationSec: 32,
      wordCount: 9,
      fillerCount: 1,
      aiKnowledge: 4,
      aiCommunication: 4,
      teacherKnowledge: 4,
      teacherCommunication: 4,
      confidence: 'hesitant' as const,
      coveredPoints: [],
      aiFeedback: 'Good start! Add two specific ideas from page 17 about the past and future.',
      toneAnalysis: 'Brief and tentative; encourage fuller explanations.',
      englishExcellence: 'Correct basic sentence; add a second sentence starting with "For example...".',
      practiceTip: 'Practice recalling two poem phrases first: "dim past" and "unreluctant soul".',
      teacherNote: 'Encourage longer 2-sentence answers.',
      createdAt: now - day * 2 + 275_000,
    },
  ];

  return [
    {
      classroom: {
        id: classId,
        teacherId: DEMO_TEACHER.id,
        name: 'Class 10',
        section: 'A',
        subject: 'English',
        sessionSize: 5,
        bookId: CLASS_10_ENGLISH_BOOK_ID,
        createdAt: now - day * 20,
      },
      book,
      students,
      questionSets,
      questions,
      sessions,
      responses,
    },
  ];
}

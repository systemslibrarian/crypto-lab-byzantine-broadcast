import {
  readingEntries,
  withReadingNotes,
  type ReadingData,
  type ReadingPaper,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';
import readingList from './reading.json';

/** One record of src/reading.json, the page's Further reading list. That list is written into
 * index.html and README.md by scripts/reading-sync.mjs (npm run reading:write). */
export interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string | null;
  readonly catalogId: string | null;
  readonly checkedUtc: string;
  readonly officialSource?: string;
  readonly linkLabel?: string;
  readonly noDoiReason?: string;
  readonly note: string;
}

export const READING_LIST: readonly ReadingRecord[] = readingList;

const LSP = '10.1145/357172.357176';
const PSL = '10.1145/322186.322188';
const FLM = '10.1007/BF01843568';
const DS = '10.1137/0212045';
const LLR = '10.1145/509907.509982';
const RFC8032 = '10.17487/RFC8032';
const BRACHA = '10.1016/0890-5401(87)90054-X';
const FLP = '10.1145/3149.214121';
const CKS = '10.1007/s00145-005-0318-0';
const SHORT_NAMES: Readonly<Record<string, string>> = {
  [LSP]: 'Lamport, Shostak and Pease (TOPLAS 1982)',
  [PSL]: 'Pease, Shostak and Lamport (JACM 1980)',
  [FLM]: 'Fischer, Lynch and Merritt (Distributed Computing 1986)',
  [DS]: 'Dolev and Strong (SIAM J. Comput. 1983)',
  [RFC8032]: 'RFC 8032 (2017)',
  [LLR]: 'Lindell, Lysyanskaya and Rabin (STOC 2002)',
  [BRACHA]: 'Bracha (Information and Computation 1987)',
  [FLP]: 'Fischer, Lynch and Paterson (JACM 1985)',
  [CKS]: 'Cachin, Kursawe and Shoup (J. Cryptology 2005)',
};

const keyOf = (record: ReadingRecord): string => record.doi ?? record.officialSource ?? '';

function paperFromList(key: string): ReadingPaper {
  const record = READING_LIST.find((entry) => keyOf(entry) === key);
  const short = SHORT_NAMES[key];
  if (!record || !short) throw new Error(`An exhibit cites ${key}, which is not in src/reading.json.`);
  return {
    ...(record.doi ? { doi: record.doi } : { url: record.officialSource }),
    cite: record.citation.replace(/\.$/, ''),
    short,
    library: record.catalogId ?? key,
    checkedUtc: record.checkedUtc,
  };
}

/** Exhibit id (an element id on the page) to the Further reading entries its panel cites, with the
 * panel's own sentence. The same sentences, each after its exhibit label, make up those entries'
 * notes in src/reading.json. */
export const EXHIBIT_NOTES = {
  'panel-generals': [
    { paper: LSP, why: 'Poses the problem: a commander sends an order and every loyal lieutenant must obey the same order (IC1), and the commander’s order when the commander is loyal (IC2), with oral messages that arrive, name their sender, and whose absence is noticed (A1–A3).' },
    { paper: PSL, why: 'The earlier form of the problem, interactive consistency: solvable for, and only for, n ≥ 3m + 1 when faulty processors may lie, and for any n ≥ m when they cannot falsely relay — the gap signatures close.' },
  ],
  'panel-three': [
    { paper: LSP, why: 'Section 2: with oral messages no solution works for three generals and one traitor, because Lieutenant 1 sees the same thing when Lieutenant 2 lies and when the commander lies; section 3: OM(m), which works with more than 3m generals (Theorem 1).' },
    { paper: PSL, why: 'The rigorous proof, to which the 1982 paper refers, that agreement with lying processors needs more than 3m of them.' },
    { paper: FLM, why: 'Short proofs that Byzantine agreement — and approximate agreement, the firing squad and clock synchronization — has no solution with fewer than 3m + 1 processes, or with less than 2m + 1 connectivity, when m of them may lie.' },
  ],
  'panel-sm': [
    { paper: LSP, why: 'Section 4, Algorithm SM(m): the commander signs; a lieutenant adds each new order to V, signs it and relays it to everyone not yet on it while fewer than m lieutenants have signed; it obeys choice(V). Theorem 2: this works for any number of traitors.' },
    { paper: DS, why: 'The decision this lab uses for choice(V) — the one order if exactly one was extracted, otherwise a default — and the observation that a processor needs to relay at most two distinct values, so signed agreement costs a polynomial number of messages.' },
    { paper: RFC8032, why: 'Ed25519, the signature on every order here, with the test vectors the lab’s unit tests check, including the 1023-byte message.' },
    { paper: LLR, why: 'What one run does not promise: authenticated Byzantine agreement cannot be run in parallel or concurrently, even twice, when a third or more of the parties are faulty, unless the runs carry unique session identifiers.' },
  ],
  'panel-cut': [
    { paper: LSP, why: 'Section 6: in SM(m) a processor waits until T0 + k(μ + τ) for any message with k signatures — so relaying runs until m lieutenants have signed, m + 1 rounds in all.' },
    { paper: DS, why: 'Theorem 2: Byzantine agreement cannot be reached within t or fewer phases against t faults, even with authentication — the general fact behind this one constructed schedule.' },
  ],
  'panel-bracha': [
    { paper: BRACHA, why: 'Figure 1, the broadcast primitive: INITIAL, ECHO when one initial or more than (n + t)/2 echoes or t + 1 readies arrive, READY on more than (n + t)/2 echoes or t + 1 readies, accept on 2t + 1 readies; Lemmas 1 to 4 prove it reliable for t < n/3.' },
    { paper: FLP, why: 'Why the exhibit stops at broadcast: every deterministic asynchronous consensus protocol can fail to terminate with even one faulty process.' },
    { paper: CKS, why: 'The extension not built here: asynchronous Byzantine agreement that tolerates the maximum number of corrupted parties and runs in constant expected time, using threshold signatures and a cryptographic common coin.' },
  ],
  challenge: [
    { paper: LSP, why: 'The games are OM(1) with three and with four generals, and SM(2) with and without its last round; the win condition is a broken IC1 or IC2.' },
    { paper: DS, why: 'Why the cut-short exercise can be won and the full one cannot: within t or fewer rounds, some faulty behaviour always defeats agreement; t + 1 rounds suffice.' },
  ],
} as const;

/** The exhibit names that head each note in the Further reading list. */
export const EXHIBIT_LABELS: Readonly<Record<keyof typeof EXHIBIT_NOTES, string>> = {
  'panel-generals': 'The generals',
  'panel-three': 'Three generals, one traitor',
  'panel-sm': 'Signed messages SM(m)',
  'panel-cut': 'Why enough rounds matter',
  'panel-bracha': 'Bracha broadcast',
  challenge: 'Challenge',
};

const EXHIBIT_READING: ReadingData = {
  papers: Object.fromEntries(Object.keys(SHORT_NAMES).map((key) => [key, paperFromList(key)])),
  exhibits: EXHIBIT_NOTES,
  labels: EXHIBIT_LABELS,
};

export function withReading(id: keyof typeof EXHIBIT_NOTES, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(EXHIBIT_READING, id, card);
}

/** The papers the exhibits cite, each with its exhibit notes. */
export function readingSources() {
  return readingEntries(EXHIBIT_READING);
}

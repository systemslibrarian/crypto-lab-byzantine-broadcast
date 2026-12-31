import { mountStudentWorkspace, type StudentExercise } from 'crypto-lab-hidden-bit/experiments';
import 'crypto-lab-hidden-bit/experiments/style.css';
import { createBbGame, EXERCISES, MAX_MESSAGES, type BbAnswer, type ExerciseId } from './challenge/bb-game';
import { withReading } from './reading';

export const PYTHON_WORKED = `def build_input(oracle) -> dict:
    g = oracle.setup()
    me = [t for t in g["traitors"] if t != 0]  # the traitorous lieutenants
    if not g["signed"]:
        # Oral messages: every loyal lieutenant hears ATTACK from the loyal commander.
        # Tell each of them that the commander said RETREAT.
        return {"messages": [{"round": 1, "from": me[0], "to": v, "value": "RETREAT"} for v in g["loyal"]]}
    # Signed messages: a signed ATTACK that passes only through traitors and reaches ONE
    # loyal lieutenant as late as the chain allows - round len(me), signed by 0 then me.
    chain = [0] + me
    return {"messages": [{"round": len(me), "from": me[-1], "to": g["loyal"][0], "value": "ATTACK", "chain": chain}]}
`;

export const PYTHON_CONTROL = `def build_input(oracle) -> dict:
    g = oracle.setup()
    me = [t for t in g["traitors"] if t != 0]
    if not g["signed"]:
        # Control: tell the truth.
        return {"messages": [{"round": 1, "from": me[0], "to": v, "value": g["commanderOrder"]} for v in g["loyal"]]}
    # Control: the commander equivocates in round 0, while every loyal lieutenant can still relay.
    return {"messages": [{"round": 0, "from": 0, "to": v, "value": "ATTACK" if i == 0 else "RETREAT", "chain": [0]}
                         for i, v in enumerate(g["loyal"])]}
`;

export const PYTHON_STARTER = `def build_input(oracle) -> dict:
    g = oracle.setup()
    # g["n"], g["m"], g["signed"], g["rounds"]: the protocol. Rounds run from 0 to g["rounds"] - 1.
    # g["traitors"]: the generals you control (0 is the commander). g["loyal"]: the loyal lieutenants.
    # g["commanderLoyal"], g["commanderOrder"]: in the oral exercises the commander is loyal.
    me = [t for t in g["traitors"] if t != 0]
    # A message: {"round": r, "from": a traitor, "to": a lieutenant, "value": "ATTACK" or "RETREAT"},
    # plus, when g["signed"], "chain": the signers, commander first, such as [0] or [0, me[0]].
    # TODO: make two loyal lieutenants disagree, or one disobey a loyal commander.
    # This starter behaves like loyal generals.
    if not g["signed"]:
        return {"messages": [{"round": 1, "from": me[0], "to": v, "value": g["commanderOrder"]} for v in g["loyal"]]}
    return {"messages": [{"round": 0, "from": 0, "to": v, "value": "ATTACK", "chain": [0]} for v in g["loyal"] + me]}
`;

const JS_WORKED = `async function attack(oracle) {
  const g = await oracle.setup();
  const me = g.traitors.filter((t) => t !== 0);
  if (!g.signed) return { messages: g.loyal.map((to) => ({ round: 1, from: me[0], to, value: 'RETREAT' })) };
  return { messages: [{ round: me.length, from: me[me.length - 1], to: g.loyal[0], value: 'ATTACK', chain: [0, ...me] }] };
}`;
const JS_CONTROL = `async function attack(oracle) {
  const g = await oracle.setup();
  const me = g.traitors.filter((t) => t !== 0);
  if (!g.signed) return { messages: g.loyal.map((to) => ({ round: 1, from: me[0], to, value: g.commanderOrder })) };
  return { messages: g.loyal.map((to, i) => ({ round: 0, from: 0, to, value: i === 0 ? 'ATTACK' : 'RETREAT', chain: [0] })) };
}`;
const starter = `async function attack(oracle) {
  const g = await oracle.setup();
  const me = g.traitors.filter((t) => t !== 0);
  if (!g.signed) return { messages: g.loyal.map((to) => ({ round: 1, from: me[0], to, value: g.commanderOrder })) };
  return { messages: [...g.loyal, ...me].map((to) => ({ round: 0, from: 0, to, value: 'ATTACK', chain: [0] })) };
}`;

const apiHint = 'async function attack(oracle) returns { messages }: everything the traitors send. await oracle.setup() tells you who the traitors are.';
const pythonApiHint = `def build_input(oracle) -> dict: return {"messages": [...]}, at most ${MAX_MESSAGES} messages. Call oracle.setup() once, with no arguments, first. It returns {"exercise", "n", "m", "signed", "rounds", "traitors", "loyal", "commanderLoyal", "commanderOrder"}. Each message is {"round", "from", "to", "value"} with value "ATTACK" or "RETREAT", plus "chain" (a list of general ids, commander first) when signed.`;

const QUICK_REFERENCE: readonly [string, string][] = [
  ['Follow the starter', 'Your function is <code>def build_input(oracle) -&gt; dict</code>. It returns <code>{"messages": [...]}</code>: every message the traitors send, and nothing else is sent.'],
  ['Synchronous functions', 'Call the oracle without <code>await</code>: <code>g = oracle.setup()</code>. A program that starts with <code>async def</code> must write <code>await oracle.setup()</code>.'],
  ['Return shapes', 'A message is a dict: <code>{"round": 1, "from": 3, "to": 2, "value": "RETREAT"}</code>, plus <code>"chain": [0, 3]</code> in the signed exercises. General 0 is the commander.'],
  ['Bytes:', ''],
  ['Helpers:', ''],
  ['Compare bytes', ''],
];

function adaptQuickReference(panel: HTMLElement): void {
  const helpers = panel.querySelector<HTMLElement>('#student-python-helpers-help');
  if (helpers) {
    helpers.textContent = 'This game deals in lists of messages, not bytes. The page makes every signature for you: your traitors sign with their own keys, and a loyal signature is copied only from an order a traitor received.';
    helpers.dataset.labReference = 'byzantine-broadcast';
  }
  for (const item of panel.querySelectorAll<HTMLLIElement>('#student-python-reference li')) {
    const text = item.textContent ?? '';
    const match = QUICK_REFERENCE.find(([start]) => text.startsWith(start));
    if (!match) continue;
    if (match[1]) {
      item.innerHTML = match[1];
      item.dataset.labReference = 'byzantine-broadcast';
    } else item.remove();
  }
}

const EXPLAIN: Readonly<Record<ExerciseId, { best: string; why: string; control: string }>> = {
  'oral-three': { best: '100%', why: 'Three generals, oral messages. The loyal lieutenant hears ATTACK from the commander and RETREAT from you; with no majority it takes RETREAT and disobeys a loyal commander. LSP §2: no rule survives every traitor here.', control: 'Success 0%: the truth changes nothing.' },
  'oral-four': { best: '0%', why: 'A fourth general outvotes your lie: each loyal lieutenant hears ATTACK from the commander and from the other loyal lieutenant, RETREAT only from you. OM(1) holds with more than 3m generals.', control: 'Success 0%.' },
  'signed-full': { best: '0%', why: 'SM(2) runs three rounds. Your late chain reaches one loyal lieutenant in round 1, with one lieutenant signature; it still has round 2 to sign and relay, so every loyal lieutenant ends with the same set V.', control: 'Success 0%: an order sent in round 0 is relayed to everyone.' },
  'signed-short': { best: '100%', why: 'SM(1) against two traitors: the chain reaches one loyal lieutenant in the last round, and SM(1) does not relay an order that already carries one lieutenant signature. It obeys ATTACK; the others heard nothing and retreat.', control: 'Success 0%.' },
};

function exercise(id: ExerciseId): StudentExercise<BbAnswer> {
  const ex = EXERCISES[id];
  const e = EXPLAIN[id];
  return {
    id,
    label: ex.label,
    description: ex.signed
      ? `${ex.n} generals, ${ex.m} of them traitors: the commander and one lieutenant, both yours. The loyal lieutenants run SM(${ex.relayDepth}) with real Ed25519 signatures over ${ex.relayDepth + 1} rounds. Make two loyal lieutenants obey different orders.`
      : `${ex.n} generals; the commander is loyal and orders ATTACK. One lieutenant is a traitor — yours. The loyal lieutenants run OM(1) with oral messages. Make a loyal lieutenant disobey, or two of them disagree.`,
    inputHint: 'oracle.setup() returns the generals, the traitors you control, the loyal lieutenants and the rounds.',
    apiHint,
    metric: {
      kind: 'build',
      explanation: `Success rate = games in which the loyal generals broke IC1 or IC2 ÷ games. Each game draws a new traitor lieutenant${ex.signed ? ' and new Ed25519 keys for every general' : ''}. The 95% interval is the Wilson interval. The best possible success here is ${e.best}.`,
    },
    card: withReading('challenge', {
      construction: ex.label,
      game: ex.signed
        ? 'The page signs every traitor position with that traitor’s key and copies a loyal general’s signature only from an order a traitor received; anything else gets 64 zero bytes and fails verification. Loyal lieutenants check form, round and every signature.'
        : 'Each loyal lieutenant takes the majority of what the commander told it and what each other lieutenant says the commander said, and RETREAT when there is no majority.',
      budget: `One call of oracle.setup and at most ${MAX_MESSAGES} messages in each game.`,
      predict: 'Before you run: in which exercises can traitors make the loyal generals fail, and which rule of the protocol stops them in the others?',
    }),
    starter,
    python: { starter: PYTHON_STARTER, apiHint: pythonApiHint },
    worked: {
      source: JS_WORKED,
      pythonSource: PYTHON_WORKED,
      title: 'Lie in the oral games; deliver a signed order through traitors, late',
      prediction: `Success ${e.best}.`,
      explanation: e.why,
      extension: {
        source: JS_CONTROL,
        pythonSource: PYTHON_CONTROL,
        title: 'Control: tell the truth, or equivocate early',
        prediction: e.control,
        explanation: 'The control shows what the protocols stop: a truthful traitor changes nothing, and an equivocating commander is exposed when the loyal lieutenants relay its two signed orders.',
      },
    },
    createGame: () => createBbGame(id),
  };
}

export const bbExercises: readonly StudentExercise<BbAnswer>[] = (Object.keys(EXERCISES) as ExerciseId[]).map(exercise);

export function mountBbChallenge(panel: HTMLElement): void {
  mountStudentWorkspace(panel, {
    exercises: bbExercises,
    kind: 'Build',
    level: 'Advanced',
    goal: 'Play the traitors: write a Python program that plans every message your traitors send — and find out when lies break agreement and when signatures and enough rounds stop them.',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    intro: 'Byzantine agreement promises that loyal generals obey the same order, and the loyal commander’s order when it is loyal. You control the traitors. You write down every message they send; the page runs the real protocol with your messages and checks the loyal generals’ decisions.',
    rules: 'Your program must call oracle.setup() once, with no arguments, and return {"messages": [...]} — at most 64 messages, each from one of your traitors, in a round the exercise has. You win when two loyal lieutenants obey different orders or one disobeys a loyal commander. A second setup, a malformed message, an error or a timeout stops the whole batch.',
    runtimeHint: 'Each game runs your program again from the start, with a new traitor and new keys. Python runs in a separate worker. A game that takes longer than 4 seconds stops the worker; the next Run starts a new one.',
    traceHint: 'The record shows, for each game, the traitors you were given and how many rounds the protocol ran.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Before running, predict for each exercise whether traitors can make the loyal generals fail.',
        'Run the starter, the worked program and the control on each exercise. Do the results match your predictions?',
        'Explain why a fourth general defeats the oral lie, and why a signature defeats the equivocating commander.',
        'Exhibit 04 shows the late chain. Say how many rounds SM(m) needs against m traitors, and why one fewer fails.',
      ],
      handIn: 'Hand in your Python program, your predictions, the measured success rates, and one paragraph on what signatures buy in Byzantine agreement and what they cannot.',
      link: { href: 'https://github.com/systemslibrarian/crypto-lab-byzantine-broadcast/blob/main/docs/attack-challenge.md', label: 'Instructor and student worksheet' },
    },
    defaultTrials: 16,
    maxTrials: 1000,
    pythonKit: { href: 'byzantine-broadcast-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'byzantine-broadcast-traitor-experiment.json',
    onMount: adaptQuickReference,
  });
}

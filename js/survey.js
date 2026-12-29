// The family survey that becomes a "Who said it?" category. Questions come from
// the Family Portraits list; answers are typed on phones while everyone waits.

export const SURVEY_ANSWER_LIMIT = 80;
const MAX_CLUES = 5;

function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Random "who said it" prompts from the gentler two moods, avoiding any in `taken`. */
export function drawQuestions(bank, count = 3, taken = [], rand = Math.random) {
  const all = [...bank.said.sweet, ...bank.said.roast].filter((text) => !taken.includes(text));
  return shuffle(all, rand).slice(0, count);
}

/** What one phone sent: { questionId: answer }, trimmed, blanks left out. */
export const surveyAnswers = (questions, sent) => questions
  .map((question) => ({ question, said: String(sent?.[question.id] ?? '').trim().slice(0, SURVEY_ANSWER_LIMIT) }))
  .filter(({ said }) => said);

/** The new column for the board, or null unless at least two people answered. */
export function surveyCategory(questions, answers, players, order, rand = Math.random) {
  const people = shuffle(order, rand).map((id) => shuffle(surveyAnswers(questions, answers?.[id]), rand)
    .map((entry) => ({ ...entry, id })));
  // Two people giving the same answer could not be told apart, so neither is used.
  const words = ({ question, said }) => `${question.id} ${said.toLowerCase()}`;
  const times = {};
  for (const entry of people.flat()) times[words(entry)] = (times[words(entry)] || 0) + 1;
  const usable = people.map((list) => list.filter((entry) => times[words(entry)] === 1)).filter((list) => list.length);
  if (usable.length < 2) return null;

  // One from each person before anybody appears twice.
  const picked = [];
  for (let turn = 0; turn < questions.length; turn++) {
    for (const list of usable) if (list[turn] && picked.length < MAX_CLUES) picked.push(list[turn]);
  }

  return {
    name: 'Who said it?',
    art: '💬',
    clues: shuffle(picked, rand).map(({ question, said, id }, i) => {
      const name = players[id].name;
      const others = shuffle(order.filter((other) => other !== id), rand).map((other) => players[other].name);
      return {
        value: (i + 1) * 100,
        clue: `${question.text}${question.text.endsWith('?') ? '' : ':'} “${said}”`,
        answer: name,
        talk: 'Ask for the story behind it.',
        by: id, // whoever wrote it sits this one out
        survey: { q: question.id, a: said },
        ...(others.length >= 3 ? { choices: [name, ...others.slice(0, 3)], choicePrompt: 'Who said it?' } : {}),
      };
    }),
  };
}

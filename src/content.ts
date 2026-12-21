export type Doc = {
  id: string;
  title: string;
  author: string;
  format: string;
  progress: number;
  collection: string;
  cover: string;
  minutes: number;
  date: string;
  favorite?: boolean;
  text?: string;
  url?: string;
};
export const docs: Doc[] = [
  {
    id: "money",
    title: "The Psychology of Money",
    author: "Morgan Housel",
    format: "EPUB",
    progress: 42,
    collection: "Psychology",
    cover: "money",
    minutes: 200,
    date: "Yesterday",
    favorite: true,
  },
  {
    id: "deep",
    title: "Deep Work",
    author: "Cal Newport",
    format: "EPUB",
    progress: 67,
    collection: "Computer Science",
    cover: "deep",
    minutes: 76,
    date: "May 18",
  },
  {
    id: "thinking",
    title: "Thinking, Fast and Slow",
    author: "Daniel Kahneman",
    format: "PDF",
    progress: 28,
    collection: "Psychology",
    cover: "thinking",
    minutes: 185,
    date: "May 17",
  },
  {
    id: "design",
    title: "The Design of Everyday Things",
    author: "Don Norman",
    format: "EPUB",
    progress: 15,
    collection: "Research",
    cover: "design",
    minutes: 215,
    date: "May 16",
  },
  {
    id: "notes",
    title: "Research Notes",
    author: "Personal notebook",
    format: "HTML",
    progress: 81,
    collection: "Research",
    cover: "paper",
    minutes: 13,
    date: "May 16",
  },
  {
    id: "stoic",
    title: "Meditations",
    author: "Marcus Aurelius",
    format: "EPUB",
    progress: 100,
    collection: "Philosophy",
    cover: "stoic",
    minutes: 0,
    date: "May 12",
  },
  {
    id: "attention",
    title: "A Field Guide to Attention",
    author: "Maya Chen",
    format: "PDF",
    progress: 0,
    collection: "Research",
    cover: "paper",
    minutes: 38,
    date: "May 11",
  },
  {
    id: "systems",
    title: "Thinking in Systems",
    author: "Donella Meadows",
    format: "PDF",
    progress: 34,
    collection: "Computer Science",
    cover: "thinking",
    minutes: 144,
    date: "May 10",
  },
  {
    id: "trees",
    title: "Notes on Decision Trees",
    author: "Alex Morgan",
    format: "PDF",
    progress: 0,
    collection: "Computer Science",
    cover: "paper",
    minutes: 24,
    date: "May 9",
  },
  {
    id: "walk",
    title: "In Praise of Walking",
    author: "Nina Ellis",
    format: "HTML",
    progress: 100,
    collection: "Philosophy",
    cover: "paper",
    minutes: 0,
    date: "May 8",
  },
  {
    id: "slow",
    title: "The Case for Slow Reading",
    author: "Eleanor Brooks",
    format: "HTML",
    progress: 0,
    collection: "Books to Read",
    cover: "paper",
    minutes: 12,
    date: "May 7",
  },
  {
    id: "margin",
    title: "On Writing in the Margins",
    author: "Personal notebook",
    format: "MD",
    progress: 53,
    collection: "Research",
    cover: "paper",
    minutes: 6,
    date: "May 6",
  },
  {
    id: "queue",
    title: "A Winter Reading List",
    author: "Personal notebook",
    format: "MD",
    progress: 0,
    collection: "Books to Read",
    cover: "paper",
    minutes: 8,
    date: "May 5",
  },
];
export const collections = [
  "Psychology",
  "Computer Science",
  "Philosophy",
  "Research",
  "Books to Read",
];
export const chapters = [
  "No One’s Crazy",
  "Luck & Risk",
  "Never Enough",
  "Confounding Compounding",
  "Getting Wealthy vs. Staying Wealthy",
  "Tails, You Win",
  "Freedom",
  "Man in the Car Paradox",
  "Wealth Is What You Don’t See",
  "Save Money",
];
export const chapterSummaries = [
  "Two people can look at the same investment and see entirely different possibilities. One remembers a family business that survived a recession; the other remembers a parent losing a job in one. Their disagreement begins long before either of them looks at a balance sheet.",
  "A good outcome does not tell us everything about the decision that preceded it. Opportunity, timing, and the choices of other people all shape what follows. The most useful stories leave room for the things their subjects could not control.",
  "A finish line has little value if we move it every time we arrive. The habit of deciding what is enough is not a rejection of ambition. It is a way to keep ambition from putting the rest of our life at risk.",
  "",
  "The skills that help us build something are not always the skills that let us keep it. There is a difference between cultivating an opportunity and protecting the conditions that allow it to continue.",
  "In a large collection of outcomes, a few unusual results can account for much of the total. A library may contain hundreds of books, but a handful of them change the way we look at nearly everything else.",
  "The value of having more is often easiest to see in the things we no longer have to do. A little flexibility in a day can be worth more than anything we might buy with the same amount of money.",
  "Objects may draw our attention, but the people who own them can remain invisible. The admiration we imagine receiving is often directed toward the thing itself, not toward us.",
  "What is visible is what has been spent. The quieter alternatives—time to think, room to wait, the freedom to change direction—are harder to notice precisely because they have not been turned into objects.",
  "Savings do not need a single named destination. They create a small space between what happens and what we have to do about it. That space can be useful in ways that are impossible to predict in advance.",
];
export const chapterSubtitle = "Small things, repeated long enough, become extraordinary.";
export const moneyParagraphs = [
  "There is a tendency to look for the extraordinary decision behind an extraordinary result. We imagine an insight, a brilliant move, a moment when someone saw what everyone else had missed. But some of the most remarkable outcomes have a quieter explanation: something good kept going for a very long time.",
  "Compounding is easy to describe and surprisingly hard to feel. We understand a steady increase because we see it everywhere: a stack of pages, a row of savings, one more walk around the neighborhood. But when growth begins to build upon itself, our intuition lags behind the arithmetic. The early years look almost uneventful. It is only later that the difference becomes hard to ignore.",
  "Consider two readers. One waits for the perfect free afternoon; the other reads a little every evening before bed. In a week, there is almost nothing to distinguish them. Over a few years, one of them has been quietly building a library of experiences that no single afternoon could provide.",
  "When a process feels uneventful, it is tempting to interrupt it. We look for a better method, a quicker result, or some proof that the time we spent mattered. Yet the conditions that make steady growth possible are often almost invisible: enough room to make mistakes, a rhythm we can sustain, and the willingness to begin again tomorrow.",
  "The most practical question is not always how to make something grow faster. Sometimes it is what would make it possible to keep going. A modest pace that fits into ordinary life has an advantage no extraordinary burst of enthusiasm can guarantee: it is there again the following day.",
];
export const pullQuote = "Time is the quiet ingredient we tend to leave out of the story.";
export const excerpts: Record<string, string> = {
  deep: "Attention is not simply something we spend. It is something we shape by the way we work. An afternoon set aside for one demanding question feels quite different from an afternoon cut into dozens of small obligations. The difference is not visible on a calendar, but it is visible in what we make.",
  thinking:
    "When an answer comes to mind easily, it is natural to assume that the question was easy. Yet fluency can hide the work we have not done. A familiar example may feel more representative than it really is, and an unfamiliar explanation may feel doubtful even when it is well supported.",
  design:
    "A door is a small lesson in how objects communicate. A flat plate suggests pushing; a handle offers a place to pull. When these cues conflict with what the door can do, the person gets blamed for a mistake that the designer could have prevented.",
  notes:
    "In the first observation, participants paused at the transition between a chapter and its notes. They did not want more controls. They wanted a reliable way to return to the sentence that had led them away from the text.",
  stoic:
    "Begin the morning by considering what belongs to you to do. It is enough to meet a difficult thing without becoming difficult yourself. The business of living, like the business of reading, is attended to one line at a time.",
  attention:
    "Attention changes with the situation. A familiar task in a well-lit, quiet room may take less effort than the same task at the end of a crowded day. Any account of attention that begins and ends with willpower misses the effect of surroundings.",
  systems:
    "A reservoir offers a useful starting point for thinking about systems. A stream fills it and an outlet drains it. The depth we see at any moment tells us about earlier conditions as much as it tells us about the current rate of flow.",
  trees:
    "A decision tree begins with a question. The useful question is not necessarily the one we would ask first in conversation; it is the one that separates the examples in a way that helps us predict an outcome.",
  walk: "The city looks different at the speed of a walk. Shop windows become landmarks, the afternoon light turns a corner into a place worth remembering, and a route that felt like a line on a map begins to feel like a sequence of rooms.",
  slow: "A difficult page sometimes asks us to stay with it longer than we intended. Reading slowly is not a rule about speed. It is permission to let the text set the pace, especially when it introduces an idea we do not yet have words for.",
  margin:
    "The margin is a place for a conversation. I write down what surprised me, what I resisted, and what an idea reminded me of. When I open the book again, the handwriting tells me where my thinking was the last time I visited.",
  queue:
    "This winter I am leaving room for old favorites as well as new books. A short list is easier to return to: one book about the natural world, one collection of essays, and one novel long enough to last through a stretch of cold evenings.",
};
export type Annotation = {
  id: string;
  doc: string;
  chapter: number;
  passage: string;
  color: string;
  title?: string;
  note?: string;
  collection?: string;
  anchor?: string;
  kind: "highlight" | "note" | "bookmark";
  date: string;
};
export const initialAnnotations: Annotation[] = [
  {
    id: "a1",
    doc: "money",
    chapter: 3,
    passage: "It is only later that the difference becomes hard to ignore.",
    color: "yellow",
    kind: "highlight",
    anchor: "p1",
    date: "May 19",
  },
  {
    id: "a2",
    doc: "money",
    chapter: 2,
    passage: "A finish line has little value if we move it every time we arrive.",
    color: "green",
    kind: "note",
    title: "Deciding what is enough",
    note: "A useful reminder to define success before looking at someone else’s progress.",
    collection: "Psychology",
    anchor: "p0",
    date: "May 18",
  },
  {
    id: "a3",
    doc: "deep",
    chapter: 0,
    passage: "Attention is not simply something we spend.",
    color: "lavender",
    kind: "note",
    title: "A quieter kind of work",
    note: "Try the single-question afternoon next week.",
    collection: "Computer Science",
    anchor: "p0",
    date: "May 17",
  },
];
export const fontOptions = [
  "Literata",
  "Source Serif 4",
  "Georgia",
  "Inter",
  "Atkinson Hyperlegible",
  "OpenDyslexic",
];
export const timeLabel = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min} min`;

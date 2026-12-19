// RR-475 gap 10 · a one-screen strategy lesson for every CELPIP task: the format (from the frozen specs §2–§5
// only), a structure, a timing plan and the common mistakes. Our own wording; nothing copied from Paragon.
// Keyed by task type, so TypeScript refuses a task without a lesson. Each lesson links to the longer /learn
// guide for the same task, so the two never duplicate each other: this is the one-screen version.
//
// Listening and Reading: Paragon publishes timing for the whole section only, never per part, so the timing
// lines there are our suggestion and say so.

import type { CelpipTaskType } from "@prisma/client";

export type Lesson = {
  taskType: CelpipTaskType;
  part: string;
  officialName: string;
  format: string;
  structure: string[];
  timing: string[];
  mistakes: string[];
  article: string;
};

const L_TIMING_NOTE = "Paragon times the Listening section as a whole (46–55 minutes), not each part; this split is our suggestion.";
const R_TIMING_NOTE = "Paragon times the Reading section as a whole, not each part; this split is our suggestion.";

const lessons: Record<CelpipTaskType, Omit<Lesson, "taskType">> = {
  LISTENING_PROBLEM_SOLVING: {
    part: "Listening Part 1",
    officialName: "Listening to Problem Solving",
    format: "8 questions about a conversation in which people work through a problem. The audio plays once.",
    structure: [
      "Before the audio starts, read what is on screen and guess what the problem is.",
      "Track two things: what the problem is and what the speakers decide to do about it.",
      "Note the final decision, not the first idea: plans change in this part.",
    ],
    timing: [L_TIMING_NOTE, "Answer each question as soon as it appears; do not dwell on earlier ones."],
    mistakes: [
      "Choosing the first solution mentioned when a speaker later rejects it.",
      "Writing full sentences in notes and missing the next line.",
      "Letting one missed answer distract you from the next question.",
    ],
    article: "celpip-listening-part-1-problem-solving",
  },
  LISTENING_DAILY_LIFE: {
    part: "Listening Part 2",
    officialName: "Listening to a Daily Life Conversation",
    format: "5 questions about one everyday conversation. The audio plays once.",
    structure: [
      "Work out who the two people are and why they are talking in the first few lines.",
      "Listen for feelings and intentions as well as facts: questions often ask why someone says something.",
      "Note any time, place or number that is corrected during the talk.",
    ],
    timing: [L_TIMING_NOTE, "Spend no more than about 30 seconds on each question after the audio."],
    mistakes: [
      "Picking an option because it repeats words you heard, not because it matches the meaning.",
      "Ignoring tone: a polite yes can still mean no.",
    ],
    article: "celpip-listening-part-2-daily-life",
  },
  LISTENING_INFORMATION: {
    part: "Listening Part 3",
    officialName: "Listening for Information",
    format: "6 questions about a talk or conversation that gives information. The audio plays once.",
    structure: [
      "Expect a sequence: steps, options or rules. Number your notes as you hear them.",
      "Keep each detail open until the speaker finishes: an early fact is often updated later.",
      "Mark words like but, actually and instead; the answer usually follows them.",
    ],
    timing: [L_TIMING_NOTE, "Use the silence before the audio to scan all six questions."],
    mistakes: [
      "Locking in the first detail you hear about a topic.",
      "Mixing up which option belongs to which condition.",
    ],
    article: "celpip-listening-part-3-information",
  },
  LISTENING_NEWS: {
    part: "Listening Part 4",
    officialName: "Listening to a News Item",
    format: "5 questions about a short news report. The audio plays once.",
    structure: [
      "The first sentence usually states the story; write it in five words.",
      "Then note who is affected, what happens next and any numbers.",
      "Separate what the reporter says from what a quoted person says.",
    ],
    timing: [L_TIMING_NOTE, "Answer in order; news questions follow the story's order."],
    mistakes: [
      "Treating a quoted opinion as the reporter's fact.",
      "Missing the main point while writing down a number.",
    ],
    article: "celpip-listening-part-4-news-item",
  },
  LISTENING_DISCUSSION: {
    part: "Listening Part 5",
    officialName: "Listening to a Discussion",
    format: "8 questions about a discussion between several people. The audio plays once.",
    structure: [
      "Name each speaker in your notes as soon as you hear them (A, B, C).",
      "For each speaker, note their position in a few words and whether it changes.",
      "Listen for agreement and disagreement words: exactly, I'm not sure, fair point, but.",
    ],
    timing: [L_TIMING_NOTE, "This is the longest part; keep notes short so you can keep up."],
    mistakes: [
      "Giving one speaker's opinion to another.",
      "Missing that someone changes their mind by the end.",
    ],
    article: "celpip-listening-part-5-discussion",
  },
  LISTENING_VIEWPOINTS: {
    part: "Listening Part 6",
    officialName: "Listening for Viewpoints",
    format: "6 questions about a longer talk that presents more than one viewpoint. The audio plays once.",
    structure: [
      "Find the issue first, then the sides: who thinks what, and for what reason.",
      "Note the speaker's own view separately from the views they report.",
      "Expect questions on purpose and attitude, not only on facts.",
    ],
    timing: [L_TIMING_NOTE, "Leave a few seconds per question to check the option against your notes."],
    mistakes: [
      "Choosing a view the speaker reports but does not hold.",
      "Picking an extreme option when the speaker was cautious.",
    ],
    article: "celpip-listening-part-6-viewpoints",
  },
  READING_CORRESPONDENCE: {
    part: "Reading Part 1",
    officialName: "Reading Correspondence",
    format: "11 questions about correspondence, such as a letter or an email.",
    structure: [
      "Read the first message for purpose: what does the writer want?",
      "When a question sits inside a sentence, read the whole sentence before choosing.",
      "Check that your choice fits both the grammar and the writer's attitude.",
    ],
    timing: [R_TIMING_NOTE, "Aim for under a minute per question here; it is the part with the most questions."],
    mistakes: [
      "Picking an answer that fits the sentence but contradicts what the writer wants.",
      "Rereading the full text for every question instead of the lines that matter.",
    ],
    article: "celpip-reading-part-1-correspondence",
  },
  READING_DIAGRAM: {
    part: "Reading Part 2",
    officialName: "Reading to Apply a Diagram",
    format: "8 questions that ask you to use a diagram together with a short text.",
    structure: [
      "Spend your first moments on the diagram: headings, rows, units, footnotes.",
      "For each question, find the condition in the message, then the matching row or column.",
      "Check footnotes and exceptions before you choose.",
    ],
    timing: [R_TIMING_NOTE, "Do not read the diagram line by line; search it with the question in mind."],
    mistakes: [
      "Missing a footnote that rules out the obvious option.",
      "Reading the wrong row or unit (per day versus per week).",
    ],
    article: "celpip-reading-part-2-apply-a-diagram",
  },
  READING_INFORMATION: {
    part: "Reading Part 3",
    officialName: "Reading for Information",
    format: "9 questions about an informational text.",
    structure: [
      "Read each paragraph once and give it a three-word label in your head.",
      "Find the paragraph a question points to from your labels, then confirm in the text itself.",
      "If an option says the text does not give the information, choose it only after checking every paragraph.",
    ],
    timing: [R_TIMING_NOTE, "Label the paragraphs once, then answer quickly from the labels."],
    mistakes: [
      "Matching on a shared word instead of the same idea.",
      "Answering from memory instead of confirming in the text.",
    ],
    article: "celpip-reading-part-3-information",
  },
  READING_VIEWPOINTS: {
    part: "Reading Part 4",
    officialName: "Reading for Viewpoints",
    format: "10 questions about a text that presents opinions.",
    structure: [
      "Find the writer's main claim and the opposing view in the article.",
      "Note how strongly each view is held: certain, cautious or doubtful.",
      "For questions on attitude, match the exact strength of the wording.",
    ],
    timing: [R_TIMING_NOTE, "This part has the hardest text; keep some time for it at the end."],
    mistakes: [
      "Confusing the writer's view with a view the writer argues against.",
      "Choosing strong wording when the text is cautious.",
    ],
    article: "celpip-reading-part-4-viewpoints",
  },
  WRITING_EMAIL: {
    part: "Writing Task 1",
    officialName: "Writing an Email",
    format: "27 minutes, 150–200 words. An email about an everyday matter, usually with about three points to cover.",
    structure: [
      "Greeting that fits the reader (Dear Ms Lee / Hi Sam).",
      "One opening sentence that says why you are writing.",
      "One short paragraph for each point in the task, in the order given.",
      "A closing line that asks for an action or a reply, then a sign-off.",
    ],
    timing: [
      "About 3 minutes: read the task and list the points.",
      "About 18 minutes: write.",
      "About 6 minutes: check every point is covered, the tone and the word count.",
    ],
    mistakes: [
      "Missing one of the points the task lists.",
      "A tone that does not fit the reader (too casual with a manager, too stiff with a friend).",
      "Going far over or under 150–200 words; word count is part of the rating.",
    ],
    article: "celpip-writing-task-1-email",
  },
  WRITING_SURVEY: {
    part: "Writing Task 2",
    officialName: "Responding to Survey Questions",
    format: "26 minutes, 150–200 words. Pick one of two options and explain why. No email format is needed.",
    structure: [
      "State your choice in the first sentence.",
      "Two reasons, each in its own paragraph, each with an example or detail.",
      "One sentence on why the other option is weaker for you.",
      "A one-sentence close that repeats the choice.",
    ],
    timing: [
      "About 3 minutes: choose fast and list two reasons.",
      "About 17 minutes: write.",
      "About 6 minutes: check the choice is clear and the word count.",
    ],
    mistakes: [
      "Sitting on the fence or switching sides halfway through.",
      "Writing it as an email with a greeting.",
      "Reasons with no example, so the answer stays general.",
    ],
    article: "celpip-writing-task-2-survey",
  },
  SPEAKING_ADVICE: {
    part: "Speaking Task 1",
    officialName: "Giving Advice",
    format: "30 seconds to prepare, 90 seconds to speak.",
    structure: [
      "Name the person and the problem in one sentence.",
      "Two or three pieces of advice, each with a reason.",
      "A short close that encourages them.",
    ],
    timing: ["Prep: pick your two or three ideas, no full sentences.", "Speak: about 25–30 seconds per idea, so you use the full 90."],
    mistakes: ["Stopping at 45 seconds with time left.", "A list of tips with no reasons.", "Talking about yourself instead of advising them."],
    article: "celpip-speaking-task-1-giving-advice",
  },
  SPEAKING_PERSONAL_EXPERIENCE: {
    part: "Speaking Task 2",
    officialName: "Talking about a Personal Experience",
    format: "30 seconds to prepare, 60 seconds to speak.",
    structure: ["When and where it happened.", "What happened, in order, with one vivid detail.", "How it ended and what you felt or learned."],
    timing: ["Prep: choose a real or simple story fast; do not hunt for the perfect one.", "Speak: about 15 seconds of setting, 30 of story, 15 of ending."],
    mistakes: ["Spending the whole minute on background.", "Mixing past and present tense.", "No ending, so the answer just stops."],
    article: "celpip-speaking-task-2-personal-experience",
  },
  SPEAKING_DESCRIBE_SCENE: {
    part: "Speaking Task 3",
    officialName: "Describing a Scene",
    format: "30 seconds to prepare, 60 seconds to speak, about a picture.",
    structure: ["One sentence on the whole scene and the place.", "Move through it in a fixed order (left to right, or front to back).", "People: who they are, what they are doing, how they seem."],
    timing: ["Prep: choose your order and three areas to describe.", "Speak: about 20 seconds per area."],
    mistakes: ["Listing objects with no actions or details.", "Jumping around the picture so the listener gets lost.", "Running out of things to say after 30 seconds."],
    article: "celpip-speaking-task-3-describing-a-scene",
  },
  SPEAKING_PREDICTIONS: {
    part: "Speaking Task 4",
    officialName: "Making Predictions",
    format: "30 seconds to prepare, 60 seconds to speak, about the same kind of picture.",
    structure: ["One sentence linking to the scene.", "Two or three predictions, each with a reason from the picture.", "Use future forms: will, is going to, might, probably."],
    timing: ["Prep: pick the people or objects you will predict about.", "Speak: about 20 seconds per prediction."],
    mistakes: ["Describing the picture again instead of predicting.", "Predictions with no reason from the picture.", "Using only will, with no range of future forms."],
    article: "celpip-speaking-task-4-making-predictions",
  },
  SPEAKING_COMPARE_PERSUADE: {
    part: "Speaking Task 5",
    officialName: "Comparing and Persuading",
    format: "Screen 1: 60 seconds to choose an option (no speaking). Screen 2: 60 seconds to prepare, then 60 seconds to speak.",
    structure: [
      "Say your choice and who you are talking to.",
      "Compare: two ways your option beats the other one.",
      "Persuade: link those points to what the listener cares about, then ask them to agree.",
    ],
    timing: ["Choice screen: decide quickly and note why.", "Prep: note two comparisons and the listener's need.", "Speak: about 40 seconds comparing, 20 persuading."],
    mistakes: ["Comparing well but never persuading.", "Ignoring the details given about the listener.", "Praising your option without mentioning the other one."],
    article: "celpip-speaking-task-5-comparing-and-persuading",
  },
  SPEAKING_DIFFICULT_SITUATION: {
    part: "Speaking Task 6",
    officialName: "Dealing with a Difficult Situation",
    format: "60 seconds to prepare, 60 seconds to speak. You choose who to talk to and what to do.",
    structure: ["Greet the person and say why you are talking to them.", "Explain your choice and the reason for it.", "Handle their feelings: acknowledge the problem, offer a fix or a compromise."],
    timing: ["Prep: choose the option you can explain best, note two reasons.", "Speak: about 15 seconds opening, 30 reasons, 15 closing."],
    mistakes: ["Talking about the person instead of to them.", "A tone that is too blunt for a sensitive situation.", "Explaining the choice without dealing with how they will feel."],
    article: "celpip-speaking-task-6-difficult-situation",
  },
  SPEAKING_OPINIONS: {
    part: "Speaking Task 7",
    officialName: "Expressing Opinions",
    format: "30 seconds to prepare, 90 seconds to speak.",
    structure: ["State your opinion clearly in the first sentence.", "Two or three reasons, each with an example.", "A close that repeats your view in new words."],
    timing: ["Prep: pick a side and two reasons; do not try to cover both sides.", "Speak: about 30 seconds per reason."],
    mistakes: ["Starting with a long introduction and no clear view.", "Reasons with no example.", "Ending early with time left."],
    article: "celpip-speaking-task-7-expressing-opinions",
  },
  SPEAKING_UNUSUAL_SITUATION: {
    part: "Speaking Task 8",
    officialName: "Describing an Unusual Situation",
    format: "30 seconds to prepare, 60 seconds to speak. You describe an unusual picture to someone who cannot see it.",
    structure: ["Say who you are calling and why.", "Describe the unusual thing: size, shape, colour, what it is made of, what is odd about it.", "Ask what they want you to do, or suggest a next step."],
    timing: ["Prep: find the one odd thing and three details about it.", "Speak: about 10 seconds setting, 40 describing, 10 closing."],
    mistakes: ["Describing the whole scene instead of the unusual thing.", "Vague words (thing, stuff) when the listener cannot see it.", "Forgetting that you are talking to a real person on the phone."],
    article: "celpip-speaking-task-8-unusual-situation",
  },
};

export const LESSONS: readonly Lesson[] = (Object.keys(lessons) as CelpipTaskType[]).map((taskType) => ({ taskType, ...lessons[taskType] }));

export function lessonFor(taskType: CelpipTaskType): Lesson {
  return { taskType, ...lessons[taskType] };
}

/** Anchor id of a lesson on /lessons. */
export const lessonAnchor = (taskType: CelpipTaskType) => taskType.toLowerCase().replace(/_/g, "-");

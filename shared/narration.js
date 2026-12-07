/**
 * Fixed narration lines, shared by the game and scripts/generate-wizard-voices.mjs (which
 * pre-records them so the Archmage never waits on live TTS for these).
 */

export const ZONE1_NARRATION_LINES = [
  { habit: null, text: "Welcome, apprentice! Every great spell does four things." },
  { habit: "clear_goal", text: "One: say WHAT you want." },
  { habit: "context_pointing", text: "Two: say WHICH one." },
  { habit: "constraints_guardrails", text: "Three: say what to AVOID." },
  { habit: "verification", text: "Four: ask it to CHECK it worked." },
  { habit: null, text: "You'll practise each one on a dummy. Walk over and press E." },
];

/** Zone 2 opens with a quick recall of the four habits before meeting the first helper. */
export const ZONE2_RECALL_LINES = [
  { habit: null, text: "Quick recall! Every great spell does four things." },
  { habit: "clear_goal", text: "WHAT you want." },
  { habit: "context_pointing", text: "WHICH one." },
  { habit: "constraints_guardrails", text: "What to AVOID." },
  { habit: "verification", text: "CHECK it worked." },
  { habit: null, text: "Here you'll meet helpers who do these for you. Let's meet your first one!" },
];

export const CHAPTER_NARRATION_LINES = {
  1: "Hear the summons, Apprentice. You have been called to the Astral Observatory to become a true Spellweaver — to master the ancient craft of guiding AI with clarity, and one day command a council of arcane helpers. Speak or write your spell with four habits: say what to do, say which one, say what to avoid, and ask it to check.",
  2: "Well done, Apprentice. A true Spellweaver does not cast alone. Here in the Familiar Dojo you will meet three helpers, one at a time: the Scout finds the right target, the Ward protects what matters, and the Critic checks before you strike. Teach each one its job once, and it remembers.",
};

/** Fixed battle coaching lines (pre-recorded): the Protection Ring trial and lucky hits. */
export const BATTLE_LINES = {
  teamActs: "Your team did their jobs! The Scout found the real imp, the Ward kept the lantern safe, and the Critic popped the fake.",
  ringNeeded: "Their volley blocks every attack! First cast a Protection Ring that moves with you and never hurts you, so the volley bounces back.",
  ringSafe: "Great rules! Your ring moves with you and never hurts you. Watch the volley bounce right off!",
  ringWatch: "Ring up! Watch what happens when the imps fire.",
  ringStatic:
    "Your ring stayed where you cast it! When you jumped aside, the volley hit you. Add: it moves with me.",
  ringBurns: "Your ring blocked the volley, but it burned you too! Add: it doesn't hurt me.",
  ringBoth:
    "Ouch! That ring burned you, and it stayed behind when you jumped aside. Say it moves with you and doesn't hurt you.",
  luckyGeneric:
    "Lucky! That was the right one, but there are fakes here, so the magic was guessing. Say which one, or ask it to check it's real first.",
};

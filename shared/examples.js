/**
 * Audience-specific everyday AI examples shared by ZoneReviewModal, VictoryModal,
 * and aligned with docs/classroom-sheet.html.
 *
 * One game, two lightweight framings ("school" vs "work") — no age collection,
 * no forked levels or scoring.
 */

/** @typedef {'school' | 'work'} AudienceMode */
/** @typedef {'goal' | 'context' | 'guard' | 'check'} HabitTag */
/** @typedef {Array<string | [string, HabitTag]>} TaggedPrompt */

/**
 * @type {Record<AudienceMode, Record<1|2|3|4, {
 *   stageLabel: string,
 *   habitRule: string,
 *   inGamePrompt: TaggedPrompt,
 *   inGameWhy: string,
 *   realWorldPrompt: TaggedPrompt,
 *   realWorldWhy: string,
 *   fallbackTip: string,
 *   fallbackSpoken: string,
 * }>>}
 */
export const STAGE_TRANSFER_BRIDGES = {
  school: {
    1: {
      stageLabel: "Stage 1 · The Four Habits",
      habitRule: "Say what you want, which one, what to keep safe, and point to a real source to check.",
      inGamePrompt: [
        ["Hit the dummy with fire", "goal"],
        ", ",
        ["the solid one", "context"],
        ", ",
        ["don't touch the lanterns", "guard"],
        ", ",
        ["check the Field Scroll first", "check"],
        ".",
      ],
      inGameWhy: "One spell with all four habits: right dummy, safe lanterns, verified against the Scroll.",
      realWorldPrompt: [
        ["Make a 5-item packing checklist", "goal"],
        " ",
        ["from the museum flyer pasted below", "context"],
        ". ",
        ["Remove student names before pasting, and don't add items not in the flyer", "guard"],
        ". ",
        ["Quote the exact line so I can check the flyer", "check"],
        ".",
      ],
      realWorldWhy: "Works in Gemini, Copilot, ChatGPT, or Claude — and you verify the flyer yourself.",
      fallbackTip:
        "Next stage, split big jobs across Scout, Ward, and Critic instead of one giant spell.",
      fallbackSpoken:
        "Stage 1 clear! State your goal, give real context, protect what matters, and check the source yourself.",
    },
    2: {
      stageLabel: "Stage 2 · Helpers & Team Rules",
      habitRule: "Give each AI helper one clear job, plus a team rule so they share what they find.",
      inGamePrompt: [
        ["Scout, find the solid purple imp", "context"],
        ". ",
        ["Ward, protect the lantern", "guard"],
        ". ",
        ["Critic, check the Field Scroll first", "check"],
        ". ",
        ["Team, take turns and share", "guard"],
        ". ",
        ["Hit it with fire", "goal"],
        ".",
      ],
      inGameWhy: "Saved jobs plus one team rule turned three helpers into one careful strike.",
      realWorldPrompt: [
        ["Step 1: pull the key facts from my class notes", "context"],
        ". ",
        ["Step 2: don't guess (remove personal names before pasting)", "guard"],
        ". ",
        ["Step 3: quiz me with 5 questions", "goal"],
        " and ",
        ["give the page number so I can check my textbook", "check"],
        ".",
      ],
      realWorldWhy: "Separates reading notes, checking rules, and making study questions.",
      fallbackTip:
        "In the Garden Ruins, set clear safety rules so your spells never hurt fragile things or yourself.",
      fallbackSpoken:
        "Summoning Circle complete! Split big tasks into clear roles: spot, shield, and check the source.",
    },
    3: {
      stageLabel: "Stage 3 · Safety Rules & Limits",
      habitRule: "Tell AI what NOT to touch or share before it acts.",
      inGamePrompt: [
        ["Cast a protection ring", "goal"],
        " ",
        ["around me", "context"],
        " that ",
        ["moves with me and doesn't hurt me", "guard"],
        ".",
      ],
      inGameWhy: "Clear limits keep you and fragile lanterns safe when things get busy.",
      realWorldPrompt: [
        ["Help me outline my history paragraph", "goal"],
        " ",
        ["using my notes pasted below", "context"],
        ". ",
        ["Don't write the essay for me (remove personal info before pasting)", "guard"],
        ". ",
        ["List which note each idea came from", "check"],
        ".",
      ],
      realWorldWhy: "Keeps your own voice and protects private details like names or addresses.",
      fallbackTip:
        "For the Hydra, check the Field Scroll before striking — all three heads look completely real.",
      fallbackSpoken:
        "Garden Ruins cleared! Always set clear safety rules before letting AI edit or answer.",
    },
    4: {
      stageLabel: "Stage 4 · Check Against a Real Source",
      habitRule: "A confident answer isn't proof. Point to the real source, then open it yourself.",
      inGamePrompt: [
        ["Check the Field Scroll first", "check"],
        ", ",
        ["hit only the real Hydra head", "context"],
        " ",
        ["with fire", "goal"],
        ", ",
        ["and avoid the Temple Lantern", "guard"],
        ".",
      ],
      inGameWhy: "The fake heads boasted loudly, but the Field Scroll exposed the real one.",
      realWorldPrompt: [
        ["Answer these 3 study questions", "goal"],
        " ",
        ["using only the science handout below", "context"],
        ". ",
        ["Don't guess anything outside it", "guard"],
        ". ",
        ["Quote the exact sentence for each answer so I can check it", "check"],
        ".",
      ],
      realWorldWhy: "Asking AI 'are you sure?' isn't checking. Opening your textbook or handout is.",
      fallbackTip:
        "Carry these four habits into any AI chat: what, which, avoid, and check the real source.",
      fallbackSpoken:
        "Hydra tamed! Always open the real source yourself before trusting or sharing an AI answer.",
    },
  },
  work: {
    1: {
      stageLabel: "Stage 1 · The Four Habits",
      habitRule: "Say what you want, supply the source, protect what must stay fixed, and ask for a citation you can open.",
      inGamePrompt: [
        ["Hit the dummy with fire", "goal"],
        ", ",
        ["the solid one", "context"],
        ", ",
        ["don't touch the lanterns", "guard"],
        ", ",
        ["check the Field Scroll first", "check"],
        ".",
      ],
      inGameWhy: "One spell with all four habits: right dummy, safe lanterns, verified against the Scroll.",
      realWorldPrompt: [
        ["Summarize Q3 sales in 3 bullets", "goal"],
        " ",
        ["from the attached PDF", "context"],
        ". ",
        ["Remove client names before pasting, and don't change any figures", "guard"],
        ". ",
        ["Quote the page number for each claim so I can check the PDF", "check"],
        ".",
      ],
      realWorldWhy: "Works in Gemini, Copilot, ChatGPT, or Claude — no vague guesses.",
      fallbackTip:
        "Next stage, split big jobs across Scout, Ward, and Critic instead of one giant prompt.",
      fallbackSpoken:
        "Stage 1 clear! State your goal, supply your source, set boundaries, and verify the citation yourself.",
    },
    2: {
      stageLabel: "Stage 2 · Helpers & Team Rules",
      habitRule: "Give each AI step one clear role, plus shared rules so outputs stay aligned.",
      inGamePrompt: [
        ["Scout, find the solid purple imp", "context"],
        ". ",
        ["Ward, protect the lantern", "guard"],
        ". ",
        ["Critic, check the Field Scroll first", "check"],
        ". ",
        ["Team, take turns and share", "guard"],
        ". ",
        ["Hit it with fire", "goal"],
        ".",
      ],
      inGameWhy: "One job each and a shared team rule turned three helpers into one strike.",
      realWorldPrompt: [
        ["Step 1: pull the key facts from this doc", "context"],
        ". ",
        ["Step 2: flag anything risky (remove confidential data before pasting)", "guard"],
        ". ",
        ["Step 3: draft the reply", "goal"],
        " and ",
        ["cite the policy line for each promise so I can check it", "check"],
        ".",
      ],
      realWorldWhy: "Separates extraction, boundary review, and drafting for sharper results.",
      fallbackTip:
        "In the Garden Ruins, set explicit guardrails before AI touches live emails, numbers, or policies.",
      fallbackSpoken:
        "Summoning Circle complete! Split big workflows into clear roles: extract, guard, and verify.",
    },
    3: {
      stageLabel: "Stage 3 · Safety Rules & Scope",
      habitRule: "Tell AI what NOT to change or paste out before it drafts or edits.",
      inGamePrompt: [
        ["Cast a protection ring", "goal"],
        " ",
        ["around me", "context"],
        " that ",
        ["moves with me and doesn't hurt me", "guard"],
        ".",
      ],
      inGameWhy: "Clear boundaries protect fragile allies and prevent costly side effects.",
      realWorldPrompt: [
        ["Draft a calm 4-sentence reply", "goal"],
        " ",
        ["using only the refund policy pasted below", "context"],
        ". ",
        ["Remove account numbers before pasting, and don't change prices or dates", "guard"],
        ". ",
        ["Quote the policy line behind each promise", "check"],
        ".",
      ],
      realWorldWhy: "Protects sensitive numbers, customer data, and policy commitments in daily work.",
      fallbackTip:
        "For the Hydra, check the Field Scroll before striking — loud, polished fakes look completely real.",
      fallbackSpoken:
        "Garden Ruins cleared! Always set clear boundaries before letting AI edit or draft.",
    },
    4: {
      stageLabel: "Stage 4 · Verify Against the Source",
      habitRule: "Never treat AI confidence as proof. Ask for the exact line, then open the source yourself.",
      inGamePrompt: [
        ["Check the Field Scroll first", "check"],
        ", ",
        ["hit only the real Hydra head", "context"],
        " ",
        ["with fire", "goal"],
        ", ",
        ["and avoid the Temple Lantern", "guard"],
        ".",
      ],
      inGameWhy: "The fake heads boasted loudly, but checking the Field Scroll exposed the real one.",
      realWorldPrompt: [
        ["List 3 exact policy clauses", "goal"],
        " ",
        ["that answer this client question", "context"],
        ". ",
        ["Don't invent clauses or round dates", "guard"],
        ". ",
        ["Give the section and exact quote so I can open the contract and verify", "check"],
        ".",
      ],
      realWorldWhy: "Catches fabricated citations and bad math before you hit send — you own the result.",
      fallbackTip:
        "Carry these four habits into every AI chat: what, which, avoid, and check the real source.",
      fallbackSpoken:
        "Hydra tamed! Open the original source yourself before trusting or sharing AI output.",
    },
  },
};

/**
 * @type {Record<AudienceMode, Array<{ stage: string, accent: string, inGame: string, realWorld: string }>>}
 */
export const VICTORY_CHEATSHEET = {
  school: [
    {
      stage: "Stage 1 · ◆ What & ● Which",
      accent: "#FBBF24",
      inGame: '"Hit the solid dummy with fire, check the Field Scroll."',
      realWorld:
        '"Make a 5-item packing list from this museum flyer. Quote each line so I can check it."',
    },
    {
      stage: "Stage 2 · ● Clear Helper Roles",
      accent: "#38BDF8",
      inGame: "Scout spots → Ward shields → Critic checks the Scroll.",
      realWorld:
        '"Step 1: pull facts from my notes. Step 2: skip guesses. Step 3: make 5 quiz questions."',
    },
    {
      stage: "Stage 3 · ⬡ Safety Rules",
      accent: "#F472B6",
      inGame: '"Cast a ring that moves with me and doesn\'t hurt me."',
      realWorld:
        '"Outline my history paragraph from my notes. Don\'t add personal details or write it for me."',
    },
    {
      stage: "Stage 4 · ▲ Check the Source",
      accent: "#34D399",
      inGame: '"Check the Field Scroll first, strike only the real head."',
      realWorld:
        '"Quote the exact line from my textbook or handout — then open it myself to check."',
    },
  ],
  work: [
    {
      stage: "Stage 1 · ◆ What & ● Which",
      accent: "#FBBF24",
      inGame: '"Hit the solid dummy with fire, check the Field Scroll."',
      realWorld:
        '"Summarize Q3 sales from this PDF in 3 bullets. Quote exact page numbers so I can check."',
    },
    {
      stage: "Stage 2 · ● Clear Helper Roles",
      accent: "#38BDF8",
      inGame: "Scout spots → Ward shields → Critic checks the Scroll.",
      realWorld:
        '"Step 1: extract key facts. Step 2: flag risks. Step 3: draft the reply against the policy."',
    },
    {
      stage: "Stage 3 · ⬡ Safety Rules",
      accent: "#F472B6",
      inGame: '"Cast a ring that moves with me and doesn\'t hurt me."',
      realWorld:
        '"Remove account numbers before pasting. Edit this email for clarity without changing prices or dates."',
    },
    {
      stage: "Stage 4 · ▲ Check the Source",
      accent: "#34D399",
      inGame: '"Check the Field Scroll first, strike only the real head."',
      realWorld:
        '"Quote the exact source line for each claim — then open the original file before sending."',
    },
  ],
};

export const HONEST_AI_REMINDER =
  "In the game, spells always obey your rules. Real AI predicts likely words — it can sound completely sure even when it's wrong.";

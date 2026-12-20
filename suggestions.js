// Ten ready-made messages the creator can drop into any door. Pure data and logic, no DOM.
// Each is well under the per-door cap (LIMITS.maxDoorChars) and needs no names or dates.
export const SUGGESTIONS = [
  "Good morning. Today's only job: make something warm to drink and sit with it for ten quiet minutes.",
  "Coupon: one hug, redeemable any time today. No questions asked, no expiry until midnight.",
  "Something I am grateful for: you make ordinary days feel lighter. Thank you.",
  "Joke of the day. What do snowmen eat for breakfast? Frosted flakes.",
  "Today's challenge: send a message to someone you have not talked to in a while.",
  "Put on a song that makes you smile and sing along. Loudly. Extra points for dancing.",
  "A promise: next time we are together I will cook your favourite meal. You choose the menu.",
  "Take a short walk and notice three things that look like winter.",
  "Write down one thing that went well this year and keep it somewhere you will find it in January.",
  "Whatever today looks like, I am thinking of you.",
];

// choice: "next" (first empty door) or a 0-based door index as a string or number.
// Returns the door index to fill, or -1 when there is nowhere to put it.
export function pickTarget(texts, count, choice = "next") {
  if (choice === "next" || choice === "" || choice == null) {
    for (let i = 0; i < count; i++) if (!(texts[i] ?? "").trim()) return i;
    return -1;
  }
  const i = Number(choice);
  return Number.isInteger(i) && i >= 0 && i < count ? i : -1;
}

import { t } from "./strings";

export function greetingsFor(hour: number) {
  if (hour < 5 || hour >= 22) return [t.welcomeNight1, t.welcomeNight2, t.welcomeNight3, t.welcomeNight4];
  if (hour < 9) return [t.welcomeDawn1, t.welcomeDawn2, t.welcomeDawn3, t.welcomeDawn4];
  if (hour < 12) return [t.welcomeMorning1, t.welcomeMorning2, t.welcomeMorning3, t.welcomeMorning4];
  if (hour < 18) return [t.welcomeAfternoon1, t.welcomeAfternoon2, t.welcomeAfternoon3, t.welcomeAfternoon4];
  return [t.welcomeEvening1, t.welcomeEvening2, t.welcomeEvening3, t.welcomeEvening4];
}

/** All profiles in this tab share a round. Start with a time-specific line, then draw without replacement. */
export function greetingPicker() {
  let period: string | undefined;
  let last: string | undefined;
  let remaining: string[] = [];
  return (hour: number) => {
    const current = greetingsFor(hour);
    if (period !== current[0] || !remaining.length) {
      period = current[0];
      const first = current.filter(line => line !== last);
      last = first[Math.floor(Math.random() * first.length)];
      remaining = [...current.filter(line => line !== last), t.welcomeStart, t.welcomeNext, t.welcomeIdea, t.welcomeTry];
    } else {
      last = remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0];
    }
    return last;
  };
}

export const nextGreeting = greetingPicker();

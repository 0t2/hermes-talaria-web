// Only a trailing recommendation marker is presentation. Send the original string verbatim.
const recommended = /\s*[（(](?:recommended|推薦|推荐|推奨|추천|empfohlen|recommandé|recomendado|consigliato)[)）]\s*$/i;
export function choiceLabel(choice: string): string {
  return choice.replace(recommended, "") || choice;
}

export function pickChoice(picked: string[], choice: string, multi = false): string[] {
  if (picked.includes(choice)) return picked.filter((c) => c !== choice);
  return multi ? [...picked, choice] : [choice];
}

export function choiceAnswer(picked: string[], typed = "", multi = false): string | null {
  const text = typed.trim();
  if (!multi) return text || picked[0] || null;
  const all = [...new Set(text ? [...picked, text] : picked)];
  return all.length ? JSON.stringify(all) : null;
}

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

interface ResponseRow {
  question: string;
  status: "answered" | "skipped" | "unanswered";
  user_response: string | string[] | null;
}

// Hermes returns the original question beside each answer. Never infer a selection
// from the offered choices or pair up separate lists by position.
export function clarifyResponses(result: string): ResponseRow[] | undefined {
  try {
    const rows = JSON.parse(result)?.responses;
    if (!Array.isArray(rows) || !rows.length) return;
    for (const row of rows) {
      if (typeof row?.question !== "string" || !row.question.trim()) return;
      const value = row.user_response;
      if (row.status === "answered") {
        const answers = Array.isArray(value) ? value : [value];
        if (!answers.length || answers.some(a => typeof a !== "string" || !a.trim())) return;
      } else if (value != null || (row.status !== "skipped" && row.status !== "unanswered")) return;
    }
    return rows;
  } catch {
    // A truncated result or a tool error still has its ordinary details.
    return;
  }
}

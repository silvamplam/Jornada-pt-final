// Public bylines never populate this private record.
export const stages = {
  detection: "Deteção",
  collection: "Recolha de fontes",
  writing: "Redação do texto",
  review: "Revisão",
  publication: "Publicação",
  correction: "Alterações e correções",
} as const;
export type Stage = keyof typeof stages;
export const stageKeys = Object.keys(stages) as Stage[];

export const actors = {
  direction: "Direção editorial",
  journalist: "Jornalista",
  agenda: "Agenda da Mesa",
  dot: "Dot «jornada»",
  chatgpt: "ChatGPT",
  scheduled: "Tarefa agendada do ChatGPT",
  api: "API de IA",
  other: "Outro interveniente",
} as const;
export type Actor = keyof typeof actors;
export type Attribution = { actor: Actor; name?: string; model?: string };
export type Declaration = {
  steps?: Partial<Record<Stage, Attribution>>;
  reason?: string;
  reference?: string;
};
export type Credit = {
  actor: Actor | "league" | "generation" | "import" | "unidentified";
  evidence: "declared" | "system" | "receipt" | "unknown";
  name?: string; model?: string; at?: string;
};
export type Change = { before?: string | null; after?: string | null; clipped?: boolean };
export type Activity = {
  id: string; at: string; operation: string; via: string; access: string | null;
  steps: Partial<Record<Stage, Credit>>; changes: Record<string, Change>;
  reason?: string; reference?: string;
};
export type Sheet = {
  created: string; published?: string;
  summary: Partial<Record<Stage, Credit>>;
  generation?: { provider: string; model: string; at: string; matches: boolean };
  sources: { medium: string; method: string; detected?: string; at: string }[];
  events: Activity[]; next: string | null;
};

const record = (v: unknown): Record<string,unknown> =>
  v && !Array.isArray(v) && typeof v === "object" ? v as Record<string,unknown> : {};
function text(v: unknown, length: number) {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f]/g," ").trim().replace(/\s+/g," ");
  if (!s || /(?:https?:\/\/\S*[?#]|\bBearer\s|(?:\bsk-|eyJ)[\w.-]{16,}|(?:password|token|secret|api[_-]?key)\s*[=:])/i.test(s)) return undefined;
  return Array.from(s).slice(0,length).join("");
}

export function cleanDeclaration(value: unknown): Declaration {
  const input = record(value);
  const steps: NonNullable<Declaration["steps"]> = {};
  for (const stage of stageKeys) {
    const data = record(record(input.steps)[stage]);
    if (typeof data.actor !== "string" || !Object.hasOwn(actors, data.actor)) continue;
    const actor = data.actor as Actor;
    const name = text(data.name, 64);
    const model = ["dot", "chatgpt", "scheduled", "api"].includes(actor) ? text(data.model, 45) : undefined;
    steps[stage] = { actor, ...(name && { name }), ...(model && { model }) };
  }
  const reason = text(input.reason, 240);
  const reference = text(input.reference, 160);
  return { ...(Object.keys(steps).length && { steps }), ...(reason && { reason }), ...(reference && { reference }) };
}

export function declarationFromForm(form: FormData): Declaration {
  const steps = Object.fromEntries(stageKeys.map(stage => {
    const prefix = "responsibility_" + stage;
    return [stage, { actor: form.get(prefix), name: form.get(prefix + "_name"), model: form.get(prefix + "_model") }];
  }));
  return cleanDeclaration({ steps, reason: form.get("responsibility_reason"), reference: form.get("responsibility_reference") });
}

export function validCursor(value: string | null): boolean {
  return value === null || (/^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= BigInt("9223372036854775807"));
}

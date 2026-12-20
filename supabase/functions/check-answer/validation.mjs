export function normalizeText(value) {
  return String(value).normalize("NFKC").trim().toLowerCase()
    .replace(/\s+/g, " ").replace(/[.!?]+$/g, "").trim();
}

export function numericValue(value) {
  if (typeof value !== "number" && typeof value !== "string") return NaN;
  const text = String(value).trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return NaN;
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN;
}

// A null result means the answer needs semantic evaluation.
export function validateAnswer(type, actual, expected, tolerance = 0, optionCount = 0) {
  const validIndex = n => Number.isInteger(n) && n >= 0 && n < optionCount;
  if (type === "MCQ") {
    if (!validIndex(actual)) throw new Error("Select a valid option.");
    if ((typeof expected !== "number" && typeof expected !== "string") ||
      String(expected).trim() === "" || !validIndex(Number(expected))) throw new Error("Invalid stored answer key.");
    return actual === Number(expected);
  }
  if (type === "MSQ") {
    if (!Array.isArray(actual) || !actual.length || !actual.every(validIndex) ||
      new Set(actual).size !== actual.length) throw new Error("Select valid options.");
    if (!Array.isArray(expected) || !expected.length || !expected.map(Number).every(validIndex)) {
      throw new Error("Invalid stored answer key.");
    }
    const a = [...actual].sort((x,y)=>x-y);
    const b = [...new Set(expected.map(Number))].sort((x,y)=>x-y);
    return a.length === b.length && a.every((n,i)=>n===b[i]);
  }
  if (type === "NAT") {
    const a = numericValue(actual), b = numericValue(expected), t = Number(tolerance);
    if (!Number.isFinite(a)) throw new Error("Enter a valid number.");
    if (!Number.isFinite(b) || !Number.isFinite(t) || t < 0) throw new Error("Invalid stored answer key.");
    return Math.abs(a-b) <= t + Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
  }
  if (type === "TEXT") {
    if (typeof actual !== "string" || !actual.trim() || actual.length > 2000) {
      throw new Error("Enter an answer of up to 2,000 characters.");
    }
    const alternatives = Array.isArray(expected) ? expected : [expected];
    if (!alternatives.every(v=>typeof v === "string" && v.trim())) throw new Error("Invalid stored answer key.");
    return alternatives.some(v=>normalizeText(v)===normalizeText(actual)) ? true : null;
  }
  throw new Error("Unsupported question type.");
}

export function displayAnswer(type, key) {
  if (key.display_answer) return key.display_answer;
  const letter = n => String.fromCharCode(65 + Number(n));
  if (type === "MCQ") return letter(key.answer);
  if (type === "MSQ" && Array.isArray(key.answer)) return key.answer.map(letter).join(", ");
  return Array.isArray(key.answer) ? key.answer.join(" / ") : String(key.answer);
}

export function readProgress(row) {
  const value = row?.selected_answer;
  if (value && typeof value === "object" && !Array.isArray(value) && value.g8_version === 1) {
    return { answer: value.answer, status: value.status, feedback: value.feedback || "",
      suggested_answer: value.suggested_answer || "", suggested_explanation: value.suggested_explanation || "" };
  }
  return { answer: value, status: row?.is_correct ? "correct" : "incorrect", feedback: "" };
}

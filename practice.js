// Practice navigation and the question-specific tutor. Loaded before app.js.
const statusInfo = {
  not_attempted: ["○", "Not Attempted"],
  attempted: ["◷", "Attempted"],
  correct: ["✓", "Correct"],
  incorrect: ["×", "Incorrect"],
  review: ["!", "Review Required"],
};
const pageSize = 50;
let overviewPage = 0, solving = false, draft = null, submitted = false;
let submitBusy = false, restoreVersion = 0, submissionId = null;
const pendingQuestions = new Set();
const tutorHistories = new Map();
let tutorQuestion = null, tutorBusy = false, tutorRetry = null;
function displayOption(o) {
  return typeof o === "string" ? o : (o?.text ?? o?.label ?? JSON.stringify(o));
}

function readSavedProgress(row) {
  const value = row.selected_answer;
  if (value && !Array.isArray(value) && typeof value === "object" && value.g8_version === 1) {
    return { answer: value.answer, status: value.status, feedback: value.feedback || "", correct: value.status === "correct" };
  }
  return { answer: value, status: row.is_correct ? "correct" : "incorrect", feedback: "", correct: !!row.is_correct };
}
function questionStatus(id) {
  return pendingQuestions.has(id) ? "attempted" : progress[id]?.status || "not_attempted";
}
function statusBadge(status) {
  const [icon, label] = statusInfo[status] || statusInfo.not_attempted;
  return `<span class="status-badge status-${status}"><span aria-hidden="true">${icon}</span> ${label}</span>`;
}
function typeLabel(type) {
  return ({ MCQ: "MCQ", MSQ: "Multiple select", NAT: "Numeric answer", TEXT: "Typed answer" })[type] || type;
}
function refreshQuestions() {
  const s = $("#subject-filter").value, t = $("#topic-filter").value, y = $("#year-filter").value;
  const status = $("#status-filter").value, search = $("#question-search").value.trim().toLowerCase();
  questions = bank.filter(q =>
    (s === "all" || (q.subject === "Unclassified" ? "Aptitude" : q.subject) === s) &&
    (t === "all" || q.topic === t) && (y === "all" || String(q.year) === y) &&
    (status === "all" || questionStatus(q.id) === status) &&
    (!search || (q.question + " " + (q.title || "") + " " + q.id).toLowerCase().includes(search))
  );
  overviewPage = 0;
  showOverview(false);
}
function renderPracticeStats() {
  const counts = { correct: 0, incorrect: 0, review: 0, attempted: 0, not_attempted: 0 };
  questions.forEach(q => counts[questionStatus(q.id)]++);
  const completed = counts.correct + counts.incorrect;
  const items = [["Total", questions.length], ["Attempted", questions.length - counts.not_attempted],
    ["Correct", counts.correct], ["Incorrect", counts.incorrect], ["Remaining", questions.length - completed]];
  if (counts.review) items.push(["Review", counts.review]);
  $("#practice-stats").innerHTML = items.map(([label, n]) => `<div><small>${label}</small><strong>${n}</strong></div>`).join("");
}
function renderOverview() {
  renderPracticeStats();
  const pages = Math.max(1, Math.ceil(questions.length / pageSize));
  overviewPage = Math.min(overviewPage, pages - 1);
  const start = overviewPage * pageSize;
  $("#question-list").innerHTML = questions.length ? questions.slice(start, start + pageSize).map((q, i) => {
    const title = q.title || q.question.replace(/\s+/g, " ").slice(0, 100) + (q.question.length > 100 ? "…" : "");
    return `<button type="button" class="overview-row" data-index="${start+i}">
      <span class="overview-title"><b>${start+i+1}.</b> ${esc(title)}<small>${esc(q.subject)} · ${esc(q.year || "")}</small></span>
      <span class="row-type">${esc(typeLabel(q.question_type))}</span>
      <span class="row-difficulty">${esc(q.difficulty || "—")}</span>${statusBadge(questionStatus(q.id))}</button>`;
  }).join("") : '<p class="overview-empty">No questions match these filters.</p>';
  $("#page-label").textContent = questions.length ? `${start+1}–${Math.min(start+pageSize, questions.length)} of ${questions.length}` : "0 questions";
  $("#page-prev").disabled = overviewPage === 0;
  $("#page-next").disabled = overviewPage >= pages - 1;
}
function showOverview(checkDraft = true) {
  if (checkDraft && !canLeaveQuestion()) return;
  if (solving) overviewPage = Math.floor(index / pageSize);
  solving = false;
  restoreVersion++;
  $("#practice-view").classList.remove("practice-solving");
  $("#question-overview").hidden = false;
  $("#question-solver").hidden = true;
  renderOverview();
}
function hasDraft() {
  return solving && !submitted && draft !== null && draft !== "" && (!Array.isArray(draft) || draft.length > 0);
}
function canLeaveQuestion() {
  if (submitBusy) { toast("Please wait for the answer to be saved."); return false; }
  return !hasDraft() || window.confirm("Discard your unsaved answer?");
}
function openQuestion(nextIndex) {
  if (nextIndex < 0 || nextIndex >= questions.length || !canLeaveQuestion()) return;
  index = nextIndex;
  const saved = progress[questions[index].id];
  draft = saved ? saved.answer : null;
  submitted = !!saved;
  submissionId = null;
  solving = true;
  const version = ++restoreVersion;
  $("#practice-view").classList.add("practice-solving");
  $("#question-overview").hidden = true;
  $("#question-solver").hidden = false;
  renderQuestion(saved ? { ...saved, loading: true } : null);
  if (saved) restoreAnswer(questions[index].id, version);
  $("#question-card").focus({ preventScroll: true });
}
async function invokeChecker(body) {
  const { data, error } = await db.functions.invoke("check-answer", { body });
  if (error) {
    let message = "";
    try { message = (await error.context?.json())?.error || ""; } catch { /* network error */ }
    throw new Error(message || "Could not reach the G8 service. Please retry.");
  }
  if (!data || data.error) throw new Error(data?.error || "Invalid service response. Please retry.");
  if (body.action === "submit" && typeof data.correct === "boolean" && !data.status) {
    return { ...data, status: data.correct ? "correct" : "incorrect", answer: body.selected_answer };
  }
  return data;
}
async function restoreAnswer(id, version) {
  try {
    const result = await invokeChecker({ action: "restore", question_id: id });
    if (version === restoreVersion && solving) renderQuestion(result);
  } catch (error) {
    if (version === restoreVersion && solving) renderQuestion({ ...progress[id], restoreError: error.message });
  }
}
function renderQuestion(result = null) {
  const q = questions[index], card = $("#question-card");
  if (!q) return;
  $("#session-current").textContent = index + 1;
  $("#session-total").textContent = questions.length;
  $("#session-progress").style.width = `${(index+1)/questions.length*100}%`;
  const multiple = q.question_type === "MSQ", choice = ["MCQ","MSQ"].includes(q.question_type);
  const valid = draft !== null && draft !== "" && (!Array.isArray(draft) || draft.length > 0);
  card.setAttribute("tabindex", "-1");
  card.innerHTML = `<div class="question-content">
    <div class="question-meta"><span>${esc(q.subject)}</span><span>${esc(q.topic || "General")}</span><span>GATE ${esc(q.year || "")}</span></div>
    <h2 class="question-text">${esc(q.question)}</h2>
    ${choice ? `<div class="options">${multiple ? '<small class="muted">Choose all that apply</small>' : ""}
      ${(q.options || []).map((o,i) => {
        const active = multiple ? Array.isArray(draft) && draft.includes(i) : draft === i;
        return `<button type="button" class="option ${active ? "selected" : ""}" data-option="${i}" aria-pressed="${active}" ${submitted || submitBusy ? "disabled" : ""}><span class="option-letter">${String.fromCharCode(65+i)}</span><span>${esc(displayOption(o))}</span></button>`;
      }).join("")}</div>` : `<div class="options"><label for="typed-answer">Your ${q.question_type === "NAT" ? "numeric " : ""}answer</label>
      <textarea id="typed-answer" class="numeric-answer" maxlength="2000" ${submitted || submitBusy ? "disabled" : ""} ${q.question_type === "NAT" ? 'inputmode="decimal" rows="1"' : 'rows="4"'}>${esc(draft ?? "")}</textarea>
      ${q.question_type === "TEXT" ? '<small class="muted">If needed, your answer may be sent to Gemini for semantic evaluation.</small>' : ""}</div>`}
    ${submitted && result ? `<div class="answer-note ${result.status === "correct" ? "good" : result.status === "incorrect" ? "bad" : "review-note"}" role="status">
      <strong>${esc((statusInfo[result.status] || statusInfo.review)[1])}</strong>
      ${result.loading ? "<p>Loading saved feedback…</p>" : ""}
      ${result.display_answer ? `<p>Correct answer: <b>${esc(result.display_answer)}</b></p>` : ""}
      ${result.suggested_answer ? `<p>AI suggested answer (unverified): <b>${esc(result.suggested_answer)}</b></p>` : ""}
      ${result.suggested_explanation ? `<p>${esc(result.suggested_explanation)}</p>` : ""}
      ${result.feedback ? `<p>${esc(result.feedback)}</p>` : ""}
      ${result.explanation ? `<p>${esc(result.explanation)}</p>` : ""}
      ${result.restoreError ? `<p>${esc(result.restoreError)}</p><button type="button" class="quiet-button" id="retry-restore">Retry feedback</button>` : ""}
    </div>` : ""}
    <div class="question-actions">
      ${submitted ? '<button class="quiet-button" type="button" id="edit-answer">Try another answer</button><button class="primary-button" type="button" id="explore-gemini">Explore with Gemini AI</button>' :
      `<small>Submit when you are ready.</small><button class="primary-button" type="button" id="check-answer" ${!valid || submitBusy ? "disabled" : ""}>${submitBusy ? "Submitting…" : "Submit answer"}</button>`}
    </div>
    <div class="question-navigation"><button type="button" class="quiet-button" id="prev-question" ${index === 0 || submitBusy ? "disabled" : ""}>← Previous</button>
    <button type="button" class="quiet-button" id="next-question" ${index === questions.length-1 || submitBusy ? "disabled" : ""}>Next →</button></div>
  </div>`;
  $$(".option[data-option]").forEach(b => b.onclick = () => {
    const n = Number(b.dataset.option);
    if (multiple) {
      draft = Array.isArray(draft) ? draft : [];
      draft = draft.includes(n) ? draft.filter(v => v !== n) : [...draft,n];
    } else draft = n;
    submissionId = null;
    renderQuestion();
    card.querySelector(`[data-option="${n}"]`)?.focus();
  });
  const input = $("#typed-answer");
  if (input) input.oninput = () => { draft = input.value; submissionId = null; $("#check-answer").disabled = !draft.trim(); };
  $("#check-answer")?.addEventListener("click", submitAnswer);
  $("#prev-question").onclick = () => openQuestion(index-1);
  $("#next-question").onclick = () => openQuestion(index+1);
  $("#edit-answer")?.addEventListener("click", () => { submitted = false; submissionId = null; restoreVersion++; renderQuestion(); });
  $("#retry-restore")?.addEventListener("click", () => restoreAnswer(q.id, ++restoreVersion));
  $("#explore-gemini")?.addEventListener("click", () => openTutor(q.id));
}
async function submitAnswer() {
  if (submitBusy || !solving || draft === null) return;
  const q = questions[index];
  submissionId ||= crypto.randomUUID();
  submitBusy = true;
  pendingQuestions.add(q.id);
  renderQuestion();
  renderPracticeStats();
  try {
    const result = await invokeChecker({ action: "submit", question_id: q.id, selected_answer: draft, request_id: submissionId });
    tutorHistories.delete(q.id);
    progress[q.id] = { ...result, answer: draft, correct: result.status === "correct", lastAt: result.updated_at, subject: q.subject };
    submitted = true;
    submissionId = null;
    renderStats();
    renderQuestion(result);
  } catch (error) {
    toast(error.message);
  } finally {
    submitBusy = false;
    pendingQuestions.delete(q.id);
    renderPracticeStats();
    if (!submitted) renderQuestion();
    else { $("#prev-question").disabled = index === 0; $("#next-question").disabled = index === questions.length-1; }
  }
}

// Render common Markdown formatting without interpreting model output as HTML.
function renderTutorText(text) {
  const body = document.createElement("div");
  const inline = (element, line) => {
    for (const part of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
      if (part.startsWith("**") && part.endsWith("**")) {
        const strong = document.createElement("strong"); strong.textContent = part.slice(2, -2); element.append(strong);
      } else if (part.startsWith("`") && part.endsWith("`")) {
        const code = document.createElement("code"); code.textContent = part.slice(1, -1); element.append(code);
      } else element.append(document.createTextNode(part));
    }
  };
  let code = null;
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) {
      if (code) code = null;
      else { code = document.createElement("pre"); body.append(code); }
    } else if (code) code.textContent += line + "\n";
    else if (line.trim() && !/^\s*---+\s*$/.test(line)) {
      const heading = /^\s*#{1,6}\s+/.test(line);
      const paragraph = document.createElement(heading ? "h4" : "p");
      inline(paragraph, line.replace(/^\s*#{1,6}\s+/, "").replace(/^\s*[*-]\s+/, "• "));
      body.append(paragraph);
    }
  }
  return body;
}
function paintTutor() {
  const session = tutorHistories.get(tutorQuestion);
  if (!session) return;
  const log = $("#gemini-messages");
  log.replaceChildren();
  for (const message of session.messages) {
    const bubble = document.createElement("div");
    bubble.className = "chat-message " + (message.role === "user" ? "chat-user" : "chat-model");
    const label = document.createElement("b");
    label.textContent = message.role === "user" ? "You" : "Gemini";
    const content = renderTutorText(message.text);
    bubble.append(label, content);
    log.append(bubble);
  }
  log.scrollTop = log.scrollHeight;
  $("#gemini-state").textContent = session.busy ? "Gemini is thinking…" : session.error || "";
  $("#gemini-retry").hidden = !session.error;
  $("#gemini-send").disabled = session.busy || !!session.error;
  $("#gemini-input").disabled = session.busy || !!session.error;
  $$(".gemini-suggestions button").forEach(b => b.disabled = session.busy || !!session.error || !session.messages.length);
}
function openTutor(id) {
  tutorQuestion = id;
  if (!tutorHistories.has(id)) tutorHistories.set(id, { messages: [], busy: false, error: "", pending: null });
  $("#gemini-input").value = "";
  paintTutor();
  if (!$("#gemini-dialog").open) $("#gemini-dialog").showModal();
  const session = tutorHistories.get(id);
  if (!session.messages.length && !session.busy && !session.error) requestTutor(id, null);
}
async function requestTutor(id, text, retry = false) {
  const session = tutorHistories.get(id);
  if (!session || session.busy) return;
  if (!retry) {
    session.pending = text;
    if (text) session.messages.push({ role: "user", text });
  }
  session.busy = true;
  session.error = "";
  if (tutorQuestion === id) paintTutor();
  try {
    const history = session.messages.slice(-12);
    const result = await invokeChecker({ action: "explore", question_id: id, history });
    if (typeof result.text !== "string" || !result.text.trim()) throw new Error("Gemini returned an empty response.");
    session.messages.push({ role: "model", text: result.text });
    session.pending = null;
  } catch (error) {
    session.error = error.message || "Gemini is unavailable. Please retry.";
  } finally {
    session.busy = false;
    if (tutorQuestion === id) paintTutor();
  }
}
document.addEventListener("DOMContentLoaded", () => {
  $("#question-list").onclick = e => {
    const row = e.target.closest("[data-index]");
    if (row) openQuestion(Number(row.dataset.index));
  };
  $("#back-overview").onclick = () => {
    const id = questions[index]?.id, page = Math.floor(index / pageSize);
    if (!canLeaveQuestion()) return;
    showOverview(false);
    refreshQuestions();
    const position = questions.findIndex(q => q.id === id);
    overviewPage = position >= 0 ? Math.floor(position / pageSize) : Math.min(page, Math.max(0, Math.ceil(questions.length / pageSize)-1));
    renderOverview();
  };
  $("#question-search").oninput = refreshQuestions;
  $("#status-filter").onchange = refreshQuestions;
  $("#page-prev").onclick = () => { overviewPage--; renderOverview(); };
  $("#page-next").onclick = () => { overviewPage++; renderOverview(); };
  $("#close-gemini").onclick = () => $("#gemini-dialog").close();
  $("#gemini-form").onsubmit = e => {
    e.preventDefault();
    const input = $("#gemini-input"), text = input.value.trim();
    const session = tutorHistories.get(tutorQuestion);
    if (!text || !session || session.busy || session.error) return;
    input.value = "";
    requestTutor(tutorQuestion, text);
  };
  $$(".gemini-suggestions button").forEach(b => b.onclick = () => requestTutor(tutorQuestion, b.dataset.prompt));
  $("#gemini-retry").onclick = () => requestTutor(tutorQuestion, null, true);
  $("#mobile-signout").onclick = () => $("#profile-button").click();
  window.addEventListener("beforeunload", e => {
    if (hasDraft() || submitBusy) { e.preventDefault(); e.returnValue = ""; }
  });
});

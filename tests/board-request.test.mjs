import test from "node:test";
import assert from "node:assert/strict";
import { boardRequest } from "../src/companion/boardRequest.js";
import { SpeechAuthorization } from "../src/companion/teacherPolicy.js";
import { chatReducer, initialChatState } from "../src/pages/AITutor/chatState.js";

test("local board controls are distinct from questions for the teacher", () => {
  for (const request of ["افتح السَّبورة", "يا نبراس، افتحلي اللوح", "بدي وايت بورد", "open the white board", "Please show me a whiteboard", "اشرحلي على السبورة", "ممكن تفتح السبورة وتشرح عليها", "Can I have a whiteboard?"])
    assert.equal(boardRequest(request), "open", request);
  for (const request of ["اشرح المشتقة على السبورة", "افتح السبورة واشرح الدرس", "Solve x+1=3 on the whiteboard"])
    assert.equal(boardRequest(request), "ask", request);
  for (const request of ["سكر السبورة", "close the whiteboard"])
    assert.equal(boardRequest(request), "close", request);
  for (const request of ["اشرح بدون سبورة", "لا تفتح اللوح", "ما معنى سبورة؟", "What is a whiteboard?", "don't open a whiteboard", "قال «افتح السبورة»", "افتح دروسي"])
    assert.equal(boardRequest(request), null, request);
});

test("a typed board question speaks once and board authorization stays out of history", () => {
  const turn = chatReducer(initialChatState, {
    type: "questionSent", userId: "local-user-1", assistantId: "a", board: true, content: "حل على اللوح",
  });
  const done = chatReducer(turn, { type: "streamEvent", event: { type: "done", answer: "x=2" } });
  const speech = new SpeechAuthorization();
  assert.equal(speech.observe(done.messages)?.content, "x=2");
  assert.equal(speech.observe(done.messages), null);
  const history = chatReducer(initialChatState, { type: "chatOpened", chat: { id: "old", messages: done.messages } });
  assert.equal(history.messages[0].board, undefined);
  assert.equal(history.messages[0].boardRequested, undefined);
  assert.equal(new SpeechAuthorization().observe(history.messages), null);
});

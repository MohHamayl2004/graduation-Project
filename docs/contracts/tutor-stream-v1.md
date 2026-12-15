# Tutor stream contract — v1

The one format the AI service (`Nipras_Ai_Models/rag/service.py`), the API (`backend/`) and the client (`src/`) share for a chat answer. Design: `docs/superpowers/specs/2026-09-22-ai-tutor-chat-design.md`.

**Change rule.** Never edit v1 in place. A field that changes meaning, disappears, or becomes required is `v2`, with its own fixtures, supported side by side until every caller moved. Adding an optional field is allowed in v1 when every reader ignores unknown fields (all three do).

## Transport

- `POST`, `Content-Type: application/x-ndjson`, UTF-8.
- One JSON object per line, `\n`-terminated. A reader must accept a line split across network chunks, and a UTF-8 character split across chunks.
- The HTTP status is `200` once streaming starts; failures after that are `error` events. Before streaming starts the API uses normal JSON errors (`401`, `404`, `409`, `503`).

## Events

Order: `meta`, then at most one `sources`, at most one `calculation`, any number of `delta`, then exactly one `done` **or** `error`.

| type | fields | notes |
|---|---|---|
| `meta` | `model`; `chatId`, `messageId` (added by the API) | always first |
| `sources` | `items[]`: `{ order, lesson, lessonTitle, document, pages[], label, via }` | before any text. `document` is `math` (the book) or `solutions`. `via` is `search`, `method` (the rule for a computed exercise), `continuation` or `solution`. |
| `calculation` | `answer`, `facts[]`, `methods[]` | only when sympy computed the exercise. `answer` is final and verified. |
| `delta` | `text` | append to the answer as it arrives |
| `done` | `answer`, `found`, `refused`, `warnings[]`, `checks` (object or `null`), `seconds` | `answer` equals all `delta` texts joined, or, when there were no deltas (a refusal), is the whole reply |
| `error` | `code`, `message` | `message` is Arabic and safe to show |

### Optional visual in the final answer

The Qwen and Gemini adapters share the instructions and schema in
`backend/services/tutorBoard.js`. For Qwen, use `AI_SERVICE_PROVIDER=qwen`,
set `AI_MODEL_ID` to the served model ID and `AI_SERVICE_URL` to the server
base URL without `/v1`. The endpoint must support streaming OpenAI-compatible
chat completions with JSON schema output. Restart the backend after switching.

The model returns the full spoken explanation in `text` and a separate
`board`. Only validated visuals reach `done.board` and chat history.
`none`, refusals and malformed visuals leave the answer in chat. A manual
board request can still display the original explanation.

`steps` supplies up to five short lines. Graphs add numeric coefficients for
f(x) = ax² + bx + c. Use `curve` for the function, `tangent` for the slope at
`at`, `area` for the signed integral over [from, to], and `comparison` for both.
For example, a student comparing differentiation and integration might receive

```json
{"kind":"comparison","lines":["$f(x)=x^2$","$f'(1)=2$","$\\int_0^2 x^2 dx=8/3$"],"a":1,"b":0,"c":0,"at":1,"from":0,"to":2}
```

The renderer computes the graph from the coefficients. The model's written
steps are generated explanations and carry no symbolic verification.

### Visual examples across subjects

For addition, `groups` uses two positive quantities totaling at most 20 and
one emoji. For `fraction`, quantities are the numerator and denominator of a
fraction between zero and one, with at most 16 equal segments. The browser
renders each item explicitly. A `process` or `illustration` uses two to five
Arabic labels with corresponding icons. Both can omit equation lines by
returning an empty array. The tutor chooses examples in context.

### Optional cloud illustrations

Configure the Singapore Model Studio workspace ID in `QWEN_IMAGE_WORKSPACE`
and its key in `QWEN_IMAGE_API_KEY` on the backend, then restart the API.
With both absent the local diagrams still work. Only a student click on an
eligible illustration requests a generated picture. The authenticated route
`POST /api/tutor/chats/:chatId/messages/:messageId/image` accepts no prompt
from the client. It sends the saved English scene description and style
instructions to Qwen-Image 3.0. The description is model-generated and
should be treated as potentially containing details from the question.

The server requests one 1024×1024 image and returns raster bytes. Each API
process caches the last six images in memory and allows three uncached
attempts per student per UTC day, including failed attempts. Restarting
clears these counters. Use provider spending limits for a shared deployment.

A refusal (another unit, not maths, nothing relevant in the book) is `meta` → `done` with `refused: true` and no model call.

Error codes: `AI_UNAVAILABLE` (Ollama or index down), `AI_BUSY` (queue full), `AI_TIMEOUT`, `AI_INTERNAL`; the API adds `AI_INTERRUPTED` when the upstream stream breaks mid-answer.

## Fixtures

`fixtures/answer.ndjson`, `fixtures/refusal.ndjson`, `fixtures/error.ndjson` are replayed by the API tests (as a fake AI service) and parsed by the client tests. Keep them valid v1.

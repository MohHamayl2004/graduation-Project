import { Bell, CircleHelp, LogIn, MessageSquarePlus, History, Volume2, Square } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import AssistantMessage from "./components/AssistantMessage";
import Composer from "./components/Composer";
import MathText from "./components/MathText";
import ChatScrollbar from "./components/ChatScrollbar";
import { SavedBoard } from "../../companion/TeacherBoard.jsx";

// Only follow the answer down while the student is already at the bottom:
// scrolling up to reread must not be yanked back by every new word.
const NEAR_BOTTOM_PX = 120;

export default function MainChat({ chat, speech, onHistory, historyOpen, draft, onDraftChange, composerRef }) {
  const { state, signedIn, send, stop, newChat } = chat;
  const { messages, phase, error } = state;
  const busy = phase === "streaming";
  const list = useRef(null);
  const content = useRef(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = list.current;
    if (el && messages.length === 2 && messages[1]?.boardSnapshot) el.scrollTop = 0;
    else if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = list.current;
    if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  };

  return (
    <main className="chat-main flex min-w-0 flex-1 flex-col border-e border-border bg-surface">
      <header className="chat-header flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-raised px-4 py-3 lg:px-8">
        <div className="flex w-full flex-wrap items-center gap-2 ps-16 lg:w-auto lg:ps-0 sm:gap-3">
          <div className="flex flex-wrap items-center gap-2 sm:border-e sm:border-border sm:pe-6">
            <h2 className="font-display text-xl font-semibold text-ink">معلّم نبراس الذكي</h2>
          </div>
          {signedIn && (
            <button
              type="button"
              onClick={newChat}
              disabled={busy}
              className="tutor-new-chat flex items-center gap-2 rounded-md px-3 py-2 text-sm disabled:opacity-50 xl:hidden"
            >
              <MessageSquarePlus size={17} className="text-primary" /> محادثة جديدة
            </button>
          )}
          {signedIn && <button type="button" onClick={onHistory} aria-label="فتح المحادثات" aria-haspopup="dialog" aria-expanded={historyOpen} aria-controls="tutor-study-panel" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm xl:hidden"><History size={18} />المحادثات</button>}
        </div>
        <div className="flex items-center gap-2 text-ink-muted">
          {signedIn && speech?.speechEnabled && <button type="button"
            disabled={!['playing', 'loading'].includes(speech.playback) && (busy || (speech.playback !== 'blocked' && !messages.some(m => m.role === 'assistant' && ['complete', 'refused'].includes(m.status) && m.content)))}
            onClick={['playing', 'loading'].includes(speech.playback) ? speech.interrupt : speech.playLatest}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm disabled:opacity-50">
            {['playing', 'loading'].includes(speech.playback) ? <Square size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
            {speech.playback === 'loading' ? 'إلغاء تجهيز الصوت' : speech.playback === 'playing' ? 'إيقاف الصوت' : speech.playback === 'blocked' ? 'تشغيل الصوت' : 'قراءة الإجابة'}
          </button>}
          <button type="button" aria-label="الإشعارات" className="grid h-11 w-11 place-items-center rounded-full hover:bg-surface-alt">
            <Bell size={19} />
          </button>
          <button type="button" aria-label="المساعدة" className="grid h-11 w-11 place-items-center rounded-full hover:bg-surface-alt">
            <CircleHelp size={19} />
          </button>
        </div>
      </header>

      <section className="chat-workspace flex min-h-0 flex-1 flex-col px-3 pb-3 pt-3 sm:px-8 sm:pt-7">
        {!signedIn ? (
          <div className="mx-auto mt-16 flex max-w-md flex-col items-center gap-4 text-center">
            <p className="text-lg text-ink">سجّل دخولك عشان تسأل المعلّم الذكي وتنحفظ محادثاتك.</p>
            <Link to="/login" className="flex items-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-white hover:bg-primary-hover">
              <LogIn size={18} className="rtl:-scale-x-100" /> تسجيل الدخول
            </Link>
          </div>
        ) : (
          <>
            <div className="chat-scroll-region">
            <div ref={list} id="tutor-chat-messages" onScroll={onScroll} className="chat-messages mx-auto min-h-0 w-full max-w-[900px] flex-1 overflow-y-auto pe-1 sm:pe-2" tabIndex={0} aria-label="سجل محادثة المعلم الذكي" aria-live="polite">
              <div ref={content} className="chat-message-content mx-auto flex w-full max-w-[900px] flex-col gap-5">
              {messages.length === 0 && (
                <div className="mt-10 text-center text-ink-muted">
                  <p className="text-lg">اسألني عن أي إشي بالمواد</p>
                  <p className="mt-1 text-sm">بجاوبك من كتابك وبحكيلك الصفحة، والتمارين الحسابية بتنحسب وبتتأكد قبل ما توصلك.</p>
                </div>
              )}

              {messages.map((message, index) =>
                message.role === "user" ? (
                  <div key={message.id} dir="auto" className="tutor-user-message chat-message ms-auto max-w-[95%] whitespace-pre-wrap break-words rounded-2xl rounded-es-md bg-primary px-4 py-3 text-base leading-8 text-white shadow-sm sm:max-w-[78%] sm:px-6 sm:py-5">
                    <MathText text={message.content} />
                  </div>
                ) : message.boardSnapshot ? (
                  <SavedBoard key={message.id} message={message} />
                ) : (
                  <AssistantMessage key={message.id} message={message} isLatest={index === messages.length - 1} actionsDisabled={busy} onAction={send} />
                )
              )}
              </div>
            </div>
            <ChatScrollbar viewportRef={list} contentRef={content} enabled={!historyOpen} />
            </div>

            {error && <p className="mx-auto mt-3 w-full max-w-[900px] text-sm text-error" role="alert">{error}</p>}
            {speech?.speechError && <p className="mx-auto mt-2 w-full max-w-[900px] text-sm text-warning" role="status">{speech.speechError}</p>}

            <Composer text={draft} onTextChange={onDraftChange} wrapperRef={composerRef} busy={busy} onSend={send} onStop={stop} showStarters={messages.length === 0} />
          </>
        )}
      </section>
    </main>
  );
}

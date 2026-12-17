import { useEffect, useRef, useState } from "react";
// import { getConfig, portalUid, post, postAudio, postSpeak } from "./api.js";
import { dummyLogin, dummyLogout, getConfig, getMe, portalUid, post, postAudio, postSpeak } from "./api.js";
import useVoice from "./useVoice.js";
import TypeText from "./TypeText.jsx";
import LinkText from "./LinkText.jsx";

// ---- Chat history (saved in this browser, per logged-in user) ----
const MAX_CHATS = 20;
const storeKey = () => `mednevo-support-chats:${portalUid() || "guest"}`;

function loadChats() {
  try {
    return JSON.parse(localStorage.getItem(storeKey())) || [];
  } catch {
    return [];
  }
}

function saveChats(chats) {
  try {
    localStorage.setItem(storeKey(), JSON.stringify(chats));
  } catch {
    /* storage full or blocked */
  }
}

// ---- Read replies aloud: server voice only ----
const player = { audio: null };
const CHARS_PER_SECOND = 14;   // rough speaking speed, used when the real duration is unknown

function stopSpeech() {
  if (player.audio) {
    player.audio.pause();
    URL.revokeObjectURL(player.audio.src);
    player.audio = null;
  }
  window.speechSynthesis?.cancel();
}

// onEnd runs when the voice finishes by itself (not when stopSpeech() cuts it)
function playAudio(audio, onEnd) {
  stopSpeech();
  audio.onended = () => {
    URL.revokeObjectURL(audio.src);
    if (player.audio === audio) player.audio = null;
    onEnd?.();
  };
  audio.onerror = () => onEnd?.();
  player.audio = audio;
  audio.play().catch(() => onEnd?.());
}

// The server returns the audio inside the chat response (base64 MP3).
// Returns { play(onEnd), seconds } so the text and the voice start and finish together.
async function prepareSpeech(text, audioBase64) {
  const estimate = Math.max(1, text.length / CHARS_PER_SECOND);
  // No browser fallback while testing: if the server audio is missing, stay silent
  if (!audioBase64) {
    return { play: (onEnd) => setTimeout(() => onEnd?.(), estimate * 1000), seconds: estimate };
  }

  // WAV (local Piper voice) starts with "RIFF" ("UklGR" in base64); pre-made FAQ audio is MP3.
  const mime = audioBase64.startsWith("UklGR") ? "audio/wav" : "audio/mpeg";
  const audio = new Audio(`data:${mime};base64,${audioBase64}`);
  const seconds = await new Promise((resolve) => {
    const done = () =>
      resolve(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : estimate);
    audio.onloadedmetadata = done;
    audio.onerror = () => resolve(estimate);
    setTimeout(done, 1000); // some MP3s report no duration
  });
  return { play: (onEnd) => playAudio(audio, onEnd), seconds };
}

// Voice of the last reply, fetched after the text is already on screen.
// stillWanted() is false when the voice was switched off or the call ended meanwhile.
async function speakLast(stillWanted, onEnd) {
  try {
    const blob = await postSpeak();
    if (!stillWanted()) return onEnd?.();
    playAudio(new Audio(URL.createObjectURL(blob)), onEnd);
  } catch {
    onEnd?.();
  }
}

// Animated orb for the voice call: state = idle | listening | thinking | speaking
function Orb({ state, volume }) {
  return (
    <div className={`orb ${state}`} style={{ "--lvl": volume }} aria-hidden="true">
      <span className="ring r1" />
      <span className="ring r2" />
      <span className="ring r3" />
      <span className="core" />
    </div>
  );
}

// Bot avatar in voice mode: rounded square with soundwave bars, built with CSS only.
// state = idle | listening | thinking | speaking
function MiniOrb({ state = "idle" }) {
  return (
    <span className={`bubble-orb ${state}`} aria-hidden="true">
      <span className="bo-body">
        <i className="vb" />
        <i className="vb" />
        <i className="vb" />
        <i className="vb" />
      </span>
      <span className="bo-ring" />
    </span>
  );
}

// frontend/public/logo.png is used when present; otherwise a robot icon
function BotIcon({ size = 24 }) {
  const [missing, setMissing] = useState(false);

  if (!missing) {
    return (
      <img className="logo" src={`${import.meta.env.BASE_URL}logo.png`} alt=""
        onError={() => setMissing(true)} />
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <rect x="4" y="8" width="16" height="12" rx="4" />
      <path d="M12 8V4M9 13v1M15 13v1M9.5 17h5M2 13v3M22 13v3" />
      <circle cx="12" cy="3.5" r="1" />
    </svg>
  );
}

// Always-moving soundwave icon for the Nevo call bar. Faster while listening or speaking.
function WaveIcon({ fast }) {
  const base = fast ? 0.5 : 0.9;
  return (
    <span aria-hidden="true" style={{
      width: 36, height: 36, borderRadius: 10, background: "#fff", border: "1px solid #dbeaf0",
      display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 3, flex: "none",
    }}>
      <style>{"@keyframes nevo-wave{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}"}</style>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} style={{
          width: 3, height: 18, borderRadius: 2, background: "#0b9dbd",
          animation: `nevo-wave ${base + i * 0.12}s ease-in-out ${i * 0.1}s infinite`,
        }} />
      ))}
    </span>
  );
}

// Support launcher icon: headset with a medical plus
function SupportIcon({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 13v-2a8 8 0 0 1 16 0v2" />
      <rect x="2.5" y="13" width="4" height="6" rx="1.8" />
      <rect x="17.5" y="13" width="4" height="6" rx="1.8" />
      <path d="M20 19v.5a2.5 2.5 0 0 1-2.5 2.5H14" />
      <path d="M12 9.5v5M9.5 12h5" />
    </svg>
  );
}

// TODO(REAL-AUTH): DUMMY. Whole component. The real login happens in the portal, so delete this screen.
// TODO(REAL-AUTH): DUMMY. Default test IDs per role. The real login gives the real user id.
const DUMMY_IDS = { patient: "P001", doctor: "D001" };

function DummyLogin({ onLogin }) {
  const [role, setRole] = useState("patient");
  const [userId, setUserId] = useState(DUMMY_IDS.patient);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(await dummyLogin(role, userId.trim()));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="ticket" onSubmit={submit}>
      <strong>Login (testing only)</strong>
      <div className="chips">
        {["patient", "doctor"].map((r) => (
          <button type="button" key={r} className="chip"
            style={role === r ? { background: "#0b7a99", color: "#fff", borderColor: "#0b7a99" } : undefined}
            aria-pressed={role === r}
            onClick={() => { setRole(r); setUserId(DUMMY_IDS[r]); }}>
            {r === "patient" ? "Patient" : "Doctor"}
          </button>
        ))}
      </div>
      <input value={userId} onChange={(e) => setUserId(e.target.value)}
        placeholder="User ID (e.g. P001)" maxLength={64} required />
      {error && <span className="error" role="alert">{error}</span>}
      <div className="row">
        <button className="primary" disabled={busy || !userId.trim()}>Login</button>
      </div>
    </form>
  );
}

export default function ChatBot() {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [speak, setSpeak] = useState(false); // read bot replies aloud?
  const [transcribing, setTranscribing] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState("");
  const [call, setCall] = useState(false);         // NEW: "Talk with Nevo" voice mode is on
  const [speaking, setSpeaking] = useState(false); // NEW: bot voice is playing
  const [chats, setChats] = useState(loadChats);
  const [chatId, setChatId] = useState(() => String(Date.now()));
  const [view, setView] = useState("chat"); // "chat" | "history"
  const end = useRef(null);
  const inputRef = useRef(null);
  const speakRef = useRef(false); // latest value of `speak` for use inside send()
  const callRef = useRef(false);      // NEW: latest value of `call` for use inside callbacks
  const speakBefore = useRef(false);  // NEW: the "read aloud" setting before the call started
  const idleRounds = useRef(0);       // NEW: how many times in a row the user said nothing
  const voiceRef = useRef(null);      // NEW: latest useVoice object
  const sendRef = useRef(null);       // NEW: latest send()

  const [user, setUser] = useState(null); // { user_id, role } or null = not logged in
  const [authChecked, setAuthChecked] = useState(false);
  const uid = user?.user_id ?? "";

  const ui = config?.ui ?? {};
  const add = (message) => setMessages((list) => [...list, message]);
  const scrollDown = () => end.current?.scrollIntoView();
  const finishTyping = (index) => {
    setMessages((list) => list.map((m, i) => (i === index ? { ...m, animate: false } : m)));
    // wait for the buttons to render, then scroll to them
    setTimeout(scrollDown, 50);
  };

  // ---- Chat history ----
  // save the current chat every time it changes (the greeting alone is not saved)
  useEffect(() => {
    if (messages.length < 2) return;
    const entry = {
      id: chatId,
      title: (messages.find((m) => m.from === "user")?.text ?? "New chat").slice(0, 40),
      updated: Date.now(),
      messages: messages.slice(-60).map(({ animate, duration, ...m }) => m),
    };
    const next = [entry, ...loadChats().filter((c) => c.id !== chatId)].slice(0, MAX_CHATS);
    saveChats(next);
    setChats(next);
  }, [messages]);

  function resetChat() {
    setChatId(String(Date.now()));
    setMessages([{ from: "bot", text: config.greeting }]);
    setText("");
  }

  function openHistory() {
    leaveCall();
    stopSpeech();
    setSpeaking(false);
    setChats(loadChats());
    setView("history");
  }

  function newChat() {
    leaveCall();
    stopSpeech();
    setSpeaking(false);
    resetChat();
    setView("chat");
  }

  function openChat(c) {
    leaveCall();
    stopSpeech();
    setSpeaking(false);
    setChatId(c.id);
    setMessages(c.messages.map((m) => ({ ...m, animate: false })));
    setView("chat");
  }

  function deleteChat(id) {
    const next = loadChats().filter((c) => c.id !== id);
    saveChats(next);
    setChats(next);
    if (id === chatId) resetChat(); // deleted the open chat: start a fresh one
  }

  // ---- Login state ----
  useEffect(() => {
    if (!open || authChecked) return;
    getMe().then((me) => {
      setUser(me);
      setChats(loadChats());
      setAuthChecked(true);
    });
  }, [open, authChecked]);

  // TODO(REAL-AUTH): DUMMY. afterLogin and logout belong to the dummy screen.
  function afterLogin(me) {
    setUser(me);
    setChats(loadChats());
  }

  async function logout() {
    leaveCall();
    stopSpeech();
    setSpeaking(false);
    await dummyLogout().catch(() => {});
    setUser(null);
    setView("chat");
    setChats([]);
    if (config) resetChat();
  }

  // ---- NEW: Talk with Nevo (voice call) ----
  // nobody spoke: stay connected and wait for the user to tap the mic again
  function idle() {
    setVoiceMsg(ui.call_paused ?? "I could not hear anything. Tap the mic and try again, or type.");
  }

  function leaveCall(keepSpeech = false) {
    if (!callRef.current) return;
    callRef.current = false;
    setCall(false);
    idleRounds.current = 0;
    speakRef.current = speakBefore.current; // back to the setting before the call
    setSpeak(speakBefore.current);
    voiceRef.current?.cancel();
    if (!keepSpeech) {
      stopSpeech();
      setSpeaking(false);
    }
  }

  function startCall() {
    if (!voiceRef.current?.supported) {
      setVoiceMsg(ui.voice_failed ?? "Voice is not supported in this browser. Please type your question.");
      return;
    }
    stopSpeech();
    speakBefore.current = speakRef.current;
    speakRef.current = true; // replies are spoken during the call
    setSpeak(true);
    callRef.current = true;
    idleRounds.current = 0;
    setCall(true);
    setVoiceMsg("");
    add({ from: "bot", text: ui.call_started ?? "You are connected. Tap the mic to speak, or type if you prefer." });
  }

  function endCall() {
    leaveCall();
    setVoiceMsg("");
    add({ from: "bot", text: ui.call_ended ?? "Voice chat ended. You can keep chatting by text." });
  }

  const voice = useVoice({
    onAudio: async (blob) => {
      const inCall = callRef.current;
      setTranscribing(true);
      setVoiceMsg("");
      try {
        const { text: heard } = await postAudio(blob);
        if (inCall) {
          if (!callRef.current) return; // the call ended while converting
          if (heard) {
            idleRounds.current = 0;
            sendRef.current(heard.slice(0, 1000)); // call mode: send at once, no review
          } else {
            idle();
          }
          return;
        }
        if (heard) {
          // the user reviews and edits the text, then presses Send
          setText((t) => (t ? `${t} ${heard}` : heard).slice(0, 1000));
          inputRef.current?.focus();
        } else {
          setVoiceMsg(ui.voice_no_speech ?? "I could not hear anything. Please try again or type your question.");
        }
      } catch (err) {
        if (!inCall || callRef.current) setVoiceMsg(err.message);
      } finally {
        setTranscribing(false);
      }
    },
    onSilence: () => {
      if (callRef.current) idle();
    },
    onError: (code) => {
      setVoiceMsg(
        code === "denied"
          ? ui.voice_denied ?? "Microphone access is blocked. Please allow it in your browser settings."
          : ui.voice_failed ?? "Could not start recording. Please type your question."
      );
      leaveCall(); // no mic, no voice call
    },
  });
  voiceRef.current = voice;

  // when the chat closes, stop the call, the mic and any speech
  useEffect(() => {
    if (open) return;
    leaveCall();
    voice.cancel();
    stopSpeech();
    setSpeaking(false);
  }, [open]);

  // lets the portal page resize the iframe
  useEffect(() => {
    window.parent.postMessage({ type: "mednevo-support", open }, "*");
  }, [open]);

  useEffect(() => {
    if (!open || config) return;
    getConfig()
      .then((data) => {
        setConfig(data);
        setMessages([{ from: "bot", text: data.greeting }]);
      })
      .catch(() => setMessages([{ from: "bot", text: "Could not connect. Please close and open the chat again." }]));
  }, [open, config]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, typing, open]);

  // Logged-in patient: ask the purpose once, then save the ticket under their portal ID. No form.
  // The bot does not create tickets: it shows the steps and a button to the support page.
  function showSupportSteps() {
    const { text, link } = config.support;
    add({ from: "bot", text, links: link ? [link] : [] });
  }

  async function send(question) {
    if (!question || typing || !config) return;
    if (callRef.current) voiceRef.current?.cancel(); // typed while the mic was open
    setText("");
    add({ from: "user", text: question });
    setTyping(true);
    try {
      const data = await post("chat", { message: question });
      add({
        from: "bot",
        text: data.reply,
        kind: data.kind,
        offerHuman: data.offer_human,
        suggestions: data.suggestions,
        links: data.links,
        animate: data.kind !== "emergency", // emergency message must show instantly
      });
      if (speakRef.current) {
        // the text is already on screen; the voice follows as soon as the server has it
        setSpeaking(true);
        speakLast(() => speakRef.current, () => setSpeaking(false));
      }
    } catch (err) {
      add({ from: "bot", text: err.message });
    } finally {
      setTyping(false);
    }
  }
  sendRef.current = send;

  function micTap() {
    setVoiceMsg("");
    if (voice.recording) return voice.stop();
    if (callRef.current) {
      // tap while the bot is talking = interrupt it and speak
      stopSpeech();
      setSpeaking(false);
      idleRounds.current = 0;
    }
    voice.start({ auto: callRef.current });
  }

  const callLabel = voice.recording
    ? ui.call_listening ?? "Listening…"
    : transcribing
    ? ui.call_understanding ?? "Understanding…"
    : typing
    ? ui.call_thinking ?? "Thinking…"
    : speaking
    ? ui.call_speaking ?? "Speaking…"
    : ui.call_idle ?? "Tap the mic to speak, or type";

  const orbState = voice.recording
    ? "listening"
    : transcribing || typing
    ? "thinking"
    : speaking
    ? "speaking"
    : "idle";
  const lastBot = [...messages].reverse().find((m) => m.from === "bot")?.text ?? "";
  const lastBotIdx = messages.map((m) => m.from).lastIndexOf("bot");

  // bottom-right button: the same button opens and closes the chat
  const launcher = (
    <button className="launcher" onClick={() => setOpen((v) => !v)}
      aria-label={open ? "Close support chat" : "Open support chat"}>
      {open ? (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      ) : (
        <SupportIcon size={30} />
      )}
    </button>
  );

  if (!open) return launcher;

  return (
    <>
      <section className="panel" aria-label="Mednevo support chat">
        <header>
          <button className="back" onClick={() => (view === "history" ? setView("chat") : openHistory())}
            aria-label={view === "history" ? "Back to chat" : "Chat history"}
            title={view === "history" ? "Back to chat" : "Chat history"}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <span className="avatar"><BotIcon /></span>
          <div className="title">
            <strong>{ui.title} <span className="spark">✦</span></strong>
            <small>{ui.subtitle}</small>
            <span className="online"><i />{call ? `${ui.call_connected ?? "Connected"} · ${callLabel}` : "Online"}</span>
          </div>

          <button className="close" onClick={() => setOpen(false)} aria-label="Close chat">✕</button>
        </header>

        {!authChecked ? (
          <div className="log"><p className="hist-empty">Loading…</p></div>
        ) : !user ? (
          <div className="log"><DummyLogin onLogin={afterLogin} /></div>
        ) : view === "history" ? (
          <div className="history">
            <button type="button" className="primary new-chat" onClick={newChat}>
              + {ui.new_chat ?? "New chat"}
            </button>
            <strong className="hist-title">{ui.history_title ?? "Chat history"}</strong>
            {chats.length === 0 && <p className="hist-empty">{ui.no_history ?? "No previous chats yet."}</p>}
            {chats.map((c) => (
              <div key={c.id} className="hist-item">
                <button type="button" className="hist-open" onClick={() => openChat(c)}>
                  <strong>{c.title}</strong>
                  <small>{new Date(c.updated).toLocaleString()}</small>
                </button>
                <button type="button" className="hist-del" aria-label="Delete chat" onClick={() => deleteChat(c.id)}>✕</button>
              </div>
            ))}
          </div>
        ) : (
        <>
        <div className="log" aria-live="polite">
          {config && (
            <a className="portal" href={ui.portal_url} target="_blank" rel="noopener noreferrer">
              <strong>{ui.portal_title}</strong>
              <span>{ui.portal_caption} ↗</span>
            </a>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`line ${m.from}`}>
              {m.from === "bot" && (
                call ? (
                  <span className="avatar orb-avatar">
                    <MiniOrb state={i === lastBotIdx && orbState !== "thinking" ? orbState : "idle"} />
                  </span>
                ) : (
                  <span className="avatar"><BotIcon size={18} /></span>
                )
              )}
              <div className="stack">
                <div className={`bubble ${m.kind === "emergency" ? "emergency" : ""}`}>
                  {m.animate ? (
                    <TypeText text={m.text} speed={ui.typing_speed_ms} duration={m.duration}
                      render={(t) => <LinkText text={t} ui={ui} />}
                      onTick={scrollDown} onDone={() => finishTyping(i)} />
                  ) : (
                    <LinkText text={m.text} ui={ui} />
                  )}
                </div>
                {!m.animate && m.links?.map((l) => (
                  <a key={l.url} className="link-btn" href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.title} ↗
                  </a>
                ))}
                {!m.animate && m.offerHuman && (
                  <button className="chip" onClick={showSupportSteps}>{ui.contact_button}</button>
                )}
                {!m.animate && i === messages.length - 1 &&
                  m.suggestions?.map((q) => (
                    <button key={q} className="chip" onClick={() => send(q)}>{q}</button>
                  ))}
              </div>
            </div>
          ))}

          {typing && (
            <div className="line bot">
              {call ? (
                <span className="avatar orb-avatar"><MiniOrb state="thinking" /></span>
              ) : (
                <span className="avatar"><BotIcon size={18} /></span>
              )}
              <div className="bubble dots" aria-label="Assistant is typing"><i /><i /><i /></div>
            </div>
          )}

          {config && messages.length === 1 && (
            <div className="chips">
              {config.quick_replies.map((q) => (
                <button key={q} className="chip"
                  onClick={() => (q === ui.human_quick_reply ? showSupportSteps() : send(q))}>
                  {q}
                </button>
              ))}
            </div>
          )}
          <div ref={end} />
        </div>

        {(voice.recording || transcribing || voiceMsg) && (
          <p className={`voice-status ${voiceMsg && !voice.recording && !transcribing ? "warn" : ""}`} role="status">
            {voice.recording
              ? `● ${ui.voice_listening ?? "Listening… tap the mic to stop"} (0:${String(voice.seconds).padStart(2, "0")})`
              : transcribing
              ? ui.voice_processing ?? "Converting your voice to text…"
              : voiceMsg}
          </p>
        )}

        {call && (
          <div style={{
            display: "flex", alignItems: "center", gap: 10, margin: "0 12px 8px", padding: "8px 14px",
            background: "#fff", border: "1px solid #dbeaf0", borderRadius: 999,
            boxShadow: "0 4px 14px rgba(11,122,153,.12)",
          }}>
            <WaveIcon fast={orbState === "listening" || orbState === "speaking"} />
            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
              <strong style={{ display: "block" }}>Nevo</strong>
              <small style={{ color: "#5f7c89" }}>{callLabel}</small>
            </div>
            <button type="button" onClick={micTap} disabled={!config || typing || transcribing}
              aria-label={voice.recording ? ui.voice_stop ?? "Stop recording" : ui.voice_start ?? "Speak your question"}
              style={{
                border: 0, background: "transparent", cursor: "pointer", padding: 6, display: "flex",
                color: voice.recording ? "#d64545" : "#12303d",
              }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="12" rx="3" />
                <path d="M5 11a7 7 0 0014 0M12 18v3" />
              </svg>
            </button>
            <button type="button" onClick={endCall}
              style={{ border: 0, background: "transparent", cursor: "pointer", color: "#d64545", fontWeight: 700 }}>
              {ui.call_end ?? "End"}
            </button>
          </div>
        )}

        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text.trim()); }}>
          <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
            placeholder={ui.placeholder} aria-label={ui.placeholder} autoFocus />
          {voice.supported && (
            <button type="button" className={voice.recording ? "mic rec" : "mic"}
              aria-pressed={voice.recording}
              aria-label={voice.recording ? ui.voice_stop ?? "Stop recording" : ui.voice_start ?? "Speak your question"}
              title={voice.recording ? ui.voice_stop ?? "Stop recording" : ui.voice_start ?? "Speak your question"}
              disabled={transcribing || typing || !config}
              onClick={() => {
                setVoiceMsg("");
                if (voice.recording) return voice.stop();
                if (call) {
                  // tap while the bot is talking = interrupt it and speak
                  stopSpeech();
                  setSpeaking(false);
                  idleRounds.current = 0;
                }
                voice.start({ auto: call });
              }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {voice.recording ? (
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                ) : (
                  <>
                    <rect x="9" y="3" width="6" height="12" rx="3" />
                    <path d="M5 11a7 7 0 0014 0M12 18v3" />
                  </>
                )}
              </svg>
            </button>
          )}
          {text.trim() || !voice.supported ? (
            <button className="send" aria-label={ui.send}
              disabled={!text.trim() || typing || !config || (voice.recording && !call) || transcribing}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          ) : (
            <button type="button" className="send"
              style={call ? { background: "#d64545" } : undefined}
              aria-pressed={call}
              aria-label={call ? ui.call_end ?? "End voice chat" : ui.call_button ?? "Talk with Nevo"}
              title={call ? ui.call_end ?? "End voice chat" : ui.call_button ?? "Talk with Nevo"}
              disabled={!config || typing || transcribing}
              onClick={call ? endCall : startCall}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
              </svg>
            </button>
          )}
        </form>
        <p className="note">{ui.note}</p>
        {/* TODO(REAL-AUTH): DUMMY. Remove the logout link; the portal handles logout. */}
        <p className="note">
          {user.role} · {user.user_id} ·{" "}
          <button type="button" onClick={logout}>Logout</button>
        </p>
        </>
        )}
      </section>
      {launcher}
    </>
  );
}
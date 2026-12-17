import { useCallback, useEffect, useRef, useState } from "react";

const MAX_SECONDS = 30;
const SPEECH_LEVEL = 0.02;   // mic volume above this counts as speech
const SILENCE_MS = 1400;     // stop this long after the user stops talking (voice call mode)
const NO_SPEECH_MS = 8000;   // give up if nobody speaks for this long (voice call mode)

// Records from the mic and calls onAudio(blob) when recording ends.
// start({ auto: true }) = voice call mode: stops by itself when the user stops talking.
// onError("denied" | "failed") is called when mic access or recording fails.
// onSilence() is called in auto mode when nobody spoke.
export default function useVoice({ onAudio, onError, onSilence }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [volume, setVolume] = useState(0); // 0..1, live mic level (voice call mode)
  const recorder = useRef(null);
  const stream = useRef(null);
  const timer = useRef(null);
  const discard = useRef(false);
  const autoMode = useRef(false);
  const heard = useRef(false);
  const vad = useRef(null);
  const callbacks = useRef({});
  callbacks.current = { onAudio, onError, onSilence }; // always keep the latest callbacks

  const supported =
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined";

  const stopVad = useCallback(() => {
    if (!vad.current) return;
    clearInterval(vad.current.timer);
    try {
      vad.current.ctx.close().catch(() => {});
    } catch {
      /* already closed */
    }
    vad.current = null;
  }, []);

  const release = useCallback(() => {
    stopVad();
    clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setRecording(false);
    setSeconds(0);
    setVolume(0);
  }, [stopVad]);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const cancel = useCallback(() => {
    discard.current = true;
    if (recorder.current?.state === "recording") recorder.current.stop();
    else release();
  }, [release]);

  // Watches the mic volume: stops after the user finishes speaking.
  const watchSilence = useCallback(
    (mediaStream) => {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      ctx.resume?.();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(mediaStream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const startedAt = Date.now();
      let lastVoice = startedAt;

      const tick = setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const v of data) {
          const d = (v - 128) / 128;
          sum += d * d;
        }
        const level = Math.sqrt(sum / data.length);
        setVolume(Math.min(1, level * 6));
        const now = Date.now();
        if (level > SPEECH_LEVEL) {
          heard.current = true;
          lastVoice = now;
        }
        if (heard.current && now - lastVoice > SILENCE_MS) stop();
        else if (!heard.current && now - startedAt > NO_SPEECH_MS) stop();
      }, 100);

      vad.current = { timer: tick, ctx };
    },
    [stop]
  );

  const start = useCallback(
    async ({ auto = false } = {}) => {
      if (!supported || recorder.current?.state === "recording") return;
      try {
        stream.current = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      } catch {
        callbacks.current.onError?.("denied");
        return;
      }
      try {
        const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
          MediaRecorder.isTypeSupported(t)
        );
        const rec = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
        const chunks = [];
        discard.current = false;
        autoMode.current = auto;
        heard.current = false;
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: rec.mimeType || type || "audio/webm" });
          const wasAuto = autoMode.current;
          const gotSpeech = heard.current;
          release();
          if (discard.current) return;
          if (wasAuto && !gotSpeech) {
            callbacks.current.onSilence?.();
            return;
          }
          // ignore very short recordings (accidental taps)
          if (blob.size > 1500) callbacks.current.onAudio?.(blob);
          else if (wasAuto) callbacks.current.onSilence?.();
        };
        rec.start();
        recorder.current = rec;
        setRecording(true);
        setSeconds(0);
        if (auto) watchSilence(stream.current);
        let elapsed = 0;
        timer.current = setInterval(() => {
          elapsed += 1;
          setSeconds(elapsed);
          if (elapsed >= MAX_SECONDS) stop();
        }, 1000);
      } catch {
        release();
        callbacks.current.onError?.("failed");
      }
    },
    [supported, release, stop, watchSilence]
  );

  // release the mic before the component unmounts
  useEffect(() => () => cancel(), [cancel]);

  return { supported, recording, seconds, volume, start, stop, cancel };
}
// ──────────────────────────────────────────────
// Otome Forge: the backlog. Every line read since the chapter opened, newest last, each speaker in their colour and
// thoughts in italics. A star keeps a line as a favourite (it goes to the Album's favourite lines). With voices on, a
// spoken line plays its voice again (the Engine keeps the clip, so a replay costs nothing more); pressed again, it stops.
// ──────────────────────────────────────────────
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Square, Star, Volume2 } from "lucide-react";
import { Dialog } from "../../components/Dialog";
import type { SpeakOutcome } from "../../hooks/use-otome-audio";
import type { LogEntry } from "../../hooks/use-reader";
import { accentOf } from "../../lib/accent";
import { backlogLine, backlogText } from "../../lib/reader-state";
import type { LiId, RunLiView } from "../../shared/api-types";

interface BacklogProps {
  entries: LogEntry[];
  lis: RunLiView[];
  protagonist: string;
  starred: ReadonlySet<string>;
  onStar: (entry: LogEntry, text: string, li: LiId | null) => Promise<void>;
  /** Voices for the lines: whether one would be voiced, playing it, stopping it, and the line being voiced. */
  voice?: {
    can: (entry: LogEntry) => boolean;
    play: (entry: LogEntry) => Promise<SpeakOutcome>;
    stop: () => void;
    speaking: string | null;
  };
  onClose: () => void;
}

export function Backlog({ entries, lis, protagonist, starred, onStar, voice: voices, onClose }: BacklogProps) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLOListElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  const manualRef = useRef<HTMLTextAreaElement>(null);
  const labels = {
    aftermath: t("ui.otomeForge.reader.aftermath"),
    yourThought: t("ui.otomeForge.reader.yourThought"),
    thinking: t("ui.otomeForge.reader.thinking"),
  };
  useEffect(() => {
    if (manualCopy !== null) {
      manualRef.current?.focus();
      manualRef.current?.select();
    }
  }, [manualCopy]);
  const copy = async () => {
    const text = backlogText(
      entries.map(({ line }) => line),
      lis,
      protagonist,
      labels,
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setManualCopy(null);
    } catch {
      // The clipboard API is unavailable on some LAN HTTP origins. Let the player copy selected text instead.
      setCopied(false);
      setManualCopy(text);
    }
  };
  // Opens on the newest line, once the dialog has laid out.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const list = listRef.current;
      if (list) list.scrollTop = list.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const star = async (entry: LogEntry, text: string, li: LiId | null) => {
    if (busy) return;
    setBusy(entry.key);
    setError(null);
    try {
      await onStar(entry, text, li);
    } catch {
      setError(t("ui.otomeForge.reader.favoriteFailed"));
    } finally {
      setBusy(null);
    }
  };

  const replay = async (entry: LogEntry, who: string) => {
    if (!voices) return;
    if (voices.speaking === entry.ref) {
      voices.stop();
      return;
    }
    setVoiceStatus(null);
    const outcome = await voices.play(entry);
    if (outcome === "silent") setVoiceStatus(t("ui.otomeForge.audio.noVoiceFor", { name: who }));
    else if (outcome === "failed") setVoiceStatus(t("ui.otomeForge.audio.voiceFailed"));
  };

  return (
    <Dialog
      wide
      title={t("ui.otomeForge.reader.backlog")}
      onClose={onClose}
      initialFocus={closeRef}
      actions={
        <>
          <button
            type="button"
            className="of-button of-button--quiet of-glass"
            disabled={!entries.length}
            onClick={() => void copy()}
          >
            <Copy size={16} aria-hidden="true" />
            {t(copied ? "ui.otomeForge.reader.logCopied" : "ui.otomeForge.reader.copyLog")}
          </button>
          <button ref={closeRef} type="button" className="of-button of-button--quiet of-glass" onClick={onClose}>
            {t("ui.otomeForge.reader.backlogClose")}
          </button>
        </>
      }
    >
      {manualCopy !== null ? (
        <div>
          <p className="of-hint">{t("ui.otomeForge.reader.copyLogManual")}</p>
          <textarea
            ref={manualRef}
            rows={5}
            className="of-input"
            readOnly
            value={manualCopy}
            aria-label={t("ui.otomeForge.reader.copyLog")}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}
      {entries.length ? (
        <ol ref={listRef} className="of-log" tabIndex={0} aria-label={t("ui.otomeForge.reader.backlog")}>
          {entries.map((entry) => {
            const { line } = entry;
            const aftermath = line.kind === "aftermath";
            const { text, voice, thought, who, heading } = backlogLine(line, lis, protagonist, labels);
            const li = voice.kind === "li" ? voice.li : null;
            const kept = starred.has(entry.ref);
            return (
              <li
                key={entry.key}
                className="of-log-line"
                data-voice={voice.kind}
                data-thought={thought}
                style={li ? ({ "--of-li-accent": accentOf(li) } as CSSProperties) : undefined}
              >
                <div className="of-log-text">
                  {heading ? <span className="of-log-who">{heading}</span> : null}
                  <span className="of-log-said">{text}</span>
                </div>
                {!aftermath && voices?.can(entry) ? (
                  <button
                    type="button"
                    className="of-icon-button of-log-voice"
                    aria-label={
                      voices.speaking === entry.ref
                        ? t("ui.otomeForge.audio.stopVoice")
                        : t("ui.otomeForge.audio.playVoice", { name: who })
                    }
                    title={
                      voices.speaking === entry.ref
                        ? t("ui.otomeForge.audio.stopVoice")
                        : t("ui.otomeForge.audio.playVoice", { name: who })
                    }
                    onClick={() => void replay(entry, who)}
                  >
                    {voices.speaking === entry.ref ? (
                      <Square size={14} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Volume2 size={16} strokeWidth={2} aria-hidden="true" />
                    )}
                  </button>
                ) : null}
                {aftermath ? null : (
                  <button
                    type="button"
                    className="of-icon-button of-log-star"
                    aria-pressed={kept}
                    aria-disabled={busy !== null}
                    aria-label={t("ui.otomeForge.reader.favorite")}
                    title={kept ? t("ui.otomeForge.reader.favoriteKept") : t("ui.otomeForge.reader.favorite")}
                    onClick={() => void star(entry, text, li?.id ?? null)}
                  >
                    <Star size={16} strokeWidth={2} fill={kept ? "currentColor" : "none"} aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="of-hint">{t("ui.otomeForge.reader.backlogEmpty")}</p>
      )}
      <div className="of-live" role="alert">
        {error ? <p className="of-notice of-notice--error">{error}</p> : null}
      </div>
      <div className="of-live" role="status" aria-live="polite">
        {voiceStatus ? <p className="of-hint">{voiceStatus}</p> : null}
        {copied ? <span>{t("ui.otomeForge.reader.logCopied")}</span> : null}
      </div>
    </Dialog>
  );
}

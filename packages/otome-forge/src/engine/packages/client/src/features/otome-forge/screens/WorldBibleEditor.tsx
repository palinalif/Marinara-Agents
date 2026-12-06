import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BookLock } from "lucide-react";
import { useOtomeApi } from "../api";
import type { ForgeStatus, WorldBible, WorldBibleReview } from "../shared/api-types";
import { Switch, TextField } from "./setup/parts";

/** Explicit spoiler opt-in: hidden facts are fetched only after the player opens the editor. */
export function WorldBibleEditor({
  runKey,
  awaitingReview,
  onSaved,
}: {
  runKey: string;
  awaitingReview: boolean;
  onSaved: (forge: ForgeStatus) => void;
}) {
  const { t } = useTranslation();
  const api = useOtomeApi();
  const [review, setReview] = useState<WorldBibleReview | null>(null);
  const [pieces, setPieces] = useState("");
  const [web, setWeb] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `/runs/${encodeURIComponent(runKey)}/world-bible`;
  const open = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api.get<WorldBibleReview>(path);
      setReview(result);
      setPieces(JSON.stringify(result.bible.mystery.pieces, null, 2));
      setWeb(JSON.stringify(result.bible.web, null, 2));
    } catch (failure) {
      setError(api.errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  const update = (patch: Partial<WorldBible>) =>
    setReview((current) => current && { ...current, bible: { ...current.bible, ...patch } });
  const save = async () => {
    if (!review?.editable || busy) return;
    setError("");
    let bible: WorldBible;
    try {
      bible = {
        ...review.bible,
        web: JSON.parse(web),
        mystery: {
          ...review.bible.mystery,
          pieces: review.bible.mysteryEnabled ? JSON.parse(pieces) : {},
        },
      };
    } catch {
      setError(t("ui.otomeForge.setup.worldBibleInvalidJson"));
      return;
    }
    setBusy(true);
    try {
      const result = await api.post<{ forge: ForgeStatus }>(path, bible);
      setReview(null);
      onSaved(result.forge);
    } catch (failure) {
      setError(api.errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  const bible = review?.bible;
  return (
    <section className="of-panel of-card of-glass">
      <h2 className="of-heading">{t("ui.otomeForge.setup.worldBibleTitle")}</h2>
      <p className="of-hint">
        {t(awaitingReview ? "ui.otomeForge.setup.worldBibleBefore" : "ui.otomeForge.setup.worldBibleAfter")}
      </p>
      {review && bible ? (
        <>
          <fieldset disabled={busy || !review.editable} className="of-step-body">
            <TextField
              label={t("ui.otomeForge.setup.premiseLabel")}
              value={bible.premise}
              rows={6}
              max={2000}
              onChange={(premise) => update({ premise })}
            />
            <TextField
              label={t("ui.otomeForge.setup.worldBibleSetting")}
              value={bible.setting}
              rows={6}
              max={4000}
              onChange={(setting) => update({ setting })}
            />
            <TextField
              label={t("ui.otomeForge.setup.worldBibleOpening")}
              value={bible.openingSituation}
              rows={4}
              max={4000}
              onChange={(openingSituation) => update({ openingSituation })}
            />
            <Switch
              label={t("ui.otomeForge.setup.mysteryEnabled")}
              checked={bible.mysteryEnabled}
              onChange={(mysteryEnabled) => update({ mysteryEnabled })}
            />
            {bible.mysteryEnabled ? (
              <>
                <TextField
                  label={t("ui.otomeForge.setup.worldBibleQuestion")}
                  value={bible.mystery.question}
                  rows={2}
                  max={4000}
                  onChange={(question) => update({ mystery: { ...bible.mystery, question } })}
                />
                <TextField
                  label={t("ui.otomeForge.setup.worldBibleTruth")}
                  value={bible.mystery.truth}
                  rows={4}
                  max={4000}
                  onChange={(truth) => update({ mystery: { ...bible.mystery, truth } })}
                />
                <TextField
                  label={t("ui.otomeForge.setup.worldBiblePieces")}
                  value={pieces}
                  rows={6}
                  onChange={setPieces}
                />
              </>
            ) : null}
            <TextField label={t("ui.otomeForge.setup.worldBibleWeb")} value={web} rows={6} onChange={setWeb} />
          </fieldset>
          {!review.editable && <p className="of-hint">{t("ui.otomeForge.setup.worldBibleLocked")}</p>}
          <div className="of-inline-actions">
            {review.editable && (
              <button
                type="button"
                className="of-button of-button--primary"
                disabled={busy}
                onClick={() => void save()}
              >
                {t(
                  review.awaitingReview
                    ? "ui.otomeForge.setup.worldBibleApprove"
                    : "ui.otomeForge.setup.worldBibleSave",
                )}
              </button>
            )}
            <button
              type="button"
              className="of-button of-button--quiet of-glass"
              disabled={busy}
              onClick={() => {
                setReview(null);
                setError("");
              }}
            >
              {t("ui.otomeForge.home.close")}
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="of-button of-button--quiet of-glass"
          disabled={busy}
          onClick={() => void open()}
        >
          <BookLock size={16} aria-hidden="true" />
          {t("ui.otomeForge.setup.worldBibleOpen")}
        </button>
      )}
      {error && (
        <p role="alert" className="of-notice of-notice--error">
          {error}
        </p>
      )}
    </section>
  );
}

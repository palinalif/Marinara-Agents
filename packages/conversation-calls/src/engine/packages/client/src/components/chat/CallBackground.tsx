import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api-client";
import { Select } from "../ui/Select";
import { toast } from "sonner";
import {
  buildCallBackgroundAssets,
  buildCharacterBackgroundPrompt,
  callBackgroundVideoSource,
  resolveGeneratedCallBackgroundVideo,
  type CallBackgroundVideoSource,
  parseCallBackgroundSelection,
  prepareCallBackgroundDraw,
  resolveCallBackground,
  type CallBackgroundAsset,
  type CallBackgroundKind,
  type CallBackgroundSelection,
} from "../../lib/call-background";

const backgroundKey = ["backgrounds"] as const;
const galleryKey = (chatId: string) => ["gallery", chatId] as const;
const videoKey = (chatId: string) => ["gallery", "scene-videos", chatId] as const;

function useCallBackgroundAssets(chatId: string, kind: CallBackgroundKind | "all" | null) {
  const backgrounds = useQuery({
    queryKey: backgroundKey,
    queryFn: () => api.get<unknown[]>("/backgrounds"),
    enabled: kind === "all" || kind === "image",
    staleTime: 30_000,
  });
  const images = useQuery({
    queryKey: galleryKey(chatId),
    queryFn: () => api.get<unknown[]>(`/gallery/${encodeURIComponent(chatId)}`),
    enabled: !!chatId && (kind === "all" || kind === "gallery-image"),
    staleTime: 30_000,
  });
  const videos = useQuery({
    queryKey: videoKey(chatId),
    queryFn: () => api.get<{ videos: unknown[] }>(`/gallery/scene-videos/${encodeURIComponent(chatId)}`),
    enabled: !!chatId && (kind === "all" || kind === "video"),
    staleTime: 30_000,
  });
  return {
    assets: buildCallBackgroundAssets(chatId, backgrounds.data, images.data, videos.data?.videos),
    pending: backgrounds.isFetching || images.isFetching || videos.isFetching,
    failed: backgrounds.isError || images.isError || videos.isError,
    refresh: () => {
      void backgrounds.refetch();
      void images.refetch();
      void videos.refetch();
    },
  };
}

function selectionKey(value: unknown): string {
  const selection = parseCallBackgroundSelection(value);
  return selection ? JSON.stringify(selection) : "";
}

export function CallBackgroundSettings({
  chatId,
  selection,
  onChange,
}: {
  chatId: string;
  selection: unknown;
  onChange: (value: CallBackgroundSelection | null) => void;
}) {
  const queryClient = useQueryClient();
  const { assets, pending, failed, refresh } = useCallBackgroundAssets(chatId, "all");
  const selected = resolveCallBackground(selection, assets);
  const value = selectionKey(selection);
  const videoSource = callBackgroundVideoSource(selected);
  const videoStatus = useQuery({
    queryKey: ["call-background-video", chatId],
    queryFn: () =>
      api.get<{ configured: boolean; reason?: string }>(`/gallery/call-background-video/${encodeURIComponent(chatId)}`),
    enabled: !!chatId && !!videoSource,
    retry: false,
    staleTime: 10_000,
  });
  const mounted = useRef(false);
  const latest = useRef({ chatId, value, onChange });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    latest.current = { chatId, value, onChange };
  }, [chatId, value, onChange]);
  const generate = useMutation({
    mutationFn: async ({ targetChatId }: { targetChatId: string; previous: string }) => {
      const chat = await api.get<{ characterIds: string[]; personaCharacterId?: string | null }>(
        `/chats/${encodeURIComponent(targetChatId)}`,
      );
      const ids = Array.isArray(chat.characterIds)
        ? chat.characterIds.filter((id) => typeof id === "string" && id !== chat.personaCharacterId).slice(0, 4)
        : [];
      if (!ids.length) throw new Error("This conversation does not have a character card.");
      const cards = await Promise.all(ids.map((id) => api.get<unknown>(`/characters/${encodeURIComponent(id)}`)));
      const prompt = buildCharacterBackgroundPrompt(cards);
      if (!prompt) throw new Error("No character card was available for the background.");
      // Compile once with the text model and the existing image defaults, without drawing yet. Then preserve the
      // rewritten environment prompt and existing undesired content while appending required no-person tags.
      const path = `/gallery/${encodeURIComponent(targetChatId)}/generate-image`;
      const base = {
        kind: "picture",
        title: "Call background",
        shape: "wide",
        characterIds: [],
        includePersona: false,
      };
      const preview = await api.post<unknown>(path, { ...base, writePrompt: true, previewOnly: true, prompt });
      const draw = prepareCallBackgroundDraw(preview);
      // Only this request draws. It reuses the reviewed prompt and never asks the writer to add any characters.
      return await api.post<{ id: string; url: string }>(path, {
        ...base,
        ...draw,
        writePrompt: false,
        characterPromptsOverride: [],
      });
    },
    onSuccess: (image, { targetChatId, previous }) => {
      queryClient.setQueryData<unknown[]>(galleryKey(targetChatId), (current) => [
        ...(current ?? []).filter((row) => (row as { id?: string } | null)?.id !== image.id),
        image,
      ]);
      void queryClient.invalidateQueries({ queryKey: galleryKey(targetChatId) });
      // If the user navigated away or changed the selection while drawing, keep their choice.
      if (mounted.current && latest.current.chatId === targetChatId && latest.current.value === previous) {
        const asset = buildCallBackgroundAssets(targetChatId, [], [image], [])[0];
        if (asset) latest.current.onChange({ kind: asset.kind, id: asset.id });
      }
      toast.success("Call background generated in the chat gallery.");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not generate the call background."),
  });
  const animate = useMutation({
    mutationFn: async ({
      targetChatId,
      source,
    }: {
      targetChatId: string;
      previous: string;
      source: CallBackgroundVideoSource;
    }) => {
      const result = await api.post<{ video: { id: string; chatId: string; url: string } }>(
        `/gallery/call-background-video/${encodeURIComponent(targetChatId)}`,
        { source },
      );
      const selection = resolveGeneratedCallBackgroundVideo(targetChatId, result.video);
      if (!selection) throw new Error("The video connection returned no usable background.");
      return { video: result.video, selection };
    },
    onSuccess: ({ video, selection }, { targetChatId, previous }) => {
      queryClient.setQueryData<{ videos: unknown[] }>(videoKey(targetChatId), (current) => ({
        ...current,
        videos: [...(current?.videos ?? []).filter((row) => (row as { id?: string } | null)?.id !== video.id), video],
      }));
      void queryClient.invalidateQueries({ queryKey: videoKey(targetChatId) });
      if (mounted.current && latest.current.chatId === targetChatId && latest.current.value === previous) {
        latest.current.onChange(selection);
      }
      toast.success("Animated background saved to the chat gallery.");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not animate the call background."),
  });
  const options = [
    { value: "", label: "Default" },
    ...(value && !selected
      ? [
          {
            value,
            label: pending ? "Loading background…" : "Missing background",
            disabledReason: "Choose another background",
          },
        ]
      : []),
    ...assets.map((asset) => ({
      value: selectionKey(asset),
      label: asset.label,
      group:
        asset.kind === "image"
          ? "Background library"
          : asset.kind === "gallery-image"
            ? "Chat gallery images"
            : "Chat gallery videos",
    })),
  ];
  return (
    <div
      className="flex flex-col gap-1.5 rounded-lg bg-[var(--background)]/35 px-2.5 py-2"
      data-marinara-call-background-settings
    >
      <span className="text-[0.6875rem] font-medium text-[var(--foreground)]">Call background</span>
      <Select
        label="Call background"
        value={value}
        options={options}
        onOpen={() => {
          refresh();
          if (videoSource) void videoStatus.refetch();
        }}
        onChange={(next) => onChange(next ? parseCallBackgroundSelection(JSON.parse(next)) : null)}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs"
      />
      {selected && selected.kind !== "video" ? (
        <img
          key={selected.url}
          src={selected.url}
          alt=""
          className="w-full rounded-lg object-cover"
          style={{ maxHeight: 112 }}
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : null}
      <span className="text-[0.55rem] leading-snug text-[var(--muted-foreground)]">
        Only this conversation’s call stage. Videos loop silently.
      </span>
      {failed ? (
        <span className="text-[0.625rem] text-[var(--muted-foreground)]">
          Some media could not be loaded. Open the picker to retry.
        </span>
      ) : null}
      <button
        type="button"
        disabled={!chatId || generate.isPending || animate.isPending}
        className="mari-chrome-control w-full rounded-lg px-2.5 py-2 text-xs disabled:opacity-50"
        onClick={() => generate.mutate({ targetChatId: chatId, previous: value })}
      >
        {generate.isPending ? "Generating background…" : "Generate from character card"}
      </button>
      <span className="text-[0.55rem] leading-snug text-[var(--muted-foreground)]">
        The prompt model writes scenery from the card, then your image connection draws it and saves it to this chat’s
        gallery.
      </span>
      {videoSource || animate.isPending ? (
        <>
          <button
            type="button"
            disabled={
              !chatId ||
              !videoSource ||
              generate.isPending ||
              animate.isPending ||
              videoStatus.data?.configured !== true
            }
            className="mari-chrome-control w-full rounded-lg px-2.5 py-2 text-xs disabled:opacity-50"
            onClick={() => {
              if (videoSource) animate.mutate({ targetChatId: chatId, previous: value, source: videoSource });
            }}
          >
            {animate.isPending ? "Animating background…" : "Animate background"}
          </button>
          <span className="text-[0.55rem] leading-snug text-[var(--muted-foreground)]">
            {videoStatus.isError
              ? "Background animation needs an Engine with call background video support."
              : videoStatus.data?.configured === false
                ? (videoStatus.data.reason ?? "Choose an image-to-video connection in Chat settings.")
                : "Uses your video connection to create a silent looping backdrop, without sending a chat message."}
          </span>
        </>
      ) : null}
    </div>
  );
}

function useCallBackgroundReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => setReduced(query.matches);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  return reduced;
}

export function useSelectedCallBackground(chatId: string, selection: unknown) {
  const kind = parseCallBackgroundSelection(selection)?.kind ?? null;
  const { assets } = useCallBackgroundAssets(chatId, kind);
  const asset = resolveCallBackground(selection, assets);
  const reduced = useCallBackgroundReducedMotion();
  return asset?.kind === "video" && reduced ? null : asset;
}

/** Decorative, never mixed into call audio or passed to the microphone pipeline. */
export function CallBackgroundLayer({ asset, onError }: { asset: CallBackgroundAsset; onError: () => void }) {
  return (
    <div
      aria-hidden="true"
      data-marinara-call-background={asset.kind}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      {asset.kind === "video" ? (
        <video
          src={asset.url}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          onVolumeChange={(event) => {
            if (!event.currentTarget.muted) event.currentTarget.muted = true;
          }}
          onError={onError}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <img src={asset.url} alt="" onError={onError} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      )}
    </div>
  );
}

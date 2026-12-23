"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { ChevronDown, ChevronUp, Gift, Plus, RotateCcw, Ticket, Trash2, Trophy, Users } from "lucide-react";
import { Button, Card, Chip, Input, Modal, NumberField, ScrollShadow, TextField, toast } from "@heroui/react";
import { Button as RowButton } from "react-aria-components";
import { ConfirmDialog } from "@/components/states/ConfirmDialog";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type Participant = { id: string; name: string; tickets: number; color: string };
type Segment = { name: string; participantId: string };
type Winner = { name: string; prize: string };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const TICK_SRC = "/raffle/Tick - Sound Effect (HD).mp3";
const VICTORY_SRC = "/raffle/Old victory sound roblox.mp3";
const WHEEL_SIZE = 500;
const SPIN_DURATION_MS = 6500;
const AUTO_ADVANCE_SECONDS = 5;
/** Theme tokens the confetti and the canvas are drawn from; neither can read a class. */
const CONFETTI_TOKENS = ["--accent", "--success", "--warning", "--danger", "--foreground"];
/** In front of the winner dialog (HeroUI overlays sit at 100000). */
const CONFETTI_Z = 100002;
// Above this many segments, names no longer fit on the wheel — the legend picks up the slack.
const WHEEL_LABEL_THRESHOLD = 70;
const DEFAULT_PRIZES = ["$75", "$60", "$55", "$45", "$35", "$30", "$25", "$25", "$25", "$25"];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Random float in [0, 1) backed by crypto for a genuinely random spin. */
function cryptoRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
}

/** Segment index sitting under the fixed top pointer for a given rotation (deg). */
function indexAtRotation(rotationDeg: number, count: number): number {
  if (count === 0) return -1;
  const segDeg = 360 / count;
  const phi = (((-rotationDeg) % 360) + 360) % 360;
  return Math.floor(phi / segDeg) % count;
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** A theme token as a colour the canvas accepts. */
function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** The same as hex, which is all the confetti library reads. */
function tokenHex(name: string): string {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) return "";
  ctx.fillStyle = token(name);
  ctx.fillRect(0, 0, 1, 1);
  return `#${[...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function RafflePage() {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [prizes, setPrizes] = useState<string[]>(DEFAULT_PRIZES);
  const [winners, setWinners] = useState<Winner[]>([]);

  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);

  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [prizesOpen, setPrizesOpen] = useState(false);
  const [winnerOpen, setWinnerOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [lastWinner, setLastWinner] = useState<Winner | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [countdown, setCountdown] = useState(AUTO_ADVANCE_SECONDS);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const tickBufferRef = useRef<AudioBuffer | null>(null);
  const lastTickRef = useRef(0);
  const victoryRef = useRef<HTMLAudioElement | null>(null);

  // -------------------------------------------------------------------------
  // Derived wheel segments (one per ticket)
  //
  // Built incrementally rather than rebuilt-and-reshuffled on every change: existing
  // ticket slots keep their position in the array (and therefore their angular slot on
  // the wheel) across renders. Only the *delta* — new tickets from an added participant,
  // or tickets consumed by a win — touches the array. This is what keeps a segment's
  // color anchored in place instead of the whole wheel visually reshuffling right as the
  // winner dialog opens.
  // -------------------------------------------------------------------------
  const segmentsRef = useRef<Segment[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);

  useEffect(() => {
    const desired = new Map<string, { name: string; tickets: number }>();
    for (const p of participants) {
      const name = p.name.trim();
      if (!name || p.tickets < 1) continue;
      desired.set(p.id, { name, tickets: p.tickets });
    }

    // Keep existing slots (up to the now-desired count) in their current order/position.
    const kept = new Map<string, number>();
    const next: Segment[] = [];
    for (const s of segmentsRef.current) {
      const d = desired.get(s.participantId);
      if (!d) continue;
      const used = kept.get(s.participantId) ?? 0;
      if (used >= d.tickets) continue;
      kept.set(s.participantId, used + 1);
      // Refresh the name in place (same array position, so wheel placement is
      // untouched) in case the participant's name changed since this slot was created —
      // e.g. mid-typing in the participants dialog.
      next.push(s.name === d.name ? s : { ...s, name: d.name });
    }

    // Any shortfall (new participant, or ticket count increased) becomes new slots,
    // shuffled among themselves and spliced into random positions so they scatter
    // rather than cluster — without disturbing any slot that was already kept above.
    const additions: Segment[] = [];
    for (const [participantId, d] of desired) {
      const have = kept.get(participantId) ?? 0;
      for (let i = have; i < d.tickets; i++) {
        additions.push({ name: d.name, participantId });
      }
    }
    for (let i = additions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [additions[i], additions[j]] = [additions[j], additions[i]];
    }
    for (const seg of additions) {
      const idx = Math.floor(Math.random() * (next.length + 1));
      next.splice(idx, 0, seg);
    }

    segmentsRef.current = next;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the order is random and kept between changes, so it cannot be derived while rendering
    setSegments(next);
  }, [participants]);

  const totalTickets = segments.length;
  const nextPrize = prizes[0] ?? null;
  const canSpin = !isSpinning && prizes.length > 0 && totalTickets > 0;

  // One colour per participant, fixed when they are added, so a spin, a win or a
  // removal never repaints anyone. Shared by the wheel and the legend.
  const addedRef = useRef(0);
  const participantColors = useMemo(() => new Map(participants.map((p) => [p.id, p.color])), [participants]);

  // Legend rows (one per active participant), in stable add order — only needed once
  // the wheel has too many segments to print names on directly.
  const legendEntries = useMemo(() => {
    const activeIds = new Set(segments.map((s) => s.participantId));
    return participants
      .filter((p) => activeIds.has(p.id))
      .map((p) => ({
        id: p.id,
        name: p.name.trim(),
        color: participantColors.get(p.id) ?? "hsl(0 0% 50%)",
      }));
  }, [participants, segments, participantColors]);

  // -------------------------------------------------------------------------
  // Audio setup
  // -------------------------------------------------------------------------
  useEffect(() => {
    // Web Audio: decode the tick once, then fire a fresh source node per tick.
    // This allows arbitrarily rapid, fully overlapping playback with no
    // interruption — unlike a pool of <audio> elements, which drop ticks when
    // the wheel spins fast enough to retrigger a clip before it finishes.
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    let ctx: AudioContext | null = null;
    if (AC) {
      ctx = new AC();
      audioCtxRef.current = ctx;
      fetch(TICK_SRC)
        .then((res) => res.arrayBuffer())
        .then((buf) => ctx!.decodeAudioData(buf))
        .then((decoded) => {
          tickBufferRef.current = decoded;
        })
        .catch(() => {});
    }

    const victory = new Audio(VICTORY_SRC);
    victory.volume = 0.7;
    victory.preload = "auto";
    victoryRef.current = victory;

    return () => {
      void ctx?.close().catch(() => {});
      audioCtxRef.current = null;
      tickBufferRef.current = null;
      victoryRef.current = null;
    };
  }, []);

  const playTick = useCallback(() => {
    const ctx = audioCtxRef.current;
    const buffer = tickBufferRef.current;
    if (!ctx || !buffer) return;
    // Keep ticks crisp/distinct even at top speed (cap ~one every 22ms).
    const now = performance.now();
    if (now - lastTickRef.current < 22) return;
    lastTickRef.current = now;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    source.connect(gain).connect(ctx.destination);
    source.start();
  }, []);

  // -------------------------------------------------------------------------
  // Draw the wheel (only when segments change)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const size = WHEEL_SIZE;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 6;
    const n = segments.length;

    if (n === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = token("--surface");
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = token("--border");
      ctx.stroke();
      return;
    }

    const seg = (Math.PI * 2) / n;
    const fontSize = Math.max(9, Math.min(20, 420 / n));
    const maxChars = Math.max(4, Math.floor(fontSize * 1.4));

    for (let i = 0; i < n; i++) {
      const start = i * seg - Math.PI / 2;
      const end = start + seg;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();

      ctx.fillStyle = participantColors.get(segments[i].participantId) ?? "hsl(0 0% 50%)";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.stroke();

      if (n <= WHEEL_LABEL_THRESHOLD) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start + seg / 2);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = "rgba(255,255,255,0.96)";
        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = 3;
        ctx.fillText(truncate(segments[i].name, maxChars), r - 16, 0);
        ctx.restore();
      }
    }

    // Outer rim
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.strokeStyle = token("--accent");
    ctx.stroke();

    // Center hub backing (the SPIN button sits on top of this)
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = token("--background");
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = token("--accent");
    ctx.stroke();
  }, [segments, participantColors]);

  // -------------------------------------------------------------------------
  // Confetti burst
  // -------------------------------------------------------------------------
  const fireConfetti = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = CONFETTI_TOKENS.map(tokenHex);
    confetti({
      particleCount: 140,
      spread: 100,
      startVelocity: 45,
      origin: { y: 0.6 },
      zIndex: CONFETTI_Z,
      colors,
    });
    const end = Date.now() + 1300;
    const frame = () => {
      confetti({ particleCount: 5, angle: 60, spread: 60, zIndex: CONFETTI_Z, origin: { x: 0, y: 0.7 }, colors });
      confetti({ particleCount: 5, angle: 120, spread: 60, zIndex: CONFETTI_Z, origin: { x: 1, y: 0.7 }, colors });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, []);

  // -------------------------------------------------------------------------
  // Award the winner
  // -------------------------------------------------------------------------
  const handleWin = useCallback(
    (index: number) => {
      const seg = segments[index];
      const prize = prizes[0];
      if (!seg || !prize) return;

      try {
        if (victoryRef.current) {
          victoryRef.current.currentTime = 0;
          void victoryRef.current.play().catch(() => {});
        }
      } catch {
        /* ignore */
      }
      fireConfetti();

      setLastWinner({ name: seg.name, prize });
      setCountdown(AUTO_ADVANCE_SECONDS);
      setWinnerOpen(true);
      setWinners((prev) => [...prev, { name: seg.name, prize }]);
      setPrizes((prev) => prev.slice(1));
      setParticipants((prev) =>
        prev
          .map((p) =>
            p.id === seg.participantId ? { ...p, tickets: p.tickets - Math.ceil(p.tickets / 2) } : p,
          )
          .filter((p) => p.tickets > 0),
      );
    },
    [segments, prizes, fireConfetti],
  );

  // -------------------------------------------------------------------------
  // Spin
  // -------------------------------------------------------------------------
  const spin = useCallback(() => {
    if (!canSpin) return;
    const count = segments.length;

    // Unlock/resume Web Audio within the user gesture so ticks can play.
    if (audioCtxRef.current?.state === "suspended") {
      void audioCtxRef.current.resume().catch(() => {});
    }

    setIsSpinning(true);

    const start = rotationRef.current;
    const extraTurns = 6 + Math.floor(cryptoRandom() * 4); // 6–9 full turns
    const target = start + extraTurns * 360 + cryptoRandom() * 360;
    const startTime = performance.now();
    let lastIndex = indexAtRotation(start, count);

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / SPIN_DURATION_MS);
      const current = start + (target - start) * easeOutQuart(t);
      rotationRef.current = current;
      if (wheelRef.current) {
        wheelRef.current.style.transform = `rotate(${current}deg)`;
      }
      const idx = indexAtRotation(current, count);
      if (idx !== lastIndex) {
        playTick();
        lastIndex = idx;
      }
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        setRotation(current);
        setIsSpinning(false);
        handleWin(indexAtRotation(current, count));
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [canSpin, segments, playTick, handleWin]);

  // Cancel any in-flight animation on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // What happens when the winner dialog auto-advances (or is skipped): close it
  // and either spin again, or — if every prize is gone — reveal the full list.
  // Stored in a ref so the countdown effect always calls the latest closure.
  const advanceRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    advanceRef.current = () => {
      setWinnerOpen(false);
      if (prizes.length > 0) {
        spin();
      } else {
        setSummaryOpen(true);
      }
    };
  });

  // While the winner dialog is open, count down then auto-advance.
  useEffect(() => {
    if (!winnerOpen) return;
    const interval = setInterval(() => {
      setCountdown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    const timeout = setTimeout(() => advanceRef.current(), AUTO_ADVANCE_SECONDS * 1000);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [winnerOpen]);

  // -------------------------------------------------------------------------
  // Participant / prize editing
  // -------------------------------------------------------------------------
  const addParticipant = () => {
    // The golden angle keeps neighbours apart however many people there are.
    const hue = (addedRef.current++ * 137.508) % 360;
    setParticipants((prev) => [...prev, { id: crypto.randomUUID(), name: "", tickets: 1, color: `hsl(${hue} 68% 52%)` }]);
  };
  const updateParticipantName = (id: string, name: string) =>
    setParticipants((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
  const updateParticipantTickets = (id: string, value: number) => {
    const tickets = Number.isNaN(value) ? 1 : Math.max(1, Math.floor(value));
    setParticipants((prev) => prev.map((p) => (p.id === id ? { ...p, tickets } : p)));
  };
  const removeParticipant = (id: string) =>
    setParticipants((prev) => prev.filter((p) => p.id !== id));

  const addPrize = () => setPrizes((prev) => [...prev, ""]);
  const updatePrize = (index: number, value: string) =>
    setPrizes((prev) => prev.map((p, i) => (i === index ? value : p)));
  const removePrize = (index: number) => setPrizes((prev) => prev.filter((_, i) => i !== index));
  const movePrize = (index: number, dir: -1 | 1) =>
    setPrizes((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const closeParticipants = (open: boolean) => {
    setParticipantsOpen(open);
    if (!open) {
      setParticipants((prev) => prev.filter((p) => p.name.trim() !== "" && p.tickets >= 1));
    }
  };
  const closePrizes = (open: boolean) => {
    setPrizesOpen(open);
    if (!open) {
      setPrizes((prev) => prev.map((p) => p.trim()).filter((p) => p !== ""));
    }
  };

  // When the winner dialog closes and prizes are gone, reveal the summary
  const onWinnerOpenChange = (open: boolean) => {
    setWinnerOpen(open);
    if (!open && prizes.length === 0 && winners.length > 0) {
      setSummaryOpen(true);
    }
  };

  const resetAll = () => {
    if (isSpinning) return;
    setConfirmReset(false);
    setParticipants([]);
    setPrizes(DEFAULT_PRIZES);
    setWinners([]);
    setLastWinner(null);
    setWinnerOpen(false);
    setSummaryOpen(false);
    rotationRef.current = 0;
    setRotation(0);
    addedRef.current = 0;
    toast.success("Raffle reset");
  };

  const spinHint = isSpinning
    ? "Spinning…"
    : totalTickets === 0
      ? "Add participants to begin"
      : prizes.length === 0
        ? winners.length > 0
          ? "All prizes awarded"
          : "Add prizes to begin"
        : "Ready to spin";

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <div className="min-h-dvh overflow-x-hidden bg-background text-foreground">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-6 sm:px-6">
        <header className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold text-balance">Chatter Champions Raffle</h1>
          <Button variant="ghost" onPress={() => setConfirmReset(true)} isDisabled={isSpinning}>
            <RotateCcw className="size-4" aria-hidden />
            Reset
          </Button>
        </header>

        <div className="flex flex-1 flex-col items-center gap-10 lg:flex-row lg:justify-center">
          <div className="flex flex-col items-center gap-6">
            <div
              className="relative"
              style={{ width: WHEEL_SIZE, height: WHEEL_SIZE, maxWidth: "86vw", maxHeight: "86vw" }}
            >
              {/* The fixed pointer the winning segment stops under. */}
              <svg viewBox="0 0 36 30" className="absolute -top-2 left-1/2 z-20 w-9 -translate-x-1/2 text-accent" aria-hidden>
                <path d="M0 0h36L18 30z" fill="currentColor" />
              </svg>

              <div
                ref={wheelRef}
                className="absolute inset-0"
                style={{ transform: `rotate(${rotation}deg)`, willChange: "transform" }}
              >
                <canvas ref={canvasRef} className="block size-full" />
              </div>

              <Button
                size="lg"
                onPress={spin}
                isDisabled={!canSpin}
                className="absolute top-1/2 left-1/2 z-10 aspect-square h-auto w-[22%] -translate-1/2 rounded-full p-0 text-base font-semibold"
              >
                {isSpinning ? "…" : "Spin"}
              </Button>
            </div>

            <p className="text-sm text-muted" role="status">{spinHint}</p>
          </div>

          <aside className="flex w-full max-w-sm flex-col gap-4">
            <Card>
              <dl className="grid grid-cols-2 gap-4">
                <Stat icon={<Users className="size-4" aria-hidden />} label="Participants" value={participants.filter((p) => p.name.trim() && p.tickets >= 1).length} />
                <Stat icon={<Ticket className="size-4" aria-hidden />} label="Tickets" value={totalTickets} />
              </dl>
            </Card>

            <Card>
              <Card.Header>
                <h2 className="text-sm text-muted">Next prize</h2>
                <p className="truncate text-2xl font-semibold">{nextPrize || <span className="text-muted">No prizes yet</span>}</p>
                <p className="text-sm text-muted">{prizes.length} prize{prizes.length === 1 ? "" : "s"} remaining</p>
              </Card.Header>
              {/* Clipped, not scrollable: the rest shift into view as prizes are won. */}
              {prizes.length > 0 && (
                <ol className="max-h-40 space-y-1 overflow-hidden">
                  {prizes.map((prize, i) => (
                    <li key={`${prize}-${i}`} className={`flex items-center gap-2 py-1 text-sm ${i === 0 ? "font-medium" : "text-muted"}`}>
                      <Chip size="sm" color={i === 0 ? "accent" : "default"} variant={i === 0 ? "soft" : "secondary"} className="tabular-nums">{i + 1}</Chip>
                      <span className="truncate">{prize}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            {/* Only once the wheel has too many segments to carry the names itself. */}
            {legendEntries.length > 0 && segments.length > WHEEL_LABEL_THRESHOLD && (
              <Card>
                <h2 className="text-sm font-medium">Colours on the wheel</h2>
                <ScrollShadow className="max-h-40">
                  <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {legendEntries.map((entry) => (
                      <li key={entry.id} className="flex min-w-0 items-center gap-1.5 text-xs">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: entry.color }} aria-hidden />
                        <span className="truncate">{entry.name}</span>
                      </li>
                    ))}
                  </ul>
                </ScrollShadow>
              </Card>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" fullWidth onPress={() => setParticipantsOpen(true)} isDisabled={isSpinning}>
                <Users className="size-4" aria-hidden /> Participants
              </Button>
              <Button variant="secondary" fullWidth onPress={() => setPrizesOpen(true)} isDisabled={isSpinning}>
                <Gift className="size-4" aria-hidden /> Prizes
              </Button>
            </div>
            <Button variant="outline" fullWidth onPress={() => setSummaryOpen(true)} isDisabled={winners.length === 0}>
              <Trophy className="size-4" aria-hidden />
              Show winners{winners.length > 0 ? ` (${winners.length})` : ""}
            </Button>
          </aside>
        </div>
      </div>

      <RaffleDialog
        open={participantsOpen}
        onOpenChange={closeParticipants}
        title="Participants"
        description="Each person appears on the wheel once per ticket they hold."
        footer={
          <>
            <Button variant="secondary" className="mr-auto" onPress={addParticipant}><Plus className="size-4" aria-hidden /> Add participant</Button>
            <Button onPress={() => closeParticipants(false)}>Done</Button>
          </>
        }
      >
        {participants.length === 0 && <p className="py-6 text-center text-sm text-muted">No participants yet. Add the first one below.</p>}
        {participants.map((p, i) => (
          <div key={p.id} className="flex items-center gap-2">
            <TextField variant="secondary" aria-label={`Name of participant ${i + 1}`} value={p.name} onChange={(name) => updateParticipantName(p.id, name)} className="min-w-0 flex-1">
              <Input placeholder="Name" />
            </TextField>
            <NumberField variant="secondary" aria-label={`Tickets for ${p.name || `participant ${i + 1}`}`} minValue={1} value={p.tickets} onChange={(value) => updateParticipantTickets(p.id, value)} className="w-32 shrink-0">
              <NumberField.Group>
                <NumberField.DecrementButton />
                <NumberField.Input className="text-center" />
                <NumberField.IncrementButton />
              </NumberField.Group>
            </NumberField>
            <Button isIconOnly size="sm" variant="ghost" aria-label={`Remove ${p.name || `participant ${i + 1}`}`} onPress={() => removeParticipant(p.id)}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
      </RaffleDialog>

      <RaffleDialog
        open={prizesOpen}
        onOpenChange={closePrizes}
        title="Prizes"
        description="Awarded top to bottom: the first prize goes to the next winner."
        footer={
          <>
            <Button variant="secondary" className="mr-auto" onPress={addPrize}><Plus className="size-4" aria-hidden /> Add prize</Button>
            <Button onPress={() => closePrizes(false)}>Done</Button>
          </>
        }
      >
        {prizes.length === 0 && <p className="py-6 text-center text-sm text-muted">No prizes yet. Add the first one below.</p>}
        {prizes.map((prize, i) => (
          <div key={i} className="flex items-center gap-2">
            <Chip size="sm" className="shrink-0 tabular-nums">{i + 1}</Chip>
            <TextField variant="secondary" aria-label={`Prize ${i + 1}`} value={prize} onChange={(value) => updatePrize(i, value)} className="min-w-0 flex-1">
              <Input placeholder={`Prize ${i + 1}`} />
            </TextField>
            <div className="flex flex-col">
              <MoveButton label={`Move prize ${i + 1} up`} isDisabled={i === 0} onPress={() => movePrize(i, -1)}><ChevronUp className="size-4" aria-hidden /></MoveButton>
              <MoveButton label={`Move prize ${i + 1} down`} isDisabled={i === prizes.length - 1} onPress={() => movePrize(i, 1)}><ChevronDown className="size-4" aria-hidden /></MoveButton>
            </div>
            <Button isIconOnly size="sm" variant="ghost" aria-label={`Remove prize ${i + 1}`} onPress={() => removePrize(i)}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
      </RaffleDialog>

      <Modal.Backdrop isOpen={winnerOpen} onOpenChange={onWinnerOpenChange} variant="blur">
        <Modal.Container>
          <Modal.Dialog className="w-md max-w-full">
            <Modal.Body className="flex flex-col items-center gap-3 pt-2 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <Trophy className="size-8" aria-hidden />
              </span>
              <Modal.Heading className="text-sm text-muted">Winner</Modal.Heading>
              <p className="text-3xl font-semibold [overflow-wrap:anywhere]">{lastWinner?.name}</p>
              <Chip size="lg" variant="soft" color="success">Wins {lastWinner?.prize}</Chip>
            </Modal.Body>
            <Modal.Footer>
              <Button fullWidth onPress={() => advanceRef.current()}>
                <span className="tabular-nums">
                  {prizes.length > 0 ? "Next spin" : "Show all winners"} in {countdown}s
                </span>
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      <RaffleDialog
        open={summaryOpen}
        onOpenChange={setSummaryOpen}
        title="Winners"
        description={`${winners.length} prize${winners.length === 1 ? "" : "s"} awarded${prizes.length === 0 ? ", none left" : ""}.`}
      >
        <ol className="divide-y divide-separator">
          {winners.map((w, i) => (
            <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
              <Chip size="sm" variant="soft" color="accent" className="shrink-0 tabular-nums">{i + 1}</Chip>
              <span className="min-w-0 flex-1 truncate font-medium">{w.name}</span>
              <span className="max-w-[50%] truncate text-muted">{w.prize}</span>
            </li>
          ))}
        </ol>
      </RaffleDialog>

      {/* Nothing here is saved anywhere, so a reset cannot be taken back. */}
      <ConfirmDialog
        open={confirmReset}
        title="Reset the raffle?"
        body="This removes every participant and winner and puts the default prizes back. It cannot be undone."
        cancelLabel="Cancel"
        confirmLabel="Reset"
        onCancel={() => setConfirmReset(false)}
        onConfirm={resetAll}
      />
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-sm text-muted">{icon}{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function MoveButton({ label, isDisabled, onPress, children }: { label: string; isDisabled: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <RowButton
      aria-label={label}
      isDisabled={isDisabled}
      onPress={onPress}
      className="flex h-6 w-7 items-center justify-center rounded-md text-muted outline-none hover:text-foreground disabled:opacity-40 data-[focus-visible]:status-focused"
    >
      {children}
    </RowButton>
  );
}

function RaffleDialog({ open, onOpenChange, title, description, footer, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container scroll="inside">
        <Modal.Dialog className="w-lg max-w-full">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>{title}</Modal.Heading>
            <p className="text-sm text-muted">{description}</p>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-2">{children}</Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AdugoBoard } from "@/components/AdugoBoard";
import { GameStatus } from "@/components/GameStatus";
import {
  applyMove,
  initialState,
  type GameState,
  type Move,
} from "@/lib/game/adugo";

export const Route = createFileRoute("/jogar")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Jogar local · Tupan, Papagaio, Canindé" },
      { property: "og:title", content: "Jogar local · Tupan, Papagaio, Canindé" },
      { property: "og:description", content: "Jogue Adugo com um amigo no mesmo dispositivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "description",
        content: "Jogue Tupan, Papagaio, Canindé com um amigo no mesmo dispositivo.",
      },
    ],
  }),
  component: LocalGame,
});

function LocalGame() {
  const [state, setState] = useState<GameState>(() => initialState());
  const [selected, setSelected] = useState<number | null>(null);

  const play = (move: Move) => {
    setState((s) => applyMove(s, move));
    setSelected(null);
  };

  const reset = () => {
    setState(initialState());
    setSelected(null);
  };

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-4 py-6">
        <Link to="/" className="flex items-center gap-2 font-display text-xl font-semibold">
          <span className="text-2xl">🦜</span>
          <span>
            Tupan<span className="text-accent">.</span>
          </span>
        </Link>
        <span className="text-xs uppercase tracking-widest text-muted-foreground">
          Partida local
        </span>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-16">
        <div className="mb-4">
          <GameStatus state={state} />
        </div>

        <AdugoBoard
          state={state}
          selected={selected}
          onSelect={setSelected}
          onMove={play}
          canPlay={!state.winner}
        />

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={reset}
            className="rounded-xl bg-primary px-5 py-2.5 font-semibold text-primary-foreground transition hover:opacity-90"
          >
            Nova partida
          </button>
          <Link
            to="/"
            className="rounded-xl border border-border px-5 py-2.5 font-semibold hover:bg-card"
          >
            Voltar
          </Link>
        </div>
      </main>
    </div>
  );
}

import type { GameState, Side } from "@/lib/game/adugo";

interface Props {
  state: GameState;
  perspective?: Side | "both";
  playerNames?: { onca: string; cachorros: string };
}

export function GameStatus({ state, perspective = "both", playerNames }: Props) {
  const oncaName = playerNames?.onca ?? "Papagaio-Canindé";
  const cachorrosName = playerNames?.cachorros ?? "Macacos";

  let statusText: string;
  let accent: "onca" | "cachorros" | "end" = state.turn === "onca" ? "onca" : "cachorros";

  if (state.winner) {
    accent = "end";
    if (state.winner === "onca") {
      statusText = `🦜 ${oncaName} venceu — o papagaio-canindé escapou!`;
    } else {
      statusText = `🐒 ${cachorrosName} venceram — o papagaio-canindé foi encurralado!`;
    }
  } else if (state.chainFrom !== null) {
    statusText = "Cadeia de captura! Continue jogando.";
  } else if (perspective === "both") {
    statusText =
      state.turn === "onca"
        ? `Vez de ${oncaName} (papagaio-canindé)`
        : `Vez de ${cachorrosName} (macacos)`;
  } else if (perspective === state.turn) {
    statusText = "Sua vez";
  } else {
    statusText = "Aguardando o oponente...";
  }

  return (
    <div className="rounded-xl sm:rounded-2xl border border-border bg-card/60 px-3 py-2.5 sm:p-4 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span
            className={`inline-block h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0 rounded-full ${
              accent === "end"
                ? "bg-accent"
                : accent === "onca"
                  ? "bg-[color:var(--piece-onca)]"
                  : "bg-[color:var(--piece-cachorro)] ring-1 ring-border"
            } ${state.winner ? "" : "animate-pulse"}`}
          />
          <span className="text-xs sm:text-base font-medium leading-snug">{statusText}</span>
        </div>
        <div className="shrink-0 text-right text-xs sm:text-sm text-muted-foreground">
          <div>
            Capturados: <span className="font-semibold text-foreground">{state.captured}/5</span>
          </div>
        </div>
      </div>
    </div>
  );
}

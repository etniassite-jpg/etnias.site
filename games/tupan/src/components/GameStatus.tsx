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
    <div className="rounded-2xl border border-border bg-card/60 p-4 backdrop-blur">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span
            className={`inline-block h-3 w-3 rounded-full ${
              accent === "end"
                ? "bg-accent"
                : accent === "onca"
                  ? "bg-[color:var(--piece-onca)]"
                  : "bg-[color:var(--piece-cachorro)] ring-1 ring-border"
            } ${state.winner ? "" : "animate-pulse"}`}
          />
          <span className="font-medium">{statusText}</span>
        </div>
        <div className="text-right text-sm text-muted-foreground">
          <div>
            Capturados: <span className="font-semibold text-foreground">{state.captured}/5</span>
          </div>
        </div>
      </div>
    </div>
  );
}

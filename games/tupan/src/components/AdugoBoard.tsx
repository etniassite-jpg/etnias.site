import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Box, Grid2X2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NODE_POS, type GameState, type Move, movesFrom } from "@/lib/game/adugo";

const BoardScene = lazy(() => import("./board/BoardScene"));

interface Props {
  state: GameState;
  selected: number | null;
  onSelect: (idx: number) => void;
  onMove: (move: Move) => void;
  canPlay: boolean;
  mySide?: "onca" | "cachorros" | "both";
}

export function AdugoBoard({ state, selected, onSelect, onMove, canPlay, mySide = "both" }: Props) {
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState(false);
  const [overhead, setOverhead] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const legalMoves = useMemo(() => canPlay && selected !== null ? movesFrom(state, selected) : [], [state, selected, canPlay]);
  const legalTargets = new Map(legalMoves.map(move => [move.to, move]));
  const handleClick = (index: number) => {
    if (!canPlay) return;
    const target = legalTargets.get(index);
    if (target) { onMove(target); return; }
    const piece = state.board[index];
    if (!piece) return;
    if (state.chainFrom !== null && index !== state.chainFrom) return;
    if (state.turn === "onca" && piece !== "O") return;
    if (state.turn === "cachorros" && piece !== "C") return;
    if (mySide === "onca" && piece !== "O") return;
    if (mySide === "cachorros" && piece !== "C") return;
    onSelect(index);
  };
  return (
    <section className="relative mx-auto w-full max-w-[600px]" aria-label="Tabuleiro do Papagaio-Canindé e Macacos">
      <div className="absolute right-0 top-0 z-10 flex gap-1">
        <Button variant="ghost" size="icon" aria-label="Vista em perspectiva" title="Vista em perspectiva" aria-pressed={!overhead} onClick={() => setOverhead(false)} className={!overhead ? "bg-accent/15 text-accent" : "text-muted-foreground"}><Box /></Button>
        <Button variant="ghost" size="icon" aria-label="Vista de cima" title="Vista de cima" aria-pressed={overhead} onClick={() => setOverhead(true)} className={overhead ? "bg-accent/15 text-accent" : "text-muted-foreground"}><Grid2X2 /></Button>
      </div>
      <div className="board-scene" data-scene-ready={ready ? "true" : undefined}>
        {!ready && <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground" role="status">Preparando tabuleiro…</div>}
        {mounted && <Suspense fallback={null}><BoardScene board={state.board} selected={selected} targets={[...legalTargets.keys()]} lastMove={state.lastMove} canPlay={canPlay} overhead={overhead} onNode={handleClick} onReady={() => setReady(true)} /></Suspense>}
      </div>
      <div className="sr-only focus-within:not-sr-only focus-within:relative focus-within:grid focus-within:grid-cols-5 focus-within:gap-1" role="group" aria-label="Casas do tabuleiro">
        {NODE_POS.map((_, index) => <Button key={index} variant="outline" size="sm" disabled={!canPlay} aria-pressed={selected === index} aria-label={`Casa ${index + 1}: ${state.board[index] === "O" ? "papagaio-canindé" : state.board[index] === "C" ? "macaco" : "vazia"}${legalTargets.has(index) ? ", movimento disponível" : ""}`} onClick={() => handleClick(index)}>{index + 1}</Button>)}
      </div>
    </section>
  );
}

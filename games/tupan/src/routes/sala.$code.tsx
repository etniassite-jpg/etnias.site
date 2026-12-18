import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdugoBoard } from "@/components/AdugoBoard";
import { GameStatus } from "@/components/GameStatus";
import {
  applyMove,
  initialState,
  type GameState,
  type Move,
  type Side,
} from "@/lib/game/adugo";
import { getOrCreatePlayerId } from "@/lib/player-id";
import { toast } from "sonner";

interface RoomRow {
  code: string;
  host_id: string;
  host_name: string;
  host_side: Side;
  guest_id: string | null;
  guest_name: string | null;
  state: GameState;
  status: "waiting" | "playing" | "finished" | "abandoned";
  winner: Side | null;
}

export const Route = createFileRoute("/sala/$code")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sala · Tupan, Papagaio, Canindé" },
      { property: "og:title", content: "Sala · Tupan, Papagaio, Canindé" },
      { property: "og:description", content: "Sala privada de partida de Tupan, Papagaio, Canindé." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "description", content: "Sala privada de partida de Tupan, Papagaio, Canindé." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RoomPage,
});

function RoomPage() {
  const { code } = useParams({ from: "/sala/$code" });
  const [room, setRoom] = useState<RoomRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [playerId, setPlayerId] = useState<string>("");
  const [connected, setConnected] = useState<boolean>(false);

  useEffect(() => {
    setPlayerId(getOrCreatePlayerId());
  }, []);

  // Carregar sala inicialmente
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
        if (cancelled) return;
        if (!res.ok) {
          toast.error("Sala não encontrada.");
          setLoading(false);
          return;
        }
        const data = (await res.json()) as RoomRow;
        if (cancelled) return;
        setRoom(data);
      } catch {
        if (!cancelled) toast.error("Sala não encontrada.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Entrar como guest (se ainda não entrou e não é o host)
  useEffect(() => {
    if (!room || !playerId) return;
    if (room.host_id === playerId) return;
    if (room.guest_id === playerId) return;
    if (room.guest_id) return; // já tem alguém, é espectador
    const pendingName =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("onca:pending-name") ?? "Convidado"
        : "Convidado";
    (async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            guest_id: playerId,
            guest_name: pendingName,
            status: "playing",
            onlyIfNoGuest: true,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as RoomRow;
          setRoom(data);
        }
      } catch {
        // Ignora erro transitório ao entrar
      }
    })();
  }, [room, playerId, code]);

  // Tempo real: subscrever mudanças na sala via SSE
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource(`/api/rooms/${encodeURIComponent(code)}/stream`);
    source.onopen = () => setConnected(true);
    source.onmessage = (event) => {
      try {
        const updated = JSON.parse(event.data) as RoomRow;
        setRoom(updated);
      } catch {
        // Ignora mensagens inválidas
      }
    };
    source.onerror = () => setConnected(false);
    return () => {
      source.close();
      setConnected(false);
    };
  }, [code]);

  const mySide: Side | "spectator" = useMemo(() => {
    if (!room || !playerId) return "spectator";
    if (room.host_id === playerId) return room.host_side;
    if (room.guest_id === playerId) {
      return room.host_side === "onca" ? "cachorros" : "onca";
    }
    return "spectator";
  }, [room, playerId]);

  const oncaName =
    room?.host_side === "onca" ? room?.host_name ?? "Papagaio-Canindé" : room?.guest_name ?? "Papagaio-Canindé";
  const cachorrosName =
    room?.host_side === "cachorros"
      ? room?.host_name ?? "Macacos"
      : room?.guest_name ?? "Macacos";

  const canPlay =
    !!room &&
    room.status === "playing" &&
    !room.winner &&
    mySide !== "spectator" &&
    room.state.turn === mySide;

  const play = useCallback(
    async (move: Move) => {
      if (!room || !canPlay) return;
      const next = applyMove(room.state, move);
      // Otimista
      setRoom({
        ...room,
        state: next,
        winner: next.winner,
        status: next.winner ? "finished" : "playing",
      });
      setSelected(null);
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          state: next,
          winner: next.winner,
          status: next.winner ? "finished" : "playing",
        }),
      });
      if (!res.ok) {
        toast.error("Erro ao sincronizar jogada.");
      }
    },
    [room, canPlay, code],
  );

  const restart = async () => {
    if (!room) return;
    const fresh = initialState();
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: fresh, winner: null, status: "playing" }),
    });
    if (!res.ok) toast.error("Não foi possível reiniciar a partida.");
    else setSelected(null);
  };

  const copyLink = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado!");
    } catch {
      toast.error("Não foi possível copiar. Copie manualmente.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Carregando sala...
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-3xl font-semibold">Sala não encontrada</h1>
        <p className="text-muted-foreground">O código pode ter expirado ou está errado.</p>
        <Link to="/" className="rounded-xl bg-primary px-5 py-2.5 font-semibold text-primary-foreground">
          Voltar
        </Link>
      </div>
    );
  }

  const waitingForGuest = room.status === "waiting" && !room.guest_id;

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-4 py-6">
        <Link to="/" className="flex items-center gap-2 font-display text-xl font-semibold">
          <span className="text-2xl">🦜</span>
          <span>
            Tupan<span className="text-accent">.</span>
          </span>
        </Link>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className={`h-2 w-2 rounded-full ${connected ? "bg-accent" : "bg-destructive"}`} />
          {connected ? "Conectado" : "Reconectando..."}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-16">
        {/* Info da sala */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card/60 p-4 backdrop-blur">
          <div>
            <div className="text-xs uppercase tracking-widest text-muted-foreground">
              Código da sala
            </div>
            <div className="font-mono text-2xl font-semibold tracking-widest">{room.code}</div>
          </div>
          <div className="text-right text-sm">
            <div className="flex items-center gap-2">
              <span className="text-lg">🦜</span>
              <span>{oncaName}</span>
              {mySide === "onca" && (
                <span className="rounded-full bg-primary/20 px-2 py-0.5 text-xs text-primary">
                  você
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-lg">🐒</span>
              <span>{cachorrosName || "aguardando..."}</span>
              {mySide === "cachorros" && (
                <span className="rounded-full bg-primary/20 px-2 py-0.5 text-xs text-primary">
                  você
                </span>
              )}
            </div>
          </div>
        </div>

        {waitingForGuest && (
          <div className="mb-4 rounded-2xl border border-accent/40 bg-accent/10 p-4">
            <p className="font-medium">Aguardando o outro jogador entrar...</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Compartilhe este link ou peça para digitar o código{" "}
              <span className="font-mono font-semibold text-foreground">{room.code}</span> na
              tela inicial.
            </p>
            <button
              onClick={copyLink}
              className="mt-3 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:opacity-90"
            >
              Copiar link
            </button>
          </div>
        )}

        <div className="mb-4">
          <GameStatus
            state={room.state}
            perspective={mySide === "spectator" ? "both" : mySide}
            playerNames={{ onca: oncaName, cachorros: cachorrosName || "Macacos" }}
          />
        </div>

        <AdugoBoard
          state={room.state}
          selected={selected}
          onSelect={setSelected}
          onMove={play}
          canPlay={canPlay}
          mySide={mySide === "spectator" ? "both" : mySide}
        />

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {room.winner && (
            <button
              onClick={restart}
              className="rounded-xl bg-primary px-5 py-2.5 font-semibold text-primary-foreground hover:opacity-90"
            >
              Nova partida
            </button>
          )}
          <button
            onClick={copyLink}
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold hover:bg-card"
          >
            Compartilhar sala
          </button>
          <Link
            to="/"
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold hover:bg-card"
          >
            Sair
          </Link>
        </div>

        {mySide === "spectator" && !waitingForGuest && (
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Você está assistindo esta partida.
          </p>
        )}
      </main>
    </div>
  );
}

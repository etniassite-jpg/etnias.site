import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  host_user_id?: string | null;
  host_avatar?: string | null;
  host_side: Side;
  guest_id: string | null;
  guest_name: string | null;
  guest_user_id?: string | null;
  guest_avatar?: string | null;
  state: GameState;
  status: "waiting" | "playing" | "finished" | "abandoned";
  winner: Side | null;
  forfeit_by?: Side | null;
  start_announced?: boolean;
  result_announced?: boolean;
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
  const [joinName, setJoinName] = useState<string>("");
  const [joiningRoom, setJoiningRoom] = useState<boolean>(false);
  const [spectatingOnly, setSpectatingOnly] = useState<boolean>(false);
  const [confirmForfeit, setConfirmForfeit] = useState<boolean>(false);
  const [forfeiting, setForfeiting] = useState<boolean>(false);

  useEffect(() => {
    setPlayerId(getOrCreatePlayerId());
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get("name")?.trim();
      const fromUid = params.get("uid")?.trim();
      const fromAvatar = params.get("avatar")?.trim();
      if (fromUid) window.localStorage.setItem("tupan:player-uid", fromUid);
      if (fromAvatar) window.localStorage.setItem("tupan:player-avatar", fromAvatar);
      const fromSession = window.sessionStorage.getItem("onca:pending-name")?.trim();
      const fromStorage = window.localStorage.getItem("tupan:player-name")?.trim();
      setJoinName((fromQuery || fromSession || fromStorage || "").slice(0, 24));
    }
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

  // Persistir sala ativa enquanto não terminar
  useEffect(() => {
    if (typeof window === "undefined" || !room) return;
    if (room.status === "finished" || room.winner) {
      window.localStorage.removeItem("tupan:active-room");
    } else if (playerId && (room.host_id === playerId || room.guest_id === playerId)) {
      window.localStorage.setItem("tupan:active-room", room.code);
    }
  }, [room, playerId]);

  const joinAsGuest = async () => {
    if (!room || !playerId || joiningRoom) return;
    const finalName = joinName.trim() || "Convidado";
    if (typeof window !== "undefined") {
      window.localStorage.setItem("tupan:player-name", finalName);
    }
    setJoiningRoom(true);
    try {
      const uid = typeof window !== "undefined" ? window.localStorage.getItem("tupan:player-uid") : null;
      const avatar = typeof window !== "undefined" ? window.localStorage.getItem("tupan:player-avatar") : null;
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          guest_id: playerId,
          guest_name: finalName,
          guest_user_id: uid || null,
          guest_avatar: avatar || null,
          status: "playing",
          onlyIfNoGuest: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as RoomRow;
        setRoom(data);
        toast.success("Você entrou na partida!");
      } else {
        toast.error("Não foi possível entrar na sala.");
      }
    } catch {
      toast.error("Erro de conexão ao entrar.");
    } finally {
      setJoiningRoom(false);
    }
  };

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

  const prevSnapshotRef = useRef<{
    moveKey: string;
    status: string;
    turn: Side;
  } | null>(null);

  const playTurnChime = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [523.25, 659.25].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.24);
      });
      setTimeout(() => ctx.close().catch(() => {}), 700);
    } catch {
      // Ignora restrição de áudio automático
    }
  }, []);

  // Notificação de movimento do oponente / sua vez + sincronização com o Etnias
  useEffect(() => {
    if (typeof window === "undefined" || !room) return;
    const moveKey = room.state.lastMove
      ? `${room.state.lastMove.from}-${room.state.lastMove.to}-${room.state.captured}-${room.state.turn}`
      : `start-${room.state.turn}`;
    const opponentName = mySide === "onca" ? cachorrosName || "Macacos" : oncaName;

    if (mySide !== "spectator" && window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: "etnias:tupan-watch",
          code: room.code,
          mySide,
          opponentName,
          status: room.status,
          turn: room.state.turn,
          moveKey,
        },
        "*",
      );
    }

    const prev = prevSnapshotRef.current;
    prevSnapshotRef.current = { moveKey, status: room.status, turn: room.state.turn };

    if (typeof document !== "undefined") {
      document.title =
        room.status === "playing" && !room.winner && mySide !== "spectator" && room.state.turn === mySide
          ? `🔔 Sua vez! · Sala #${room.code}`
          : "Sala · Tupan, Papagaio, Canindé";
    }

    if (!prev || mySide === "spectator" || room.winner || room.status !== "playing") return;

    const justStarted = prev.status === "waiting" && room.status === "playing";
    const opponentMoved = prev.moveKey !== moveKey && room.state.turn === mySide;

    if (room.state.turn === mySide && (opponentMoved || justStarted)) {
      const msg = justStarted
        ? `🎮 ${opponentName} entrou na partida! É a sua vez na sala #${room.code}.`
        : `🎯 ${opponentName} fez um movimento — é a sua vez!`;
      toast.info(msg);
      playTurnChime();
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          {
            type: "etnias:tupan-turn",
            code: room.code,
            opponentName,
            mySide,
            message: msg,
          },
          "*",
        );
      } else if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
        new Notification("Tupan, Papagaio, Canindé", {
          body: msg,
          icon: "/favicon.png?v=2",
        });
      }
    }
  }, [room, mySide, oncaName, cachorrosName, playTurnChime]);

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
      body: JSON.stringify({
        state: fresh,
        winner: null,
        forfeit_by: null,
        result_announced: false,
        status: "playing",
      }),
    });
    if (!res.ok) toast.error("Não foi possível reiniciar a partida.");
    else {
      setSelected(null);
      setConfirmForfeit(false);
    }
  };

  const forfeitMatch = async () => {
    if (!room || mySide === "spectator" || forfeiting) return;
    setForfeiting(true);
    const opponentSide: Side = mySide === "onca" ? "cachorros" : "onca";
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          winner: opponentSide,
          forfeit_by: mySide,
          status: "finished",
          state: { ...room.state, winner: opponentSide },
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as RoomRow;
        setRoom(updated);
        setConfirmForfeit(false);
        toast.info("Você desistiu da partida.");
      } else {
        toast.error("Não foi possível registrar a desistência.");
      }
    } catch {
      toast.error("Erro de conexão ao desistir.");
    } finally {
      setForfeiting(false);
    }
  };

  // Anunciar início da partida x1 no feed do Etnias pelo perfil do Papagaio-Canindé
  useEffect(() => {
    if (typeof window === "undefined" || !room || room.status !== "playing" || !room.guest_id || room.start_announced) return;
    if (mySide === "spectator") return;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: "etnias:tupan-started",
          code: room.code,
          hostName: room.host_name,
          guestName: room.guest_name || "Convidado",
          hostSide: room.host_side,
          hostUserId: room.host_user_id ?? null,
          guestUserId: room.guest_user_id ?? null,
          hostAvatar: room.host_avatar ?? null,
          guestAvatar: room.guest_avatar ?? null,
        },
        "*",
      );
    }
    fetch(`/api/rooms/${encodeURIComponent(code)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ start_announced: true }),
    }).catch(() => {});
  }, [room, mySide, code]);

  // Publicar resultado automaticamente no feed do Etnias ao finalizar
  useEffect(() => {
    if (typeof window === "undefined" || !room || !room.winner || room.result_announced) return;
    if (mySide === "spectator") return;
    const winnerName = room.winner === "onca" ? oncaName : cachorrosName || "Macacos";
    const loserName = room.winner === "onca" ? cachorrosName || "Macacos" : oncaName;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: "etnias:tupan-result",
          code: room.code,
          winnerSide: room.winner,
          winnerName,
          loserName,
          hostName: room.host_name,
          guestName: room.guest_name || "Macacos",
          hostSide: room.host_side,
          hostUserId: room.host_user_id ?? null,
          guestUserId: room.guest_user_id ?? null,
          hostAvatar: room.host_avatar ?? null,
          guestAvatar: room.guest_avatar ?? null,
          forfeitBy: room.forfeit_by ?? null,
          captured: room.state.captured,
        },
        "*",
      );
    }
    fetch(`/api/rooms/${encodeURIComponent(code)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ result_announced: true }),
    }).catch(() => {});
  }, [room, mySide, oncaName, cachorrosName, code]);

  const shareInEtnias = (mode: "feed" | "dm" | "copy") => {
    if (!room || typeof window === "undefined") return;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: "etnias:tupan-share",
          mode,
          code: room.code,
          hostName: room.host_name,
          side: room.host_side,
        },
        "*",
      );
      if (mode === "copy") {
        toast.success("Convite copiado para compartilhar!");
      }
      return;
    }
    copyLink();
  };

  const copyLink = async () => {
    if (!room || typeof window === "undefined") return;
    if (window.parent && window.parent !== window) {
      shareInEtnias("copy");
      return;
    }
    const url = window.location.href;
    const sideTxt = room.host_side === "onca" ? "Papagaio-Canindé 🦜" : "Macacos 🐒";
    const inviteMsg = `🦜 Convite para jogar Tupan, Papagaio, Canindé x1!\n${room.host_name} está te esperando na sala #${room.code} (${sideTxt}).\nEntre direto na partida: ${url}`;
    try {
      await navigator.clipboard.writeText(inviteMsg);
      toast.success("Mensagem de convite e link copiados!");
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
  const canJoinAsGuest = waitingForGuest && mySide === "spectator" && !spectatingOnly;
  const freeSideLabel = room.host_side === "onca" ? "Macacos 🐒" : "Papagaio-Canindé 🦜";

  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-3 py-3 sm:px-4 sm:py-6">
        <Link to="/" className="flex items-center gap-2 font-display text-lg sm:text-xl font-semibold">
          <span className="text-xl sm:text-2xl">🦜</span>
          <span>
            Tupan<span className="text-accent">.</span>
          </span>
        </Link>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className={`h-2 w-2 rounded-full ${connected ? "bg-accent" : "bg-destructive"}`} />
          {connected ? "Conectado" : "Reconectando..."}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-2.5 sm:px-4 pb-10 sm:pb-16">
        {/* Info da sala */}
        <div className="mb-3 sm:mb-4 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-xl sm:rounded-2xl border border-border/60 bg-card/60 p-3 sm:p-4 backdrop-blur">
          <div>
            <div className="text-[10px] sm:text-xs uppercase tracking-wider sm:tracking-widest text-muted-foreground">
              Código da sala
            </div>
            <div className="font-mono text-xl sm:text-2xl font-semibold tracking-widest">{room.code}</div>
          </div>
          <div className="min-w-0 text-left sm:text-right text-xs sm:text-sm">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="text-base sm:text-lg">🦜</span>
              <span className="truncate max-w-[140px] sm:max-w-none">{oncaName}</span>
              {mySide === "onca" && (
                <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] sm:text-xs text-primary">
                  você
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1.5 sm:gap-2">
              <span className="text-base sm:text-lg">🐒</span>
              <span className="truncate max-w-[140px] sm:max-w-none">{cachorrosName || "aguardando..."}</span>
              {mySide === "cachorros" && (
                <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] sm:text-xs text-primary">
                  você
                </span>
              )}
            </div>
          </div>
        </div>

        {canJoinAsGuest && (
          <div className="mb-3 sm:mb-4 rounded-xl sm:rounded-2xl border border-primary/50 bg-primary/10 p-3 sm:p-4">
            <p className="text-sm sm:text-base font-semibold">
              Convite de {room.host_name} para jogar x1!
            </p>
            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
              Você jogará com <strong className="text-foreground">{freeSideLabel}</strong>. Deseja entrar nesta partida?
            </p>
            <div className="mt-2.5 flex flex-col sm:flex-row gap-2">
              <input
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                maxLength={24}
                placeholder="Seu apelido"
                className="min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary"
              />
              <div className="flex gap-2">
                <button
                  onClick={joinAsGuest}
                  disabled={joiningRoom}
                  className="flex-1 sm:flex-none rounded-xl bg-primary px-4 py-2 text-xs sm:text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {joiningRoom ? "Entrando..." : "Entrar na partida"}
                </button>
                <button
                  onClick={() => setSpectatingOnly(true)}
                  className="rounded-xl border border-border px-3 py-2 text-xs sm:text-sm text-muted-foreground hover:bg-card"
                >
                  Só assistir
                </button>
              </div>
            </div>
          </div>
        )}

        {waitingForGuest && !canJoinAsGuest && (
          <div className="mb-3 sm:mb-4 rounded-xl sm:rounded-2xl border border-accent/40 bg-accent/10 p-3 sm:p-4">
            <p className="text-sm sm:text-base font-medium">Aguardando o outro jogador entrar...</p>
            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
              Compartilhe o código{" "}
              <span className="font-mono font-semibold text-foreground">{room.code}</span> no seu perfil ou por mensagem — a sala continua salva aqui.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                onClick={() => shareInEtnias("feed")}
                className="rounded-xl bg-primary px-3 py-1.5 text-xs sm:text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                Postar no Feed
              </button>
              <button
                onClick={() => shareInEtnias("dm")}
                className="rounded-xl bg-accent px-3 py-1.5 text-xs sm:text-sm font-semibold text-accent-foreground hover:opacity-90"
              >
                Enviar por mensagem
              </button>
              <button
                onClick={copyLink}
                className="rounded-xl border border-border px-3 py-1.5 text-xs sm:text-sm font-semibold hover:bg-card"
              >
                Copiar link
              </button>
            </div>
          </div>
        )}

        {room.forfeit_by && (
          <div className="mb-3 rounded-xl border border-border/60 bg-card/70 px-3 py-2 text-xs sm:text-sm text-muted-foreground">
            Partida encerrada por desistência ({room.forfeit_by === "onca" ? oncaName : cachorrosName}).
          </div>
        )}

        <div className="mb-3 sm:mb-4">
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

        {confirmForfeit && (
          <div className="mt-3 rounded-xl border border-destructive/50 bg-destructive/10 p-3 text-center">
            <p className="text-xs sm:text-sm font-medium">
              Quer mesmo desistir desta partida? O oponente será declarado vencedor.
            </p>
            <div className="mt-2.5 flex justify-center gap-2">
              <button
                onClick={forfeitMatch}
                disabled={forfeiting}
                className="rounded-xl bg-destructive px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {forfeiting ? "Desistindo..." : "Confirmar desistência"}
              </button>
              <button
                onClick={() => setConfirmForfeit(false)}
                className="rounded-xl border border-border px-3.5 py-1.5 text-xs sm:text-sm font-semibold hover:bg-card"
              >
                Continuar jogando
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 sm:mt-6 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {room.winner && (
            <button
              onClick={restart}
              className="rounded-xl bg-primary px-4 py-2 text-xs sm:text-sm sm:px-5 sm:py-2.5 font-semibold text-primary-foreground hover:opacity-90"
            >
              Nova partida
            </button>
          )}
          {!room.winner && mySide !== "spectator" && (
            <button
              onClick={() => setConfirmForfeit(true)}
              className="rounded-xl border border-destructive/50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-destructive hover:bg-destructive/10"
            >
              Desistir
            </button>
          )}
          <button
            onClick={() => shareInEtnias("feed")}
            className="rounded-xl border border-border px-3.5 py-2 text-xs sm:text-sm font-semibold hover:bg-card"
          >
            Postar no Feed
          </button>
          <button
            onClick={() => shareInEtnias("dm")}
            className="rounded-xl border border-border px-3.5 py-2 text-xs sm:text-sm font-semibold hover:bg-card"
          >
            Enviar DM
          </button>
          <button
            onClick={copyLink}
            className="rounded-xl border border-border px-3.5 py-2 text-xs sm:text-sm font-semibold hover:bg-card"
          >
            Copiar link
          </button>
          <Link
            to="/"
            className="rounded-xl border border-border px-3.5 py-2 text-xs sm:text-sm font-semibold hover:bg-card"
          >
            Voltar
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

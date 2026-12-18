import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { initialState } from "@/lib/game/adugo";
import { getOrCreatePlayerId } from "@/lib/player-id";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tupan, Papagaio, Canindé · Etnias On-line" },
      { property: "og:title", content: "Tupan, Papagaio, Canindé · Etnias On-line" },
      { property: "og:description", content: "Crie uma sala do Adugo e jogue online com um amigo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "description",
        content:
          "O jogo de estratégia mais divertido da floresta! Crie uma sala e jogue Tupan, Papagaio, Canindé online no Etnias.",
      },
    ],
  }),
  component: LobbyPage,
});

function generateCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}

function LobbyPage() {
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [side, setSide] = useState<"onca" | "cachorros">("onca");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);

  const createRoom = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Digite um apelido para começar.");
      return;
    }
    setCreating(true);
    const playerId = getOrCreatePlayerId();
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateCode();
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code,
          host_id: playerId,
          host_name: trimmed,
          host_side: side,
          state: initialState(),
        }),
      });
      if (res.ok) {
        window.location.assign(`/sala/${code}`);
        return;
      }
      if (res.status !== 409) {
        toast.error("Não foi possível criar a sala. Tente novamente.");
        setCreating(false);
        return;
      }
    }
    toast.error("Falha ao gerar código único. Tente novamente.");
    setCreating(false);
  };

  const joinRoom = async () => {
    const trimmed = name.trim();
    const code = joinCode.trim().toUpperCase();
    if (!trimmed) {
      toast.error("Digite um apelido para entrar.");
      return;
    }
    if (code.length < 4) {
      toast.error("Digite o código da sala.");
      return;
    }
    setJoining(true);
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
    if (!res.ok) {
      toast.error("Sala não encontrada.");
      setJoining(false);
      return;
    }
    // guarda o nome para a página da sala pegar
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("onca:pending-name", trimmed);
    }
    window.location.assign(`/sala/${code}`);
  };

  return (
    <div className="min-h-screen overflow-x-hidden">
      <Header />

      <main className="mx-auto max-w-6xl px-3 sm:px-4 pb-16 sm:pb-24">
        {/* Hero */}
        <section className="grid gap-6 sm:gap-10 pt-4 sm:pt-8 md:pt-14 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-20">
          <div className="flex flex-col justify-center">
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-border/60 bg-card/50 px-3 py-1 text-[11px] sm:text-xs uppercase tracking-wider sm:tracking-widest text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Exclusivo em Etnias On-line
            </span>
            <h1 className="mt-4 text-3xl sm:text-5xl font-semibold leading-[1.08] text-balance md:text-6xl lg:text-7xl">
              <span className="text-primary">Tupan,</span>
              <br />
              <span className="text-accent">Papagaio, Canindé</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm sm:text-lg leading-relaxed text-muted-foreground text-balance">
              O jogo de estratégia mais divertido da floresta! Um papagaio-canindé contra 14 macacos. Jogue em tempo real com um amigo ou no mesmo dispositivo.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2 sm:gap-3 text-xs sm:text-sm text-muted-foreground">
              <span className="rounded-full bg-card/60 px-2.5 py-1 sm:px-3 sm:py-1.5">2 jogadores</span>
              <span className="rounded-full bg-card/60 px-2.5 py-1 sm:px-3 sm:py-1.5">Salas por código</span>
              <span className="rounded-full bg-card/60 px-2.5 py-1 sm:px-3 sm:py-1.5">Sem cadastro</span>
              <span className="rounded-full bg-card/60 px-2.5 py-1 sm:px-3 sm:py-1.5">Tempo real</span>
            </div>
          </div>

          {/* Lobby card */}
          <div
            className="rounded-2xl sm:rounded-3xl border border-border/60 bg-card/70 p-4 sm:p-6 backdrop-blur md:p-8"
            style={{ boxShadow: "var(--shadow-card)" }}
          >
            <div className="mb-4 sm:mb-6">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Seu apelido
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
                placeholder="Como quer ser chamado?"
                className="w-full rounded-xl border border-border bg-input px-3.5 py-2.5 text-sm sm:text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30"
              />
            </div>

            {/* Criar sala */}
            <div className="rounded-2xl border border-border/60 bg-background/40 p-4 sm:p-5">
              <h3 className="text-base sm:text-lg font-semibold">Criar sala</h3>
              <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
                Escolha seu lado e compartilhe o código com um amigo.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  onClick={() => setSide("onca")}
                  className={`rounded-xl border p-2.5 sm:p-3 text-left transition ${
                    side === "onca"
                      ? "border-primary bg-primary/15"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <div className="text-xl sm:text-2xl">🦜</div>
                  <div className="mt-1 text-xs sm:text-sm font-semibold">Papagaio-Canindé</div>
                  <div className="text-[11px] sm:text-xs text-muted-foreground">Capturar 5 macacos</div>
                </button>
                <button
                  onClick={() => setSide("cachorros")}
                  className={`rounded-xl border p-2.5 sm:p-3 text-left transition ${
                    side === "cachorros"
                      ? "border-primary bg-primary/15"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <div className="text-xl sm:text-2xl">🐒</div>
                  <div className="mt-1 text-xs sm:text-sm font-semibold">Macacos</div>
                  <div className="text-[11px] sm:text-xs text-muted-foreground">Encurralar o canindé</div>
                </button>
              </div>
              <button
                onClick={createRoom}
                disabled={creating}
                className="mt-3 w-full rounded-xl bg-primary px-4 py-2.5 text-sm sm:text-base font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                style={{ boxShadow: "var(--shadow-glow)" }}
              >
                {creating ? "Criando..." : "Criar sala online"}
              </button>
            </div>

            {/* Entrar */}
            <div className="mt-3 sm:mt-4 rounded-2xl border border-border/60 bg-background/40 p-4 sm:p-5">
              <h3 className="text-base sm:text-lg font-semibold">Entrar em sala</h3>
              <div className="mt-2.5 flex gap-2">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={8}
                  placeholder="Código"
                  className="min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-center font-mono text-base sm:text-lg uppercase tracking-widest outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
                />
                <button
                  onClick={joinRoom}
                  disabled={joining}
                  className="shrink-0 rounded-xl bg-accent px-4 py-2 text-sm sm:text-base font-semibold text-accent-foreground transition hover:opacity-90 disabled:opacity-50"
                >
                  {joining ? "..." : "Entrar"}
                </button>
              </div>
            </div>

            {/* Local */}
            <Link
              to="/jogar"
              className="mt-3 sm:mt-4 flex w-full items-center justify-between rounded-2xl border border-dashed border-border bg-background/20 p-4 sm:p-5 transition hover:border-accent"
            >
              <div>
                <div className="text-sm sm:text-base font-semibold">Jogar local</div>
                <div className="text-xs sm:text-sm text-muted-foreground">2 jogadores no mesmo dispositivo</div>
              </div>
              <span className="text-xl sm:text-2xl">→</span>
            </Link>
          </div>
        </section>

        {/* Como jogar */}
        <section className="mt-12 sm:mt-20">
          <h2 className="text-2xl sm:text-3xl font-semibold">Como se joga</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {[
              {
                icon: "🦜",
                title: "O papagaio-canindé",
                text: "Move-se 1 casa por vez. Captura pulando um macaco para uma casa vazia em linha reta. Pode encadear várias capturas na mesma jogada.",
              },
              {
                icon: "🐒",
                title: "Os macacos",
                text: "São 14 e movem 1 casa por vez, sem capturar. A missão é fechar o cerco e deixar o papagaio-canindé sem para onde ir.",
              },
              {
                icon: "🏁",
                title: "Vitória",
                text: "O papagaio-canindé vence ao capturar 5 macacos. Os macacos vencem ao encurralar o papagaio-canindé — sem movimentos possíveis.",
              },
            ].map((c) => (
              <div
                key={c.title}
                className="rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur"
              >
                <div className="text-3xl">{c.icon}</div>
                <h3 className="mt-3 text-xl font-semibold">{c.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{c.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border/40 py-8 text-center text-sm text-muted-foreground">
        <p>
          Tupan, Papagaio, Canindé · Jogo tradicional dos povos indígenas do Brasil ·{" "}
          <span className="text-accent">etnias.site</span>
        </p>
      </footer>
    </div>
  );
}

function Header() {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6">
      <Link to="/" className="flex items-center gap-2 font-display text-xl font-semibold">
        <span className="text-2xl">🦜</span>
        <span>
          Tupan<span className="text-accent">.</span>
        </span>
      </Link>
      <Link to="/jogar" className="text-sm text-muted-foreground hover:text-foreground">
        Jogar local
      </Link>
    </header>
  );
}

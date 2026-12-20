// Lógica do Jogo da Onça (Adugo)
// Tabuleiro de referência: grade 5x5 + toca inferior com seis nós adicionais.
// Diagonais alternadas ligam apenas os cruzamentos marcados na referência.
//
// Índice dos nós da grade: idx = r * 5 + c, com r, c ∈ [0..4]
//  - r=0 é o topo
//  - r=4 é a base (onde os cachorros começam)
// Triângulo:
//  - 22 = entrada, compartilhada com a grade
//  - 25, 26, 27 = linha intermediária, da esquerda à direita
//  - 28, 29, 30 = base, da esquerda à direita

export type Side = "onca" | "cachorros";
export type Cell = null | "O" | "C"; // null vazio, "O" onça, "C" cachorro

export interface GameState {
  board: Cell[]; // length NODE_COUNT
  turn: Side;
  captured: number; // cachorros capturados
  winner: Side | null;
  lastMove: { from: number; to: number } | null;
  // Se onça acabou de capturar e ainda pode encadear, mantemos o "trancado" nela
  chainFrom: number | null;
}

export const NODE_COUNT = 31;

// A geometria também determina os pulos em linha reta na toca.
export const NODE_POS: Array<{ x: number; y: number }> = (() => {
  const pos: Array<{ x: number; y: number }> = [];
  const gridTop = 40;
  const gridLeft = 60;
  const step = 120;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      pos.push({ x: gridLeft + c * step, y: gridTop + r * step });
    }
  }
  const centerX = gridLeft + 2 * step;
  const entranceY = gridTop + 4 * step;
  for (const offset of [-60, 0, 60]) {
    pos.push({ x: centerX + offset, y: entranceY + 60 });
  }
  for (const offset of [-120, 0, 120]) {
    pos.push({ x: centerX + offset, y: entranceY + 120 });
  }
  return pos;
})();

// Construir adjacências
export const ADJACENCY: number[][] = (() => {
  const adj: number[][] = Array.from({ length: NODE_COUNT }, () => []);
  const add = (a: number, b: number) => {
    if (!adj[a].includes(b)) adj[a].push(b);
    if (!adj[b].includes(a)) adj[b].push(a);
  };
  // Grade: ortogonais e diagonais alternadas, como na foto.
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const i = r * 5 + c;
      if (c < 4) add(i, r * 5 + (c + 1));
      if (r < 4) add(i, (r + 1) * 5 + c);
      if ((r + c) % 2 === 0) {
        if (r < 4 && c < 4) add(i, (r + 1) * 5 + (c + 1));
        if (r < 4 && c > 0) add(i, (r + 1) * 5 + (c - 1));
      }
    }
  }
  // Três caminhos da entrada à base, cruzados por duas linhas horizontais.
  for (let column = 0; column < 3; column++) {
    add(22, 25 + column);
    add(25 + column, 28 + column);
  }
  add(25, 26);
  add(26, 27);
  add(28, 29);
  add(29, 30);
  return adj;
})();

// Para captura em linha reta, precisamos saber se (from, over, to) são colineares
// (i.e. "to" está no prolongamento de "from" passando por "over").
// Estratégia: consideramos que a captura é válida se "over" é vizinho de "from",
// "to" é vizinho de "over", "to" ≠ "from", e os vetores (over-from) e (to-over)
// têm mesma direção quando normalizados pelas posições visuais.
function sameDirection(from: number, over: number, to: number): boolean {
  const a = NODE_POS[from];
  const b = NODE_POS[over];
  const c = NODE_POS[to];
  const dx1 = b.x - a.x;
  const dy1 = b.y - a.y;
  const dx2 = c.x - b.x;
  const dy2 = c.y - b.y;
  // Colinear e mesmo sentido: produto vetorial ~0 e produto escalar > 0
  const cross = dx1 * dy2 - dy1 * dx2;
  const dot = dx1 * dx2 + dy1 * dy2;
  return Math.abs(cross) < 1e-6 && dot > 0;
}

export function initialState(): GameState {
  const board: Cell[] = Array(NODE_COUNT).fill(null);
  // Onça no centro
  board[12] = "O";
  // 14 cachorros: linha 2 (menos o centro) + linhas 3 e 4 completas
  // linha 2: idx 10, 11, 13, 14 (4 nós)
  // linha 3: 15..19 (5 nós)
  // linha 4: 20..24 (5 nós)
  [10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24].forEach(
    (i) => (board[i] = "C"),
  );
  return {
    board,
    turn: "onca", // onça começa
    captured: 0,
    winner: null,
    lastMove: null,
    chainFrom: null,
  };
}

export interface Move {
  from: number;
  to: number;
  captured?: number; // índice do cachorro capturado, se houver
}

// Retorna todos os movimentos possíveis para uma peça em `from`
export function movesFrom(state: GameState, from: number): Move[] {
  const piece = state.board[from];
  if (!piece) return [];
  const moves: Move[] = [];
  const isOnca = piece === "O";

  // Se está em cadeia, só a onça pode continuar, e só a partir do nó chainFrom
  if (state.chainFrom !== null) {
    if (!isOnca || from !== state.chainFrom) return [];
    // Apenas capturas
    for (const over of ADJACENCY[from]) {
      if (state.board[over] !== "C") continue;
      for (const to of ADJACENCY[over]) {
        if (to === from) continue;
        if ((state.board[to] ?? null) !== null) continue;
        if (!sameDirection(from, over, to)) continue;
        moves.push({ from, to, captured: over });
      }
    }
    return moves;
  }

  // Movimento normal: passo simples para vizinho vazio
  for (const to of ADJACENCY[from]) {
    if ((state.board[to] ?? null) === null) moves.push({ from, to });
  }
  // Onça também pode capturar (pulo)
  if (isOnca) {
    for (const over of ADJACENCY[from]) {
      if (state.board[over] !== "C") continue;
      for (const to of ADJACENCY[over]) {
        if (to === from) continue;
        if ((state.board[to] ?? null) !== null) continue;
        if (!sameDirection(from, over, to)) continue;
        moves.push({ from, to, captured: over });
      }
    }
  }
  return moves;
}

// Todos os movimentos possíveis do jogador da vez
export function allMoves(state: GameState): Move[] {
  if (state.winner) return [];
  const wantOnca = state.turn === "onca";
  const moves: Move[] = [];
  if (state.chainFrom !== null) {
    return movesFrom(state, state.chainFrom);
  }
  for (let i = 0; i < NODE_COUNT; i++) {
    const p = state.board[i];
    if (!p) continue;
    if (wantOnca && p !== "O") continue;
    if (!wantOnca && p !== "C") continue;
    moves.push(...movesFrom(state, i));
  }
  return moves;
}

export function applyMove(state: GameState, move: Move): GameState {
  // Partidas antigas só recebem os novos espaços ao realizar uma jogada.
  const board = Array.from({ length: NODE_COUNT }, (_, index) => state.board[index] ?? null);
  const piece = board[move.from];
  if (!piece) return state;
  board[move.from] = null;
  board[move.to] = piece;
  let captured = state.captured;
  let chainFrom: number | null = null;
  if (move.captured !== undefined) {
    board[move.captured] = null;
    captured += 1;
    // Verifica se onça pode continuar capturando a partir de "to"
    const tempState: GameState = {
      board,
      turn: state.turn,
      captured,
      winner: null,
      lastMove: { from: move.from, to: move.to },
      chainFrom: move.to,
    };
    const chainMoves = movesFrom(tempState, move.to);
    if (chainMoves.length > 0) chainFrom = move.to;
  }
  const nextTurn: Side =
    chainFrom !== null ? state.turn : state.turn === "onca" ? "cachorros" : "onca";
  const next: GameState = {
    board,
    turn: nextTurn,
    captured,
    winner: null,
    lastMove: { from: move.from, to: move.to },
    chainFrom,
  };
  // Verifica vitória
  if (captured >= 5) {
    next.winner = "onca";
  } else {
    // Se o próximo jogador não tem movimentos possíveis:
    const nextMoves = allMoves(next);
    if (nextMoves.length === 0) {
      // Se a onça está sem movimentos → cachorros vencem
      // Se cachorros sem movimentos → onça vence (encurralou-se sozinha)
      next.winner = nextTurn === "onca" ? "cachorros" : "onca";
    }
  }
  return next;
}

export function findOnca(board: Cell[]): number {
  return board.findIndex((c) => c === "O");
}

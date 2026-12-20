import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADJACENCY, NODE_COUNT, NODE_POS, applyMove, initialState, movesFrom } from "./adugo";

describe("reference board", () => {
  test("contains 25 grid points and six lower-den points", () => {
    assert.equal(NODE_COUNT, 31);
    assert.equal(initialState().board.length, 31);
    assert.deepEqual(NODE_POS.slice(25), [
      { x: 240, y: 580 }, { x: 300, y: 580 }, { x: 360, y: 580 },
      { x: 180, y: 640 }, { x: 300, y: 640 }, { x: 420, y: 640 },
    ]);
  });

  test("connects all den paths shown in the reference", () => {
    assert.deepEqual(ADJACENCY.slice(25).map((neighbors) => [...neighbors].sort((a, b) => a - b)), [
      [22, 26, 28], [22, 25, 27, 29], [22, 26, 30],
      [25, 29], [26, 28, 30], [27, 29],
    ]);
  });

  test("omits diagonals absent from the reference", () => {
    assert.ok(ADJACENCY[0]?.includes(6));
    assert.deepEqual(ADJACENCY[1], [0, 2, 6]);
    assert.ok(ADJACENCY[6]?.includes(12));
    assert.equal(ADJACENCY[2]?.includes(25), false);
  });

  test("allows entering the den through each of its three paths", () => {
    const state = initialState();
    state.board.fill(null);
    state.board[22] = "O";
    const targets = movesFrom(state, 22).map((move) => move.to);
    for (const target of [25, 26, 27]) assert.ok(targets.includes(target));
  });

  for (const [over, to] of [[25, 28], [26, 29], [27, 30]] as const) {
    test(`allows a capture through den node ${over}`, () => {
    const state = initialState();
    state.board.fill(null);
    state.board[22] = "O";
    state.board[over] = "C";
    const move = movesFrom(state, 22).find((candidate) => candidate.to === to);
    assert.deepEqual(move, { from: 22, to, captured: over });
    if (!move) throw new Error("Expected a legal den capture");
    const next = applyMove(state, move);
    assert.equal(next.board[to], "O");
    assert.equal(next.board[over], null);
    assert.equal(next.captured, 1);
    });
  }

  test("older board arrays can move into newly added empty spaces", () => {
    const state = initialState();
    state.board = Array(28).fill(null);
    state.board[26] = "O";
    assert.ok(movesFrom(state, 26).some((move) => move.to === 29));
    assert.equal(applyMove(state, { from: 26, to: 29 }).board.length, 31);
  });
});
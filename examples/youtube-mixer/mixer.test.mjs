import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseVideoId, previewWindow } from "./deck.mjs";
import { createMidiDecoder } from "./midi.mjs";

const mapping = JSON.parse(
  readFileSync(new URL("./ddj-200.json", import.meta.url), "utf8"),
);
const id = "a1b2c3d4e5f";

test("only supported video IDs and links reach the player", () => {
  for (const value of [
    id,
    "https://youtu.be/" + id,
    "https://www.youtube.com/watch?v=" + id,
    "https://www.youtube.com/shorts/" + id,
  ]) {
    assert.equal(parseVideoId(value), id);
  }
  for (const value of [
    "https://youtube.com.example/watch?v=" + id,
    "https://www.youtube.com/playlist?list=" + id,
    "abcd",
    "guitar mix",
  ]) {
    assert.equal(parseVideoId(value), null);
  }
});

test("intro and outro windows stay inside the actual duration", () => {
  assert.deepEqual(previewWindow(91.5, 8, "intro"), {
    startSeconds: 0,
    endSeconds: 8,
  });
  assert.deepEqual(previewWindow(91.5, 8, "outro"), {
    startSeconds: 83.5,
    endSeconds: 91.5,
  });
  assert.deepEqual(previewWindow(2, 8, "outro"), {
    startSeconds: 0,
    endSeconds: 2,
  });
  assert.equal(previewWindow(0, 8, "outro"), null);
  assert.equal(previewWindow(Infinity, 8, "outro"), null);
});

test("DDJ-200 dispatch isolates deck controls and processes shift releases", () => {
  const midi = createMidiDecoder(mapping);
  for (const deck of [0, 1]) {
    const note = 0x90 + deck;
    const cc = 0xb0 + deck;
    assert.deepEqual(midi([note, 0x0b, 127]), { deck, action: "play" });
    assert.equal(midi([note, 0x0b, 0]), null);
    assert.deepEqual(midi([note, 0x54, 127]), { deck, action: "intro" });
    assert.deepEqual(midi([note, 0x68, 127]), { deck, action: "outro" });
    assert.deepEqual(midi([note, 0x47, 127]), { deck, action: "loadResult" });
    midi([note, 0x3f, 127]);
    assert.deepEqual(midi([cc, 0x21, 63]), {
      deck,
      action: "browse",
      value: -1,
    });
    midi([0x80 + deck, 0x3f, 0]);
    assert.deepEqual(midi([cc, 0x21, 65]), { deck, action: "jog", value: 1 });
    assert.deepEqual(midi([0x97 + deck * 2, 7, 127]), {
      deck,
      action: "pad",
      value: 7,
    });
    assert.deepEqual(midi([0x98 + deck * 2, 7, 127]), {
      deck,
      action: "clearPad",
      value: 7,
    });
  }
  assert.equal(midi([0xf8]), null);
  assert.equal(midi([0x93, 0x0b, 127]), null);
});

test("fine fader data follows its own control and channel", () => {
  const midi = createMidiDecoder(mapping);
  assert.equal(midi([0xb1, 0x33, 127]), null);
  assert.deepEqual(midi([0xb0, 0x13, 0]), {
    deck: 0,
    action: "level",
    value: 0,
  });
  assert.deepEqual(midi([0xb1, 0x00, 32]), {
    deck: 1,
    action: "tempo",
    value: 32 / 127,
  });
  assert.deepEqual(midi([0xb6, 0x1f, 127]), {
    deck: -1,
    action: "crossfader",
    value: 1,
  });
  assert.deepEqual(midi([0xb0, 0x33, 127]), {
    deck: 0,
    action: "level",
    value: 127 / 16383,
  });
  assert.deepEqual(midi([0xb6, 0x3f, 127]), {
    deck: -1,
    action: "crossfader",
    value: 1,
  });
});

import { mountDeck } from "./deck.mjs";
import { createMidiDecoder } from "./midi.mjs";

const crossfader = document.querySelector("#crossfader");
const midiStatus = document.querySelector("#midi-status");
const connect = document.querySelector("#connect");
const apiKey = document.querySelector("#api-key");
const decks = [];
let access;
let input;
let pendingMix;

function updateMix() {
  pendingMix ??= requestAnimationFrame(() => {
    pendingMix = undefined;
    const right = Number(crossfader.value) / 100;
    decks[0].applyVolume(1 - right);
    decks[1].applyVolume(right);
  });
}

async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Could not load " + path);
  return response.json();
}

try {
  const [config, map] = await Promise.all([
    json("./config.json"),
    json("./ddj-200.json"),
  ]);
  if (
    !Number.isInteger(config.previewSeconds) ||
    config.previewSeconds < 1 ||
    config.previewSeconds > 60
  ) {
    throw new Error(
      "Set previewSeconds to an integer from 1 to 60 in config.json.",
    );
  }
  if (
    !Number.isInteger(config.searchPageSize) ||
    config.searchPageSize < 1 ||
    config.searchPageSize > 50
  ) {
    throw new Error(
      "Set searchPageSize to an integer from 1 to 50 in config.json.",
    );
  }
  for (const name of ["A", "B"]) {
    decks.push(
      mountDeck(
        document.querySelector("#deck-" + name.toLowerCase()),
        name,
        config,
        () => apiKey.value.trim(),
        updateMix,
      ),
    );
  }
  crossfader.addEventListener("input", updateMix);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) decks.forEach((deck) => deck.pause());
  });

  function bindInput() {
    const next = [...access.inputs.values()].find(
      (port) =>
        port.state === "connected" &&
        port.name?.toLowerCase().includes(map.deviceName.toLowerCase()),
    );
    if (next === input && next) return;
    if (input) input.onmidimessage = null;
    input = next;
    midiStatus.textContent = input
      ? input.name + " connected"
      : "DDJ‑200 not found. Connect USB or pair Bluetooth MIDI.";
    if (!input) return;
    const decode = createMidiDecoder(map);
    input.onmidimessage = ({ data }) => {
      const message = decode(data);
      if (!message || document.hidden) return;
      const { deck, action, value } = message;
      if (action === "crossfader" || action === "level") {
        const control =
          action === "crossfader" ? crossfader : decks[deck].volume;
        control.value = Math.round(value * 100);
        updateMix();
      } else {
        decks[deck].act(action, value);
      }
    };
  }

  if (!navigator.requestMIDIAccess)
    midiStatus.textContent = "Use Chrome or Edge on localhost for MIDI.";
  else connect.disabled = false;
  connect.addEventListener("click", async () => {
    connect.disabled = true;
    try {
      access ??= await navigator.requestMIDIAccess({ sysex: false });
      access.onstatechange = bindInput;
      bindInput();
    } catch {
      midiStatus.textContent =
        "MIDI unavailable. Check this site’s MIDI permission in your browser.";
    } finally {
      connect.disabled = false;
    }
  });
} catch (error) {
  document.querySelector("#startup").textContent =
    "Mixer could not start. " + error.message;
}

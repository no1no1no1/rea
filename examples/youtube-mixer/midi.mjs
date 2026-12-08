export function createMidiDecoder(map) {
  const shifted = [false, false];
  const faders = new Map();

  function faderValue(channel, control, value, binding) {
    const key = channel * 128 + binding.msb;
    const msb = faders.get(key);
    // Scale the coarse value exactly until this control has sent a fine byte.
    if (control === binding.msb) {
      faders.set(key, value);
      return value / 127;
    }
    if (msb === undefined) return null;
    return (msb * 128 + value) / 16383;
  }

  return ([status, control, value]) => {
    if (value === undefined) return null;
    const kind = status & 0xf0;
    const channel = status & 0x0f;
    const deck = map.decks.findIndex((mapping) => mapping.channel === channel);
    if (kind === 0xb0) {
      const crossfader =
        channel === map.crossfader.channel &&
        [map.crossfader.msb, map.crossfader.lsb].includes(control);
      const action = crossfader
        ? "crossfader"
        : ["level", "tempo"].find((name) =>
            [map[name].msb, map[name].lsb].includes(control),
          );
      if (action && (crossfader || deck >= 0)) {
        const amount = faderValue(channel, control, value, map[action]);
        return amount === null ? null : { deck, action, value: amount };
      }
      if (
        deck >= 0 &&
        (control === map.browseJog || map.jog.includes(control))
      ) {
        return {
          deck,
          action: control === map.browseJog || shifted[deck] ? "browse" : "jog",
          value: value - 64,
        };
      }
      return null;
    }
    if (kind !== 0x90 && kind !== 0x80) return null;
    const pressed = kind === 0x90 && value > 0;
    const action = Object.hasOwn(map.notes, control)
      ? map.notes[control]
      : undefined;
    if (deck >= 0 && action === "shift") shifted[deck] = pressed;
    if (!pressed) return null;
    if (deck >= 0 && action && action !== "shift") return { deck, action };
    if (control > 7) return null;
    const padDeck = map.decks.findIndex(
      (mapping) =>
        mapping.padChannel === channel || mapping.clearPadChannel === channel,
    );
    if (padDeck < 0) return null;
    return {
      deck: padDeck,
      action: channel === map.decks[padDeck].padChannel ? "pad" : "clearPad",
      value: control,
    };
  };
}

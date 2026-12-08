# DJOS YouTube Mixer

DJOS is a browser example in this fork of [REA](https://github.com/morluto/rea). The two YouTube decks run independently of the REA toolkit. This example is covered by the repository’s [MIT license](../../LICENSE).

## Run locally

From the repository root, run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory examples/youtube-mixer
```

Open [the mixer in Chrome or Edge](http://localhost:8765/). Internet access is required for YouTube. Enter a video URL or ID in either deck. To search by title, enable YouTube Data API v3 for your Google Cloud project and enter its key under **YouTube search settings**. Restrict the key to YouTube Data API v3 and the HTTP referrer `http://localhost:8765/*`. The key stays in the page for the session and goes directly to Google on search. [YouTube API credentials](https://developers.google.com/youtube/registering_an_application)

Choose a search result to cue it. Press **Play** for a full track or use **Intro** and **Outro** to play the first and last eight seconds. Preview completion pauses the deck and restores its prior position. If the duration is still loading, play briefly and try **Outro** again. Both players stay visible as you adjust the channel volumes and crossfader.

In [config.json](config.json), change `previewSeconds` (1–60) or `searchPageSize` (1–50). Player boundaries use the official IFrame API. For an outro, for example:

```js
player.loadVideoById({
  videoId,
  startSeconds: Math.max(0, duration - previewSeconds),
  endSeconds: duration,
});
```

## Pioneer DDJ‑200

- **USB.** Connect the DDJ‑200 to the Mac with a USB data cable.
- **Bluetooth MIDI on macOS.** Power the DDJ‑200 over USB from a 5 V supply rated for at least 500 mA. Open **Audio MIDI Setup → Window → Show MIDI Studio → Configure Bluetooth**, select **DDJ‑200**, then click **Connect**. [AlphaTheta connection guide](https://pioneer-support.zendesk.com/hc/en-us/articles/26272673746969-How-do-I-connect-to-DDJ-200) · [Apple Bluetooth MIDI guide](https://support.apple.com/guide/audio-midi-setup/set-up-bluetooth-midi-devices-ams33f013765/mac)

Click **Connect DDJ‑200** in the mixer and allow MIDI access. Both connections use the same mapping. If Chrome blocks programmatic play, press the embedded player’s Play button for that deck.

| DDJ‑200 control                       | Action                                               |
| ------------------------------------- | ---------------------------------------------------- |
| Play                                  | Play or pause the deck                               |
| Cue / Shift + Cue                     | Return to cue / set cue at current position          |
| Jog / Shift + Jog                     | Seek / select that deck’s search result              |
| Shift + Play                          | Load selected result                                 |
| Headphone cue / Shift + headphone cue | Play intro / outro                                   |
| Pads 1–8 / Shift + pads 1–8           | Store or jump to a cue / clear that cue              |
| Channel fader / crossfader            | Deck volume / blend the two player volumes           |
| Tempo fader                           | Nearest playback rate YouTube reports for that video |

[ddj-200.json](ddj-200.json) maps the manufacturer’s MIDI bytes to the two decks. The YouTube player exposes volume, seek and discrete rate changes. Headphone routing, EQ, FX, beat sync, scratching, and audio extraction are outside the embedded player’s capabilities. Embedding restrictions can prevent playback for individual videos. [AlphaTheta MIDI reference](https://downloads.support.alphatheta.com/software_info/dj-controllers/DDJ-200/DDJ-200_MIDI_Message_List_E2.pdf) · [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference)

## Verify

Run `node --test examples/youtube-mixer/mixer.test.mjs` from the root to check URL handling, preview boundaries and the MIDI mapping. To verify hardware, cue a different video on each deck and exercise both transports, both preview buttons, result selection, pads and faders over USB or Bluetooth MIDI.

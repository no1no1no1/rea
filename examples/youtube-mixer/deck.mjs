const videoId = /^[\w-]{11}$/;
const youtubeHosts = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);

export function parseVideoId(value) {
  if (videoId.test(value)) return value;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const [, page, pathId] = url.pathname.split("/");
  let id;
  if (url.hostname === "youtu.be") id = page;
  if (youtubeHosts.has(url.hostname)) {
    if (page === "watch") id = url.searchParams.get("v");
    if (["shorts", "live", "embed"].includes(page)) id = pathId;
  }
  return videoId.test(id ?? "") ? id : null;
}

export function previewWindow(duration, length, edge) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const startSeconds = edge === "outro" ? Math.max(0, duration - length) : 0;
  return {
    startSeconds,
    endSeconds: Math.min(duration, startSeconds + length),
  };
}

let iframeApi;

function youtubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  iframeApi ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(fail, 12000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      iframeApi = undefined;
      reject(
        new Error(
          "YouTube player could not load. Check your connection and load the video again.",
        ),
      );
    }
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      resolve(window.YT);
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.addEventListener("error", fail, { once: true });
    document.head.append(script);
  });
  return iframeApi;
}

async function search(query, key, pageSize, pageToken, signal) {
  if (!key)
    throw new Error(
      "Enter a Data API key in YouTube search settings or paste a video URL.",
    );
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    maxResults: String(pageSize),
    q: query,
  });
  if (pageToken) params.set("pageToken", pageToken);
  const response = await fetch(
    "https://www.googleapis.com/youtube/v3/search?" + params,
    {
      headers: { "X-Goog-Api-Key": key },
      signal,
    },
  );
  if (response.status === 403 || response.status === 429) {
    throw new Error(
      "YouTube search unavailable. Check your API key, allowed site and search quota.",
    );
  }
  if (!response.ok)
    throw new Error("YouTube search failed. Check your API key and try again.");
  const data = await response.json();
  const tracks = (data.items ?? [])
    .filter((item) => videoId.test(item.id?.videoId ?? ""))
    .map((item) => ({
      id: item.id.videoId,
      title: item.snippet.title,
      channel: item.snippet.channelTitle,
    }));
  return { tracks, nextPage: data.nextPageToken };
}

function timeLabel(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

export function mountDeck(container, name, config, getApiKey, updateMix) {
  container.append(
    document.querySelector("#deck-template").content.cloneNode(true),
  );
  const find = (selector) => container.querySelector(selector);
  find("h2").textContent = "Deck " + name;
  find(".library").setAttribute(
    "aria-label",
    "Deck " + name + " YouTube library",
  );
  const transport = new Map(
    [...container.querySelectorAll("[data-action]")].map((button) => [
      button.dataset.action,
      button,
    ]),
  );
  const playerStatus = find(".player-status");
  const searchStatus = find(".search-status");
  const resultList = find(".results");
  const nextButton = find(".next");
  const volume = find(".volume");
  let track, player, playerReady, playerState, clip, playerLoad, failure;
  let cue = 0;
  let pads = [];
  let tracks = [];
  let selected = 0;
  let nextPage;
  let submittedQuery;
  let request;
  let jogTimer = 0;
  let jogTicks = 0;

  function updateTransport() {
    for (const button of transport.values())
      button.disabled = !playerReady || !track || Boolean(failure);
    const paused =
      !playerReady ||
      ![playerState.PLAYING, playerState.BUFFERING].includes(
        player.getPlayerState(),
      );
    transport.get("play").textContent = paused ? "Play" : "Pause";
  }

  function finishPreview() {
    if (!clip) return;
    const { resumeAt } = clip;
    clip = undefined;
    player.pauseVideo();
    player.cueVideoById({ videoId: track.id, startSeconds: resumeAt });
    playerStatus.textContent = "Preview complete";
    updateTransport();
  }

  function newPlayer(initialVideoId) {
    return youtubeAPI()
      .then(
        (YT) =>
          new Promise((resolve, reject) => {
            playerState = YT.PlayerState;
            const timeout = setTimeout(() => {
              instance.destroy();
              const slot = document.createElement("div");
              slot.className = "video";
              find(".screen").prepend(slot);
              find(".empty").hidden = false;
              reject(
                new Error(
                  "YouTube player did not respond. Load the video again.",
                ),
              );
            }, 12000);
            const instance = new YT.Player(find(".video"), {
              videoId: initialVideoId,
              playerVars: {
                autoplay: 0,
                origin: location.origin,
                playsinline: 1,
              },
              events: {
                onReady: ({ target }) => {
                  clearTimeout(timeout);
                  player = target;
                  playerReady = true;
                  target.getIframe().classList.add("video");
                  target.getIframe().title =
                    "Deck " + name + " YouTube video player";
                  find(".empty").hidden = true;
                  updateMix();
                  resolve(target);
                },
                onStateChange: ({ data }) => {
                  if (data === playerState.ENDED && clip) finishPreview();
                  if (data === playerState.PLAYING) {
                    if (document.hidden) player.pauseVideo();
                    else if (clip) clip.playing = true;
                    else playerStatus.textContent = "";
                  }
                  updateTransport();
                },
                onError: ({ data }) => {
                  clip = undefined;
                  failure = true;
                  playerStatus.textContent =
                    "This video could not play in the YouTube embed (error " +
                    data +
                    "). Try another video.";
                  updateTransport();
                },
                onAutoplayBlocked: () => {
                  playerStatus.textContent =
                    "Browser blocked playback. Use Play in the YouTube player.";
                },
              },
            });
          }),
      )
      .catch((error) => {
        playerLoad = undefined;
        throw error;
      });
  }

  async function load(item) {
    track = { ...item };
    const loading = track;
    clip = undefined;
    clearTimeout(jogTimer);
    jogTimer = 0;
    jogTicks = 0;
    cue = 0;
    pads = [];
    failure = false;
    player?.stopVideo();
    find(".track-title").textContent = track.title;
    find(".time").textContent = "0:00";
    playerStatus.textContent = "Loading video…";
    updateTransport();
    try {
      playerLoad ??= newPlayer(track.id);
      const target = await playerLoad;
      if (track !== loading) return;
      target.cueVideoById({ videoId: track.id });
      playerStatus.textContent = "Video cued";
      updateMix();
    } catch (error) {
      if (track !== loading) return;
      failure = true;
      playerStatus.textContent = error.message;
    }
    updateTransport();
  }

  function preview(edge) {
    const range = previewWindow(
      player.getDuration(),
      config.previewSeconds,
      edge,
    );
    if (!range && edge === "outro") {
      playerStatus.textContent =
        "Play the video briefly to load its duration, then try Outro.";
      return;
    }
    const bounds = range ?? {
      startSeconds: 0,
      endSeconds: config.previewSeconds,
    };
    clip = {
      ...bounds,
      resumeAt: clip?.resumeAt ?? (player.getCurrentTime() || 0),
    };
    playerStatus.textContent =
      edge === "intro" ? "Playing intro preview" : "Playing outro preview";
    player.loadVideoById({ videoId: track.id, ...bounds });
  }

  function seek(seconds) {
    player.seekTo(
      Math.max(0, Math.min(player.getDuration() || seconds, seconds)),
      true,
    );
  }

  function markSelected(index) {
    selected = index;
    [...resultList.children].forEach((row, i) => {
      row.firstElementChild.setAttribute(
        "aria-pressed",
        String(i === selected),
      );
    });
  }

  function renderResults() {
    resultList.replaceChildren();
    tracks.forEach((item, index) => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      const channel = document.createElement("span");
      button.type = "button";
      button.textContent = item.title;
      channel.textContent = item.channel;
      if (item.channel) button.append(channel);
      button.addEventListener("click", () => {
        markSelected(index);
        void load(item);
      });
      row.append(button);
      resultList.append(row);
    });
    markSelected(0);
    nextButton.hidden = !nextPage;
    searchStatus.textContent = tracks.length
      ? ""
      : "No embeddable videos found.";
  }

  async function browse(query, token) {
    request?.abort();
    const current = new AbortController();
    request = current;
    nextButton.disabled = true;
    searchStatus.textContent = "Searching YouTube…";
    if (!token) {
      tracks = [];
      nextPage = undefined;
      nextButton.hidden = true;
      resultList.replaceChildren();
    }
    try {
      const result = await search(
        query,
        getApiKey(),
        config.searchPageSize,
        token,
        current.signal,
      );
      if (request !== current) return;
      tracks = result.tracks;
      nextPage = result.nextPage;
      renderResults();
    } catch (error) {
      if (request === current) searchStatus.textContent = error.message;
    } finally {
      if (request === current) nextButton.disabled = false;
    }
  }

  find("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const query = find(".query").value.trim();
    if (!query) return;
    const id = parseVideoId(query);
    if (id) {
      request?.abort();
      request = undefined;
      nextPage = undefined;
      tracks = [{ id, title: "YouTube · " + id }];
      renderResults();
      void load(tracks[0]);
    } else if (/^https?:\/\//i.test(query)) {
      searchStatus.textContent =
        "Paste a YouTube video link or enter a search term.";
    } else {
      submittedQuery = query;
      void browse(query);
    }
  });
  nextButton.addEventListener(
    "click",
    () => void browse(submittedQuery, nextPage),
  );
  volume.addEventListener("input", updateMix);

  function act(action, value) {
    if (action === "browse" && tracks.length && value) {
      markSelected(
        Math.min(tracks.length - 1, Math.max(0, selected + Math.sign(value))),
      );
      const row = resultList.children[selected];
      if (row.offsetTop < resultList.scrollTop)
        resultList.scrollTop = row.offsetTop;
      if (
        row.offsetTop + row.offsetHeight >
        resultList.scrollTop + resultList.clientHeight
      ) {
        resultList.scrollTop =
          row.offsetTop + row.offsetHeight - resultList.clientHeight;
      }
      return;
    }
    if (action === "loadResult" && tracks[selected]) {
      void load(tracks[selected]);
      return;
    }
    if (!playerReady || !track || failure || document.hidden) return;
    switch (action) {
      case "play":
        if (clip) finishPreview();
        else if (
          [playerState.PLAYING, playerState.BUFFERING].includes(
            player.getPlayerState(),
          )
        )
          player.pauseVideo();
        else player.playVideo();
        break;
      case "intro":
      case "outro":
        preview(action);
        break;
      case "cue":
        clip = undefined;
        player.pauseVideo();
        player.cueVideoById({ videoId: track.id, startSeconds: cue });
        break;
      case "setCue":
        if (!clip) cue = player.getCurrentTime();
        break;
      case "jog":
        if (clip || !value) break;
        jogTicks += value;
        jogTimer ||= setTimeout(() => {
          if (!clip && !document.hidden)
            seek(player.getCurrentTime() + jogTicks * 0.05);
          jogTicks = 0;
          jogTimer = 0;
        }, 80);
        break;
      case "pad":
        if (clip) break;
        if (pads[value] === undefined) pads[value] = player.getCurrentTime();
        else seek(pads[value]);
        break;
      case "clearPad":
        pads[value] = undefined;
        break;
      case "tempo": {
        if (clip) break;
        const target = 2 ** (value * 2 - 1);
        const rates = player.getAvailablePlaybackRates();
        const nearest = rates.reduce(
          (best, rate) =>
            Math.abs(rate - target) < Math.abs(best - target) ? rate : best,
          1,
        );
        if (nearest !== player.getPlaybackRate())
          player.setPlaybackRate(nearest);
        break;
      }
    }
  }

  transport.forEach((button, action) =>
    button.addEventListener("click", () => act(action)),
  );
  const time = find(".time");
  setInterval(() => {
    if (!playerReady || !track || failure) return;
    const now = player.getCurrentTime();
    if (clip?.playing && now >= clip.endSeconds) finishPreview();
    time.textContent = timeLabel(now) + " / " + timeLabel(player.getDuration());
  }, 200);

  return {
    act,
    volume,
    applyVolume: (gain) => {
      if (playerReady)
        player.setVolume(Math.round(Number(volume.value) * gain));
    },
    pause: () => {
      if (clip) finishPreview();
      else player?.pauseVideo();
    },
  };
}

const initialHTML = "<p id='select-song' class='song-name blink-slow'>노래를 선택합시다</p><p class='large'>____</p>";
const defaultTitleBarMessage = "화면반주가상체계《메아리》";
const defaultEventName = "조선화면반주음악대회";
const museColours = ["--ll-maki", "--ll-honoka", "--ll-rin", "--ll-hanayo", "--ll-eli", "--ll-umi", "--ll-nozomi", "--ll-nico", "--ll-kotori"];

function getRandomColour() {
    const randomColourIndex = Math.floor(Math.random() * museColours.length);
    return museColours[randomColourIndex];
}

function addSpacesIfShort(text) {
  if (text.length < 11) {
    return text.split('').join(' ');
  }
  return text;
}

const sessionState = {
    inputNumber: "",
    songInfo: {},
    remarks: "",
    duration: "",
    pitch: 0,
    historyDocId: null,
    currentPreviewAudio: null,
    countdown: null,
    latestEvent : null
};

document.addEventListener("DOMContentLoaded", () => {
    const audio = document.getElementById("audio");
    const inputBox = document.getElementById("input-box");
    const selectSongMsg = document.getElementById("select-song");
    const video = document.getElementById("video");
    const scrollBg = document.getElementById("scroll-background");
    const scrollingDiv = document.getElementById("scrolling-history");
    const launchImg = document.getElementById("launch-image");
    const startButton = document.getElementById("start-button");
    const bannerImg = document.getElementById("pr-banner");
    const titleBar = document.getElementById("video-title");
    const reservationDisplay = document.getElementById("reservation-display");
    const sideControlsToggle = document.getElementById("side-controls-toggle");
    const sideControlsButtons = document.getElementById("side-controls-buttons");

    sideControlsToggle.addEventListener("click", () => {
        const isCollapsed = sideControlsButtons.hidden;
        sideControlsButtons.hidden = !isCollapsed;
        sideControlsToggle.textContent = isCollapsed ? "접기" : "열기";
        sideControlsToggle.setAttribute("aria-expanded", String(isCollapsed));
    });

    sideControlsButtons.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-key]");
        if (!button) return;

        document.dispatchEvent(new KeyboardEvent("keydown", {
            key: button.dataset.key,
            bubbles: true
        }));
    });

    function reloadBanner() {
        if (bannerImg) bannerImg.src = `/banner?r=${Date.now()}`;
    }

    function showBanner(visible) {
        if (bannerImg) bannerImg.style.display = visible ? "block" : "none";
    }

    reloadBanner();

    let versionInfo = null;
    let discordNotification = [];

    /* 尊名を太字に */
    function highlightGreatLeaders(text) {
        const names = ["김일성", "김정일", "김정은"];
        names.forEach(name => {
            const regex = new RegExp(name, "g");
            text = text.replace(regex, `<span class="great-leader">${name}</span>`);
        });
        return text;
    }

    /* 背景画像設定 */
    function setBackground(image) {
        document.body.style.backgroundImage = `url(${image})`;
    }
    
    let titleBarMessages = [];
    let titleBarIndex = 0;
    let titleBarTimer = null;
    let reservationTitleActive = false;

    function renderTitleBarMessage() {
        titleBar.innerHTML = titleBarMessages[titleBarIndex];
        const randomColour = getRandomColour();
        titleBar.style.color = `color-mix(in srgb, white 40%, var(${randomColour}) 60%)`;
        titleBar.style.textShadow = `0 0 0.25rem var(${randomColour})`;
        titleBar.classList.remove("fade-out");
        titleBar.classList.add("slide-from-top");

        if (titleBarMessages.length > 1) {
            titleBarTimer = setTimeout(() => {
                titleBarIndex = (titleBarIndex + 1) % titleBarMessages.length;
                fadeTitleBarMessage();
            }, 18000);
        }
    }

    function fadeTitleBarMessage() {
        clearTimeout(titleBarTimer);
        titleBar.classList.remove("slide-from-top");
        titleBar.classList.add("fade-out");
        titleBarTimer = setTimeout(renderTitleBarMessage, 500);
    }

    function updateTitleBarContent(messages) {
        if (!Array.isArray(messages) || messages.length === 0) return;

        const discordMessages = discordNotification
            .map(notification => notification.content)
            .filter(Boolean)
            .slice(0, 2);
        titleBarMessages = [...messages, ...discordMessages];
        titleBarIndex = 0;

        if (!reservationTitleActive) fadeTitleBarMessage();
    }

    function setReservationTitle(message) {
        if (message === null) {
            if (!reservationTitleActive) return;
            reservationTitleActive = false;
            titleBar.classList.remove("reservation-title");
            renderTitleBarMessage();
            return;
        }

        clearTimeout(titleBarTimer);
        reservationTitleActive = true;
        titleBar.classList.remove("fade-out", "slide-from-top");
        titleBar.classList.add("reservation-title");
        titleBar.textContent = message;
    }

    /* 変数初期化 */
    function initVariables() {
        sessionState.inputNumber = "";
        sessionState.songInfo = {};
        sessionState.remarks = "";
        sessionState.duration = "";
        sessionState.pitch = 0;
        sessionState.historyDocId = null;
    }

    function getVersionInfo() {
        return fetch("/about")
            .then(res => res.json())
            .then(version => {
                versionInfo = version;
            });
    }

    function getEventInfo() {
        return fetch("/event-info")
            .then(res => {
                if (res.status === 204) {
                    // 該当イベントなし
                    return null;
                }
                return res.json();
            })
            .then(eventInfo => {
                if (eventInfo) {
                    sessionState.latestEvent = `제${eventInfo.eventNumber}차대회(${eventInfo.location})`;
                } else {
                    sessionState.latestEvent = null;
                };
            });
    }

    function fetchDiscordNotifications() {
        fetch("/notify/list")
            .then(response => response.json())
            .then(data => {
                if (Array.isArray(data)) {
                    discordNotification = data;
                    // 通知一覧の更新結果は UI に反映されるため、通常時のログ出力は不要
                }
            })
            .catch(error => {
                console.error("通知メッセージの取得エラー:", error);
            });
    }

    fetchDiscordNotifications();
    setInterval(fetchDiscordNotifications, 60000);

    /* 予約曲問い合わせ */
    function fetchNextReservedSong() {
        return fetch("/next_reserved_song")
            .then(response => response.json())
            .catch(error => {
                console.error("予約システム問い合わせ失敗:", error);
                return { reserved_songs: [] };
            });
    }

    function fetchSongNameByNumber(songNumber) {
        return fetch(`/song_info/${songNumber}`)
            .then(response => response.json())
            .then(data => data?.songName || "")
            .catch(error => {
                console.error("曲名取得失敗:", error);
                return "";
            });
    }


    function getSortedReservedSongs(reservedSongs) {
        if (!Array.isArray(reservedSongs) || reservedSongs.length === 0) {
            return [];
        }

        return [...reservedSongs].sort((a, b) => {
            const aOrder = Number.isFinite(Number(a?.order)) ? Number(a.order) : Number.MAX_SAFE_INTEGER;
            const bOrder = Number.isFinite(Number(b?.order)) ? Number(b.order) : Number.MAX_SAFE_INTEGER;
            if (aOrder !== bOrder) {
                return aOrder - bOrder;
            }

            const aCreatedAt = Number.isFinite(Number(a?.created_at)) ? Number(a.created_at) : Number.MAX_SAFE_INTEGER;
            const bCreatedAt = Number.isFinite(Number(b?.created_at)) ? Number(b.created_at) : Number.MAX_SAFE_INTEGER;
            return aCreatedAt - bCreatedAt;
        });
    }

    function getFirstReservedSong(reservedSongs) {
        const sortedSongs = getSortedReservedSongs(reservedSongs);
        return sortedSongs[0] || null;
    }

    function getNextDisplayReservedSong(reservedSongs, songNumber) {
        const sortedSongs = getSortedReservedSongs(reservedSongs);
        if (sortedSongs.length === 0) {
            return null;
        }

        if (songNumber && sortedSongs[0]?.songNumber === songNumber) {
            return sortedSongs[1] || null;
        }

        return sortedSongs[0];
    }

    let reservationView = null;
    let reservationTimer = null;
    let reservationWrite = null;
    let playbackStartRequest = null;
    let autoPlay = null;

    function renderReservationView() {
        const playing = video.style.display === "block";
        reservationDisplay.hidden = !reservationView || playing;
        reservationDisplay.replaceChildren();

        if (reservationView && playing) {
            const numbers = reservationView.songs?.map(song => song.songNumber).join("/");
            setReservationTitle(reservationView.message ?? `[예약목록] ${numbers || "예약곡이 없습니다"}`);
            return;
        }

        setReservationTitle(null);
        if (!reservationView) return;

        const { songs, message } = reservationView;

        if (songs) {
            const heading = document.createElement("h2");
            heading.textContent = "《예약목록》";
            reservationDisplay.append(heading);
            if (songs.length) {
                const list = document.createElement("ol");
                for (const song of songs) {
                    const row = document.createElement("li");
                    row.textContent = `${song.songNumber} ${song.songName}`;
                    list.append(row);
                }
                reservationDisplay.append(list);
            } else if (!message) {
                reservationDisplay.append("예약곡이 없습니다");
            }
        }

        if (message) {
            const prompt = document.createElement("p");
            prompt.textContent = message;
            reservationDisplay.append(prompt);
        }
    }

    function showReservationView(view, timed = Boolean(view?.songs)) {
        clearTimeout(reservationTimer);
        reservationView = view;
        renderReservationView();
        if (timed) {
            reservationTimer = setTimeout(() => showReservationView(null), 10000);
        }
    }

    function showReservationError(error) {
        console.error("予約操作に失敗:", error);
        showReservationView({ mode: "error", message: "예약처리에 실패했습니다" }, true);
    }

    async function fetchReservations() {
        const response = await fetch("/reservations", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { reservations } = await response.json();
        return reservations;
    }

    async function showReservationList() {
        const loading = { mode: "loading", message: "예약정보수신중..." };
        showReservationView(loading);
        try {
            await playbackStartRequest;
            const reservations = await fetchReservations();
            if (reservationView === loading) showReservationView({ mode: "list", songs: reservations });
        } catch (error) {
            if (reservationView === loading) showReservationError(error);
        }
    }

    async function enterReservationNumber(number) {
        const message = number ? `[예약] 곡번호? ${number}` : "[예약] 곡번호?";
        if (number.length < 4) {
            showReservationView({ mode: "number", number, message });
            return;
        }

        const loading = { mode: "loading", adding: true, message };
        showReservationView(loading);
        try {
            const response = await fetch(`/song_info/${number}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const song = await response.json();
            if (reservationView !== loading) return;

            if (song?.songName) {
                showReservationView({
                    mode: "add",
                    number,
                    message: `[예약] ${number}:${song.songName}. [Y/N]`
                });
            } else {
                showReservationView({
                    mode: "number",
                    number: "",
                    message: "[예약] 곡번호? (곡을 찾을 수 없습니다)"
                });
            }
        } catch (error) {
            if (reservationView === loading) showReservationError(error);
        }
    }

    async function commitReservation(view) {
        const saving = { ...view, mode: "saving", message: "예약처리중..." };
        showReservationView(saving, false);
        const adding = view.mode === "add";
        const write = (async () => {
            await playbackStartRequest;
            if (adding) {
                return fetch("/reservations", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ songNumber: view.number })
                });
            }
            return fetch(`/reservations/${encodeURIComponent(view.target.id)}`, { method: "DELETE" });
        })();
        reservationWrite = write;

        try {
            const response = await write;
            if (!response.ok && (adding || response.status !== 404)) {
                throw new Error(`HTTP ${response.status}`);
            }
            if (reservationView !== saving) return;
            if (adding) showReservationView(null);
            else showReservationList();
        } catch (error) {
            if (reservationView === saving) showReservationError(error);
        } finally {
            reservationWrite = null;
        }
    }

    function handleReservationKey(event) {
        const key = event.key.toLowerCase();
        const view = reservationView;
        if (key === "backspace" || event.ctrlKey || event.metaKey || event.altKey) return false;
        if (!view && key !== "l" && !(key === "r" && playbackStartRequest)) return false;
        if (!/^[0-9rdlyn+-]$/.test(key) && key !== "escape" && key !== "enter") return false;

        event.preventDefault();
        if (event.repeat || reservationWrite) return true;

        if (key === "escape") {
            showReservationView(null);
        } else if (key === "l") {
            showReservationList();
        } else if (key === "r" && playbackStartRequest) {
            enterReservationNumber("");
        } else if (view?.mode === "number" && /^[0-9]$/.test(key)) {
            enterReservationNumber(view.number + key);
        } else if (view?.mode === "list" && key === "d" && view.songs.length) {
            showReservationView({ ...view, mode: "position", message: "[예약취소] 순번?" });
        } else if (view?.mode === "position" && /^[1-5]$/.test(key)) {
            const target = view.songs[Number(key) - 1];
            if (target) {
                showReservationView({
                    ...view,
                    mode: "delete",
                    target,
                    message: `[예약취소] ${target.songNumber}:${target.songName}. [Y/N]`
                });
            }
        } else if (view?.mode === "add" || view?.mode === "delete") {
            if (key === "y") commitReservation(view);
            if (key === "n") {
                showReservationView(view.songs ? { mode: "list", songs: view.songs } : null);
            }
        }
        return true;
    }

    function sendPlaybackEvent(eventType, reservationId) {
        return fetch(`/control/${eventType}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                songNumber: sessionState.inputNumber,
                pitch: sessionState.pitch,
                reservationId
            })
        }).catch(err => console.error(`Failed to send ${eventType}:`, err));
    }

    function createHistoryRecord(songNumber = sessionState.inputNumber, pitch = sessionState.pitch) {
        const createdAt = Math.floor(Date.now() / 1000);
        return fetch("/history/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                songNumber,
                pitch,
                created_at: createdAt
            })
        })
        .then(res => res.json())
        .then(data => data.docId)
        .catch(err => {
            console.error("履歴の新規作成エラー:", err);
        });
    }
    
    function updateHistory(status, docId = sessionState.historyDocId) {
        if (!docId) {
            console.warn("historyDocId が未設定のため、履歴更新をスキップ");
            return;
        }

        const createdAt = Math.floor(Date.now() / 1000);
        const payload = {
            status: status,
            created_at: createdAt
        };

        if (status === "playStarted") {
            payload.pitch = sessionState.pitch;  // pitchを追加
        }

        fetch(`/history/update/${docId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        })
        .catch(err => console.error(`履歴更新（${status}）失敗:`, err));
    }

    /* 起動画面 */
    function resetToStartup() {
        inputBox.style.color = "white";
        scrollBg.style.display = "none";
        showBanner(false);
        initVariables();
        getVersionInfo().then(() => {
            inputBox.innerHTML = `<p>${versionInfo.name}</p><p>Version ${versionInfo.version}</p><span class='lyrics'>${versionInfo.owner}</span>`;
            setBackground("static/background/title.png");
            audio.play();
            setTimeout(() => {
                setBackground("static/background/input_blank.png");
                inputBox.innerHTML = initialHTML;
                const selectSongMsg = document.getElementById("select-song");
                selectSongMsg.style.color = `color-mix(in srgb, white 30%, var(${getRandomColour()}) 70%)`;
                reloadBanner();
                showBanner(true);
            }, 5000);
        });
    }

    /* 選曲画面 */
    function resetToSelection() {
        stopPreview();
        inputBox.style.color = "white";
        initVariables();
        inputBox.innerHTML = initialHTML;
        const selectSongMsg = document.getElementById("select-song");
        selectSongMsg.style.color = `color-mix(in srgb, white 30%, var(${getRandomColour()}) 70%)`;
        scrollBg.style.display = "none";
        scrollingDiv.style.display = "none";
        updateTitleBarContent(sessionState.latestEvent? [defaultEventName, sessionState.latestEvent]: [defaultTitleBarMessage]);
        setBackground("static/background/input_blank.png");
        reloadBanner();
        showBanner(true);
    }

    async function afterTimer() {
        video.style.display = "none";
        inputBox.style.color = "white";
        setBackground("static/background/input_blank.png");
        inputBox.innerHTML = "예약정보수신중...";
        // sendPlaybackEvent("playEnded");
        initVariables();
    
        const next = await fetchNextReservedSong();
        const firstReservedSong = getFirstReservedSong(next.reserved_songs);
        if (firstReservedSong && firstReservedSong.songNumber) {
            sessionState.inputNumber = firstReservedSong.songNumber;
            checkSong();
        } else {
            resetToSelection();
        }
    };

    async function prepareReservedSong(songNumber, pending) {
        const song = await fetchSongInfo(songNumber);
        if (autoPlay !== pending) return;
        if (!song?.songName) throw new Error(`Song not found: ${songNumber}`);

        sessionState.inputNumber = songNumber;
        setSongInfo(song);
        showPitchSelection(true);
        playPreview(songNumber);
        return fetchVideoFile(songNumber, 0);
    }

    async function playNextReservation(startRequest) {
        const pending = { deadline: Date.now() + 10000 };
        autoPlay = pending;
        const waitingMessage = "다음곡 자동재생 대기중 · Esc로 취소";
        inputBox.textContent = "예약정보수신중... · Esc로 취소";

        try {
            await Promise.allSettled([startRequest, reservationWrite]);
            if (autoPlay !== pending) return;

            const [first] = await fetchReservations();
            if (autoPlay !== pending) return;
            if (!first?.songNumber) return;

            let songNumber = String(first.songNumber);
            inputBox.textContent = `${waitingMessage} (${songNumber})`;
            const [preparation] = await Promise.allSettled([
                prepareReservedSong(songNumber, pending),
                new Promise(resolve => setTimeout(resolve, Math.max(0, pending.deadline - Date.now())))
            ]);
            if (autoPlay !== pending) return;

            // Read the queue again in case the first reservation changed while waiting.
            await Promise.allSettled([reservationWrite]);
            if (autoPlay !== pending) return;
            const [current] = await fetchReservations();
            if (autoPlay !== pending) return;
            if (!current?.songNumber) return;

            let filename;
            if (String(current.songNumber) !== songNumber) {
                stopPreview();
                songNumber = String(current.songNumber);
                inputBox.textContent = `${waitingMessage} (${songNumber})`;
                filename = await prepareReservedSong(songNumber, pending);
                if (autoPlay !== pending) return;
            } else if (preparation.status === "fulfilled") {
                filename = preparation.value;
            } else {
                throw preparation.reason;
            }

            const docId = await createHistoryRecord(songNumber, 0);
            if (autoPlay !== pending) {
                if (docId) updateHistory("songCancelled", docId);
                return;
            }

            sessionState.historyDocId = docId;
            autoPlay = null;
            playVideo(filename, current.id);
        } catch (error) {
            console.error("予約曲の自動再生エラー:", error);
        } finally {
            if (autoPlay === pending) {
                autoPlay = null;
                resetToSelection();
            }
        }
    }

    function playSoundEffect(filename) {
        try {
            const sound = new Audio(`static/sounds/${filename}`);
            sound.play().catch(error => console.error("音声再生エラー:", error));
        } catch (error) {
            console.error("playSound() でエラー:", error);
        }
    }

    function formatSeconds(seconds) {
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = seconds % 60;
        const formattedSeconds = remainingSeconds.toString().padStart(2, '0');
        return `${minutes}:${formattedSeconds}`;
    }

    function setSongInfo(songInfo) {
        sessionState.songInfo = songInfo;
        let remarks_array = [];
        let lyricist = songInfo.lyricist || "";
        let composer = songInfo.composer || "";
        let lyricStart = highlightGreatLeaders(songInfo.lyricStart || "");
        sessionState.duration = formatSeconds(songInfo.duration);
    
        if (lyricist && composer) {
            if (lyricist === composer) {
                remarks_array.push(`<span class='border'>작사,작곡</span> ${lyricist}`);
            } else {
                remarks_array.push(`<span class='border'>작사</span> ${lyricist}`);
                remarks_array.push(`<span class='border'>작곡</span> ${composer}`);
            }
        } else if (lyricist) {
            remarks_array.push(`<span class='border'>작사</span> ${lyricist}`);
        } else if (composer) {
            remarks_array.push(`<span class='border'>작곡</span> ${composer}`);
        }

        if (songInfo.songKey) {
            remarks_array.push(`<span class='border'>조성</span> ${songInfo.songKey}`)
        };

        sessionState.remarks = lyricStart
            ? `<span class='lyrics fade-in'>♫ ${lyricStart}</span><br><span class='remarks'>${remarks_array.join(" ")}</span>`
            : `<span class='remarks'>${remarks_array.join(" ")}</span>`;
    }

    function fetchSongInfo(songNumber) {
        return fetch(`/song_info/${songNumber}`).then(response => response.json());
    }

    /* 曲存在確認、再生準備画面 */
    function checkSong() {
        if (sessionState.inputNumber.startsWith("98")) {
            const minutes = parseInt(sessionState.inputNumber.slice(2), 10);
            if (!isNaN(minutes)) {
                startTimerWithBGM(minutes);
                return;
            }
        }

        fetchSongInfo(sessionState.inputNumber)
            .then(data => {
                if (data && data.songName) {
                    setSongInfo(data);
                    createHistoryRecord().then(docId => {
                        if (sessionState.songInfo !== data) {
                            if (docId) updateHistory("songCancelled", docId);
                            return;
                        }
                        sessionState.historyDocId = docId;
                        showPitchSelection();
                        playPreview(sessionState.inputNumber);
                    });
                } else {
                    sessionState.inputNumber = "";
                    sessionState.songInfo = {};
                    inputBox.innerHTML = "<p class='large'>____</p>";
                }
            })
            .catch(error => console.error("曲リスト取得エラー:", error));
    }

    /* 休憩時の履歴表示 */
    function updateScrollingHistory() {
        fetch("/history")
            .then(res => res.json())
            .then(historyList => {
                const recentSongs = historyList.recent.slice(0, 5);
                const playedCount = `〈총연주곡수〉 ${historyList.totalCount} `;

                const text = playedCount + "〈최근 부른 노래〉" + recentSongs.map(item =>
                    `<span class='border'>${item.songNumber}</span> ${highlightGreatLeaders(item.songTitle)}`
                ).join(" / ");

                scrollingDiv.innerHTML = text;
                scrollBg.style.display = "block";
                scrollingDiv.style.display = "block";
            })
            .catch(err => console.error("履歴取得エラー:", err));
    }

    /* 休憩タイマー */
    function startTimerWithBGM(minutes) {
        const totalSeconds = minutes * 60;
        let remainingSeconds = totalSeconds;

        showBanner(false);

        inputBox.innerHTML = `<p class='song-name'>휴식시간</p><p class='large'>${minutes}분</p>`;

        fetch("/bgm_list")
            .then(res => res.json())
            .then(fileList => {
                if (!Array.isArray(fileList) || fileList.length === 0) {
                    console.error("BGM音源がありません");
                    return;
                }

                fileList = fileList.sort(() => Math.random() - 0.5);

                let currentIndex = 0;
                sessionState.currentPreviewAudio = new Audio(`/bgm/${fileList[currentIndex]}`);
                sessionState.currentPreviewAudio.volume = 0.3;
                sessionState.currentPreviewAudio.play();
                updateScrollingHistory();

                const playNext = () => {
                    currentIndex = (currentIndex + 1) % fileList.length;
                    sessionState.currentPreviewAudio.src = `/bgm/${fileList[currentIndex]}`;
                    sessionState.currentPreviewAudio.play();
                };

                sessionState.currentPreviewAudio.addEventListener("ended", playNext);

                sessionState.countdown = setInterval(() => {
                    remainingSeconds--;
                    inputBox.innerHTML = `<p class='song-name'>휴식시간</p><p class='large'>${Math.floor(remainingSeconds / 60)}:${(remainingSeconds % 60).toString().padStart(2, '0')}</p>`;
                    if (remainingSeconds <= 0) {
                        clearInterval(sessionState.countdown);
                        sessionState.countdown = null;
                        sessionState.currentPreviewAudio.pause();
                        sessionState.currentPreviewAudio = null;
                        inputBox.innerHTML = "<p>휴식시간이 다 됐습니다</p>";
                        setTimeout(afterTimer, 3000);
                    }
                }, 1000);
            });
    }

    /* 再生準備画面の文字情報 */
    function generateSongSelectedHTML() {
        const pitchDisplay = sessionState.pitch > 0 ? `+${sessionState.pitch}` : sessionState.pitch.toString();
        return `<p>${sessionState.inputNumber}</p><p class='song-name'>${highlightGreatLeaders(sessionState.songInfo.songName)}</p><p>${sessionState.remarks}</p><p>${sessionState.duration} | 음정 ${pitchDisplay}</p>`;
    }

    /* 再生準備画面 */
    function showPitchSelection(waitingForAutoPlay = false) {
        setBackground("static/background/input_blank.png");
        const guidance = waitingForAutoPlay
            ? "<p class='remarks'>다음곡 자동재생 대기중 · Esc로 취소</p>"
            : "";
        inputBox.innerHTML = generateSongSelectedHTML() + guidance;
        showBanner(false);
    }

    function stopPreview() {
        if (sessionState.currentPreviewAudio) {
            sessionState.currentPreviewAudio.pause();
            sessionState.currentPreviewAudio.currentTime = 0;
            sessionState.currentPreviewAudio = null;
        }
    }

    function playPreview(songNumber, pitch = 0, start = null, duration = 8) {
        if (sessionState.currentPreviewAudio) {
            stopPreview();
        }

        const params = new URLSearchParams();
        params.set("pitch", pitch);
        if (start !== null) params.set("start", start);
        if (duration !== null) params.set("duration", duration);
    
        const previewAudio = new Audio(`/preview/${songNumber}?${params.toString()}`);
        previewAudio.volume = 0.5;
        previewAudio.play().catch(error => console.error("プレビュー音声再生エラー:", error));

        sessionState.currentPreviewAudio = previewAudio;
    }

    /* 動画問い合わせ */
    function startConversion() {
        inputBox.innerHTML += "<p class='lyrics blink-fast' style='background:white;'>내리적재중...Downloading Video</p>"
        if (sessionState.pitch !== 0) {
            if (sessionState.currentPreviewAudio) {
                stopPreview();
            };
            sessionState.currentPreviewAudio = new Audio("static/sounds/wait2.mp3");
            sessionState.currentPreviewAudio.play().catch(error => console.error("変換中音声再生エラー:", error));;
        };
        fetchVideoFile(sessionState.inputNumber, sessionState.pitch)
            .then(filename => playVideo(filename))
            .catch(error => console.error("変換リクエストエラー:", error));
    }

    async function fetchVideoFile(songNumber, pitch) {
        const response = await fetch("/convert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ song_number: songNumber, pitch })
        });
        const data = await response.json();
        if (!response.ok || !data.processed_file) {
            throw new Error(data.error || `HTTP ${response.status}`);
        }
        return data.processed_file;
    }

    /* 再生開始 */
    function playVideo(filename, reservationId) {
        if (sessionState.currentPreviewAudio) {
            stopPreview();
        };

        showBanner(false);

        document.body.style.backgroundImage = "none";
        inputBox.innerHTML = "";
        inputBox.style.color = "transparent";
        video.src = filename;
        video.style.display = "block";
        const playingSong = sessionState.songInfo;
        const nowPlayingTitle = highlightGreatLeaders(addSpacesIfShort(playingSong.songName));
        updateTitleBarContent([nowPlayingTitle, defaultTitleBarMessage]);
        renderReservationView();

        fetchNextReservedSong().then(next => {
            const nextDisplaySong = getNextDisplayReservedSong(next.reserved_songs, sessionState.inputNumber);
            if (!nextDisplaySong || !nextDisplaySong.songNumber) {
                return;
            }

            fetchSongNameByNumber(nextDisplaySong.songNumber).then(nextSongName => {
                if (!nextSongName || sessionState.songInfo !== playingSong || video.style.display !== "block") {
                    return;
                }
                const nextSongTitle = `다음곡: ${highlightGreatLeaders(nextSongName)}`;
                updateTitleBarContent([nowPlayingTitle, nextSongTitle, defaultTitleBarMessage]);
            });
        });

        video.play().then(() => {
            if (sessionState.songInfo !== playingSong || video.style.display !== "block") return;
            playbackStartRequest = sendPlaybackEvent("playStarted", reservationId);
            updateHistory("playStarted");
            video.onended = () => {
                const startRequest = playbackStartRequest;
                playbackStartRequest = null;
                video.style.display = "none";
                updateTitleBarContent(sessionState.latestEvent? [defaultEventName, sessionState.latestEvent]: [defaultTitleBarMessage]);
                if (reservationView?.adding || ["number", "add"].includes(reservationView?.mode)) {
                    showReservationView(null);
                } else {
                    renderReservationView();
                }
                inputBox.style.color = "white";
                setBackground("static/background/input_blank.png");
                updateHistory("playFinished");
                initVariables();
                playNextReservation(startRequest);
            };
        }).catch(err => {
            console.error("動画再生エラー:", err);
            if (reservationId && sessionState.songInfo === playingSong) {
                updateHistory("songCancelled");
                video.style.display = "none";
                renderReservationView();
                resetToSelection();
            }
        });
    }

    /* 右上の時計 */
    function updateClock() {
        const now = new Date();
        const hours = now.getHours().toString().padStart(2, '0');
        const minutes = now.getMinutes().toString().padStart(2, '0');
        const seconds = now.getSeconds().toString().padStart(2, '0');
        document.getElementById('clock').textContent = `${hours}:${minutes}:${seconds}`;
    }

    setInterval(updateClock, 1000);
    getEventInfo();
    updateTitleBarContent(sessionState.latestEvent? [defaultEventName, sessionState.latestEvent]: [defaultTitleBarMessage]);
    updateClock();

    startButton.addEventListener("click", () => {
        showReservationView(null);
        startButton.style.display = "none";
        launchImg.style.display = "none";
        resetToStartup();
    });

    /* キーバインド */
    document.addEventListener("keydown", (event) => {
        if (autoPlay && event.key === "Escape") {
            event.preventDefault();
            autoPlay = null;
            showReservationView(null);
            resetToSelection();
            return;
        }
        if (handleReservationKey(event)) return;
        if (autoPlay && event.key !== "Backspace") return;

        if (event.key === "Backspace") {
            autoPlay = null;
            playbackStartRequest = null;
            if (sessionState.countdown !== null) {
                clearInterval(sessionState.countdown);
                sessionState.countdown = null;
            }
            if (!video.paused && video.currentTime > 0) {
                video.pause();
                updateHistory("playAborted");
            } else if (sessionState.inputNumber.length === 4 && !video.src) {
                updateHistory("songCancelled");
            }
            
            video.currentTime = 0;
            video.style.display = "none";
            resetToSelection();
            showReservationView(null);
        }

        if (event.key >= "0" && event.key <= "9" && sessionState.inputNumber.length < 4) {
            sessionState.inputNumber += event.key;
            inputBox.innerHTML = `<p class='large'>${"____".slice(sessionState.inputNumber.length) + sessionState.inputNumber}</p>`;
            playSoundEffect(`${event.key}.mp3`);
            showBanner(false);
            if (sessionState.inputNumber.length === 4) {
                checkSong();
            }
        } else if (event.key === "+" && sessionState.pitch < 8) {
            sessionState.pitch++;
            inputBox.innerHTML = generateSongSelectedHTML();
            playSoundEffect(`plus.mp3`);
            playPreview(sessionState.inputNumber, sessionState.pitch);
        } else if (event.key === "-" && sessionState.pitch > -8) {
            sessionState.pitch--;
            inputBox.innerHTML = generateSongSelectedHTML();
            playSoundEffect(`minus.mp3`);
            playPreview(sessionState.inputNumber, sessionState.pitch);
        } else if (event.key === "Enter" && sessionState.inputNumber.length === 4) {
            startConversion();
            playSoundEffect("enter.mp3");
        }
    });

});

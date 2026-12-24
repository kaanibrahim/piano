// The twelve notes in an octave. "file" matches the names in the audio folder.
const NOTES = [
    { file: "C", name: "C" },
    { file: "Db", name: "C♯", flat: "D♭" },
    { file: "D", name: "D" },
    { file: "Eb", name: "D♯", flat: "E♭" },
    { file: "E", name: "E" },
    { file: "F", name: "F" },
    { file: "Gb", name: "F♯", flat: "G♭" },
    { file: "G", name: "G" },
    { file: "Ab", name: "G♯", flat: "A♭" },
    { file: "A", name: "A" },
    { file: "Bb", name: "A♯", flat: "B♭" },
    { file: "B", name: "B" },
];

const piano = document.getElementById("piano");
const noteText = document.getElementById("note");
const rangeText = document.getElementById("range");
const lowerButton = document.getElementById("lower");
const higherButton = document.getElementById("higher");

// Phones held upright show one octave, everything else shows two and a bit.
const smallScreen = window.matchMedia("(max-width: 599px)");
const LOWEST_OCTAVE = 1;
let keyCount;
let octave;


// ---------- SOUND ----------

const audioContext = new (window.AudioContext || window.webkitAudioContext)();
const sounds = {};

// The recordings are quiet, so turn them up. The compressor stops big chords distorting.
const volume = audioContext.createGain();
const limiter = audioContext.createDynamicsCompressor();
volume.gain.value = 4;
volume.connect(limiter);
limiter.connect(audioContext.destination);

// Lets the piano be heard on an iPhone that is switched to silent.
if (navigator.audioSession) {
    navigator.audioSession.type = "playback";
}

function loadSound(id) {
    if (id in sounds) return;
    sounds[id] = null;
    fetch("audio/" + id + ".mp3")
        .then((response) => {
            if (!response.ok) throw new Error("HTTP " + response.status);
            return response.arrayBuffer();
        })
        .then((data) => new Promise((resolve, reject) => audioContext.decodeAudioData(data, resolve, reject)))
        .then((sound) => { sounds[id] = sound; })
        .catch(() => { delete sounds[id]; }); // try again next time this octave is shown
}

function playSound(id) {
    if (!sounds[id]) {
        // Not loaded yet, or the page was opened straight from a folder, where fetch is blocked.
        new Audio("audio/" + id + ".mp3").play().catch(() => {});
        return;
    }
    const source = audioContext.createBufferSource();
    source.buffer = sounds[id];
    source.connect(volume);
    source.start();
}

// Browsers keep sound off until the first tap or key press.
// On touchscreens that only counts when the finger lifts, so listen for that too.
function wakeSound() {
    if (audioContext.state !== "running") {
        audioContext.resume().catch(() => {});
    }
}
["pointerdown", "pointerup", "touchend", "click", "keydown"].forEach((type) => {
    document.addEventListener(type, wakeSound, true);
});


// ---------- DRAWING THE KEYS ----------

function drawPiano() {
    releaseAll();
    piano.innerHTML = "";
    let whiteKeys = 0;

    for (let i = 0; i < keyCount; i++) {
        const note = NOTES[i % 12];
        const number = octave + Math.floor(i / 12);
        const key = document.createElement("button");
        key.type = "button";
        key.dataset.note = note.file + number;
        key.dataset.name = note.name + number + (note.flat ? " / " + note.flat + number : "");
        key.setAttribute("aria-label", key.dataset.name.replace(/♯/g, " sharp ").replace(/♭/g, " flat "));

        if (note.flat) {
            key.className = "key black-key";
            key.style.setProperty("--position", whiteKeys);
        } else {
            key.className = "key white-key";
            whiteKeys++;
        }

        const label = note.flat ? note.name + "<br>" + note.flat : note.name + (note.name === "C" ? number : "");
        key.innerHTML = `<span class="label">${label}</span>`;

        piano.appendChild(key);
        loadSound(key.dataset.note);
    }

    piano.style.setProperty("--white-keys", whiteKeys);
    rangeText.textContent = piano.firstChild.dataset.name + " to " + piano.lastChild.dataset.name;
    lowerButton.disabled = octave <= LOWEST_OCTAVE;
    higherButton.disabled = octave >= highestOctave();
}

// The recordings stop at C8.
function highestOctave() {
    return smallScreen.matches ? 7 : 5;
}

function changeOctave(step) {
    const next = Math.min(highestOctave(), Math.max(LOWEST_OCTAVE, octave + step));
    if (next === octave) return;
    octave = next;
    drawPiano();
}

function fitToScreen() {
    keyCount = smallScreen.matches ? 13 : 29;
    octave = smallScreen.matches ? 4 : 3;
    drawPiano();
}


// ---------- PLAYING ----------

// What is holding each key down: a finger or the mouse.
const held = new Map();

function press(holder, key) {
    release(holder);
    held.set(holder, key);
    key.classList.add("pressed");
    noteText.textContent = key.dataset.name;
    playSound(key.dataset.note);
}

function release(holder) {
    const key = held.get(holder);
    held.delete(holder);
    // Two fingers can share a key, so only lift it when the last one leaves.
    if (key && ![...held.values()].includes(key)) {
        key.classList.remove("pressed");
    }
}

function releaseAll() {
    [...held.keys()].forEach(release);
}

// Mouse and touch. Sliding across the keys plays each one.
piano.addEventListener("pointerdown", (event) => {
    const key = event.target.closest(".key");
    if (key && event.button === 0) press(event.pointerId, key);
});

document.addEventListener("pointermove", (event) => {
    if (!held.has(event.pointerId)) return;
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const key = under && under.closest(".key");
    if (key && key !== held.get(event.pointerId)) press(event.pointerId, key);
});

document.addEventListener("pointerup", (event) => release(event.pointerId));
document.addEventListener("pointercancel", (event) => release(event.pointerId));
piano.addEventListener("contextmenu", (event) => event.preventDefault());

// Enter, Space and screen readers send a click with no pointer behind it.
piano.addEventListener("click", (event) => {
    const key = event.target.closest(".key");
    if (!key || event.detail !== 0) return;
    press("click", key);
    setTimeout(() => {
        if (held.get("click") === key) release("click");
    }, 150);
});

window.addEventListener("blur", releaseAll);

// Change octave as soon as a finger lands. Phones can drop the click when a tap
// comes straight after a slide, so click is only used for Enter, Space and screen readers.
[[lowerButton, -1], [higherButton, 1]].forEach(([button, step]) => {
    button.addEventListener("pointerdown", (event) => {
        if (event.button === 0) changeOctave(step);
    });
    button.addEventListener("click", (event) => {
        if (event.detail === 0) changeOctave(step);
    });
});
smallScreen.addEventListener("change", fitToScreen);

fitToScreen();

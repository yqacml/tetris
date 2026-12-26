(function () {
  "use strict";

  var STORAGE_KEY = "tetris_muted";
  var ctx = null;
  var muted = false;

  try {
    muted = window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch (e) {
    muted = false;
  }

  function ensureContext() {
    if (ctx) {
      return ctx;
    }
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        return null;
      }
      ctx = new AudioCtx();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    if (muted) {
      return;
    }
    var ac = ensureContext();
    if (!ac) {
      return;
    }
    try {
      if (ac.state === "suspended") {
        ac.resume();
      }
    } catch (e) {
      // Ignore audio resume errors
    }
  }

  function isMuted() {
    return muted;
  }

  function setMuted(value) {
    muted = Boolean(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
    } catch (e) {
      // Ignore storage errors
    }
    if (!muted) {
      unlock();
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function playTone(opts) {
    if (muted) {
      return;
    }
    var ac = ensureContext();
    if (!ac) {
      return;
    }
    try {
      if (ac.state === "suspended") {
        ac.resume();
      }
      var now = ac.currentTime + (opts.delay || 0);
      var duration = opts.duration || 0.08;
      var osc = ac.createOscillator();
      var gain = ac.createGain();

      osc.type = opts.type || "sine";
      osc.frequency.setValueAtTime(opts.freq || 440, now);
      if (typeof opts.endFreq === "number") {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + duration);
      }

      var volume = typeof opts.volume === "number" ? opts.volume : 0.1;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.01, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (e) {
      // Ignore synthesis errors
    }
  }

  function move() {
    playTone({ type: "triangle", freq: 240, endFreq: 210, duration: 0.04, volume: 0.045 });
  }

  function rotate() {
    playTone({ type: "sine", freq: 420, endFreq: 560, duration: 0.06, volume: 0.065 });
  }

  function softDrop() {
    playTone({ type: "triangle", freq: 180, endFreq: 145, duration: 0.03, volume: 0.03 });
  }

  function hardDrop() {
    playTone({ type: "triangle", freq: 210, endFreq: 68, duration: 0.11, volume: 0.12 });
    playTone({ type: "sine", freq: 110, endFreq: 48, duration: 0.09, volume: 0.1 });
  }

  function lock() {
    playTone({ type: "square", freq: 140, endFreq: 95, duration: 0.045, volume: 0.035 });
  }

  function hold() {
    playTone({ type: "sine", freq: 330, endFreq: 440, duration: 0.065, volume: 0.06 });
    playTone({ type: "sine", freq: 495, endFreq: 660, duration: 0.07, delay: 0.045, volume: 0.05 });
  }

  function clear(lines, isBackToBack) {
    if (lines === 4) {
      var tetrisNotes = [523.25, 659.25, 783.99, 1046.5];
      if (isBackToBack) {
        tetrisNotes.push(1318.5);
      }
      tetrisNotes.forEach(function (freq, idx) {
        playTone({
          type: "triangle",
          freq: freq,
          duration: 0.18,
          delay: idx * 0.055,
          volume: 0.11
        });
      });
      return;
    }

    var notesByLines = {
      1: [440, 554.37],
      2: [493.88, 622.25, 739.99],
      3: [523.25, 659.25, 783.99, 987.77]
    };
    var notes = notesByLines[lines] || notesByLines[1];
    notes.forEach(function (freq, idx) {
      playTone({
        type: "triangle",
        freq: freq,
        duration: 0.12,
        delay: idx * 0.045,
        volume: 0.09
      });
    });
  }

  function levelUp() {
    var notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach(function (freq, idx) {
      playTone({
        type: "sine",
        freq: freq,
        duration: 0.14,
        delay: idx * 0.06,
        volume: 0.09
      });
    });
  }

  function gameOver() {
    var notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach(function (freq, idx) {
      playTone({
        type: "sawtooth",
        freq: freq,
        endFreq: freq * 0.94,
        duration: 0.2,
        delay: idx * 0.11,
        volume: 0.055
      });
    });
  }

  window.TetrisAudio = {
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    unlock: unlock,
    move: move,
    rotate: rotate,
    softDrop: softDrop,
    hardDrop: hardDrop,
    lock: lock,
    hold: hold,
    clear: clear,
    levelUp: levelUp,
    gameOver: gameOver
  };
})();

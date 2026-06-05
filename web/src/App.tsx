import NoSleep from "nosleep.js";
import { useEffect, useState } from "react";
import { useLongPress } from "use-long-press";

// Custom remote controller features added by Piyushdas1624

import { Action, usePeer } from "./usePeer";

const noSleep = new NoSleep();

if (!noSleep.isEnabled) {
  console.log("No sleep enabled");
  noSleep.enable();
}

type Mode = "default" | "shake" | "backtap" | "bluetooth";

function App() {
  const { connectWrapper, sendMessage, status } = usePeer();
  const [showSettings, setShowSettings] = useState(false);
  const [mode, setModeState] = useState<Mode>(() => {
    return (localStorage.getItem("mobslide-mode") as Mode) || "default";
  });

  const setMode = (newMode: Mode) => {
    setModeState(newMode);
    localStorage.setItem("mobslide-mode", newMode);
  };

  useEffect(() => {
    async function init() {
      const params = new URLSearchParams(window.location.search);
      const address = params.get("id");
      if (!address) {
        alert("Wrong address, please scan again.");
      } else {
        connectWrapper(address);
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Request motion permission if needed
  const requestMotionPermission = async (): Promise<boolean> => {
    if (
      typeof DeviceMotionEvent !== "undefined" &&
      typeof (DeviceMotionEvent as any).requestPermission === "function"
    ) {
      try {
        const state = await (DeviceMotionEvent as any).requestPermission();
        return state === "granted";
      } catch (e) {
        console.error("Permission request failed:", e);
        return false;
      }
    }
    return true; // Granted or not required (Android)
  };

  // Motion Sensor Listener for Shake and Back Tap
  useEffect(() => {
    if (mode !== "shake" && mode !== "backtap") return;

    let lastZ = 0;
    let lastTapDetectionTime = 0;
    let tapTimes: number[] = [];

    let lastX = 0, lastY = 0;
    let lastShakeTime = 0;
    const SHAKE_THRESHOLD = 15; // m/s^2 change

    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.acceleration || event.accelerationIncludingGravity;
      if (!acc) return;

      const now = Date.now();

      // --- Shake Detection ---
      if (mode === "shake" && acc.x !== null && acc.y !== null && acc.z !== null) {
        const x = acc.x;
        const y = acc.y;
        const z = acc.z;

        const deltaX = Math.abs(x - lastX);
        const deltaY = Math.abs(y - lastY);
        const deltaZ = Math.abs(z - lastZ);

        if ((deltaX > SHAKE_THRESHOLD || deltaY > SHAKE_THRESHOLD || deltaZ > SHAKE_THRESHOLD) && (now - lastShakeTime > 1200)) {
          lastShakeTime = now;
          sendMessage({ action: Action.PG_DN }); // Next slide
        }
        lastX = x;
        lastY = y;
        lastZ = z;
      }

      // --- Back Tap Detection ---
      if (mode === "backtap" && acc.z !== null) {
        const z = acc.z;
        const deltaZ = Math.abs(z - lastZ);
        lastZ = z;

        if (deltaZ > 5.5) { // Spike threshold
          if (now - lastTapDetectionTime > 150) {
            lastTapDetectionTime = now;
            tapTimes.push(now);
            tapTimes = tapTimes.filter((t) => now - t < 1200);

            // Triple Tap -> Previous
            if (tapTimes.length >= 3 && (tapTimes[tapTimes.length - 1] - tapTimes[tapTimes.length - 3] < 800)) {
              tapTimes = [];
              sendMessage({ action: Action.PG_UP }); // Previous slide
            } 
            // Double Tap -> Next
            else if (tapTimes.length >= 2 && (tapTimes[tapTimes.length - 1] - tapTimes[tapTimes.length - 2] < 450)) {
              setTimeout(() => {
                if (tapTimes.length > 0) {
                  tapTimes = [];
                  sendMessage({ action: Action.PG_DN }); // Next slide
                }
              }, 300);
            }
          }
        }
      }
    };

    window.addEventListener("devicemotion", handleMotion);
    return () => {
      window.removeEventListener("devicemotion", handleMotion);
    };
  }, [mode, sendMessage]);

  // Bluetooth / Earbud Controls Listener (Media Session API)
  useEffect(() => {
    if (mode !== "bluetooth") return;

    const audio = new Audio("data:audio/wav;base64,UklGRjIAAABXQVZFZm10IBIAAAABAAEAQB8AAEAfAAABAAgAAABmYWN0BAAAAAAAAABkYXRhAAAAAA==");
    audio.loop = true;

    // Start silent audio
    audio.play().catch((e) => console.log("Audio play failed:", e));

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: "mobslide Controller",
        artist: "Presentation Remote",
        album: "Active Session",
      });

      navigator.mediaSession.setActionHandler("play", () => {
        sendMessage({ action: Action.PG_DN });
        audio.play().catch(() => {});
      });

      navigator.mediaSession.setActionHandler("pause", () => {
        sendMessage({ action: Action.PG_DN });
        audio.play().catch(() => {});
      });

      navigator.mediaSession.setActionHandler("nexttrack", () => {
        sendMessage({ action: Action.PG_DN });
      });

      navigator.mediaSession.setActionHandler("previoustrack", () => {
        sendMessage({ action: Action.PG_UP });
      });
    }

    return () => {
      audio.pause();
      if ("mediaSession" in navigator) {
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
        navigator.mediaSession.setActionHandler("nexttrack", null);
        navigator.mediaSession.setActionHandler("previoustrack", null);
      }
    };
  }, [mode, sendMessage]);

  const handleModeChange = async (targetMode: Mode) => {
    if (targetMode === "shake" || targetMode === "backtap") {
      const allowed = await requestMotionPermission();
      if (!allowed) {
        alert("Motion sensor permission is required for shake / back tap.");
        return;
      }
    }
    setMode(targetMode);
  };

  const nextButtonBind = useLongPress(() => {
    sendMessage({ action: Action.F5 });
  });

  const prevButtonBind = useLongPress(() => {
    sendMessage({ action: Action.ESC });
  });

  if (status !== "CONNECTED") {
    return (
      <div className="flex flex-col gap-5 w-[100vw] h-[100vh] items-center justify-center">
        <span className="text-lg font-bold">{status}</span>
        <span className="loading loading-spinner w-[80px]"></span>
      </div>
    );
  }

  // --- Settings View ---
  if (showSettings) {
    return (
      <div className="w-full h-[100vh] bg-base-100 flex flex-col p-6 overflow-y-auto">
        <div className="flex items-center gap-4 mb-8">
          <button
            className="btn btn-ghost btn-circle"
            onClick={() => setShowSettings(false)}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
              />
            </svg>
          </button>
          <h1 className="text-2xl font-bold">Settings</h1>
        </div>

        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold opacity-70">Active Control Mode</h2>

          {/* Option: Default */}
          <div
            className={`card bg-base-200 border-2 ${
              mode === "default" ? "border-primary" : "border-transparent"
            } cursor-pointer p-4 transition-all`}
            onClick={() => handleModeChange("default")}
          >
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-md">Default Only</h3>
                <p className="text-xs opacity-60">Use on-screen buttons to control slides.</p>
              </div>
              <input
                type="radio"
                name="control-mode"
                className="radio radio-primary"
                checked={mode === "default"}
                onChange={() => handleModeChange("default")}
              />
            </div>
          </div>

          {/* Option: Shake */}
          <div
            className={`card bg-base-200 border-2 ${
              mode === "shake" ? "border-primary" : "border-transparent"
            } cursor-pointer p-4 transition-all`}
            onClick={() => handleModeChange("shake")}
          >
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-md">Default + Shake Control</h3>
                <p className="text-xs opacity-60">Shake the phone gently to go to the next slide.</p>
              </div>
              <input
                type="radio"
                name="control-mode"
                className="radio radio-primary"
                checked={mode === "shake"}
                onChange={() => handleModeChange("shake")}
              />
            </div>
          </div>

          {/* Option: Back Tap */}
          <div
            className={`card bg-base-200 border-2 ${
              mode === "backtap" ? "border-primary" : "border-transparent"
            } cursor-pointer p-4 transition-all`}
            onClick={() => handleModeChange("backtap")}
          >
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-md">Default + Back Tap Control</h3>
                <p className="text-xs opacity-60">Double tap phone back to go Next, triple tap for Previous.</p>
              </div>
              <input
                type="radio"
                name="control-mode"
                className="radio radio-primary"
                checked={mode === "backtap"}
                onChange={() => handleModeChange("backtap")}
              />
            </div>
          </div>

          {/* Option: Bluetooth */}
          <div
            className={`card bg-base-200 border-2 ${
              mode === "bluetooth" ? "border-primary" : "border-transparent"
            } cursor-pointer p-4 transition-all`}
            onClick={() => handleModeChange("bluetooth")}
          >
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-md">Default + Bluetooth Earbuds</h3>
                <p className="text-xs opacity-60">Use earbud media buttons (Play/Pause, Next/Prev) to change slides.</p>
              </div>
              <input
                type="radio"
                name="control-mode"
                className="radio radio-primary"
                checked={mode === "bluetooth"}
                onChange={() => handleModeChange("bluetooth")}
              />
            </div>
          </div>
        </div>

        <button
          className="btn btn-primary mt-8 w-full"
          onClick={() => setShowSettings(false)}
        >
          Save & Back
        </button>
      </div>
    );
  }

  // --- Main Clicker View ---
  return (
    <div className="w-full h-[100vh] relative bg-base-100 flex flex-col items-center justify-between py-12 px-6">
      {/* Top Bar with Settings gear and Mode indicator */}
      <div className="w-full flex justify-between items-center px-4 absolute top-4">
        <span className="badge badge-accent badge-sm uppercase tracking-wider font-semibold">
          {mode === "default" ? "Standard" : `${mode} active`}
        </span>
        <button
          className="btn btn-ghost btn-circle"
          onClick={() => setShowSettings(true)}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.43l-1.003.828c-.293.241-.438.613-.43.992a7.723 7.723 0 010 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.43l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.991l-1.004-.827a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.28z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
            />
          </svg>
        </button>
      </div>

      <div className="flex flex-col gap-1 items-center h-full w-full justify-center mt-12">
        {/* PC Volume controls */}
        <div className="flex gap-4 items-center mb-8">
          <button
            className="btn btn-circle btn-lg w-[80px] h-[80px]"
            onClick={() => sendMessage({ action: Action.VOL_UP })}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-8 h-8"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 4.5v15m7.5-7.5h-15"
              />
            </svg>
          </button>
          <button
            className="btn btn-circle btn-lg w-[80px] h-[80px]"
            onClick={() => sendMessage({ action: Action.VOL_DN })}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-8 h-8"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19.5 12h-15"
              />
            </svg>
          </button>
        </div>

        {/* Next and Previous Slide controls */}
        <div className="flex flex-col gap-6 items-center w-full max-w-xs">
          <button
            {...nextButtonBind()}
            onClick={() => sendMessage({ action: Action.PG_DN })} // next
            className="btn btn-primary btn-circle w-[160px] h-[160px] shadow-lg shadow-primary/20"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              className="w-12 h-12"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 15.75l7.5-7.5 7.5 7.5"
              />
            </svg>
          </button>
          <button
            {...prevButtonBind()}
            onClick={() => sendMessage({ action: Action.PG_UP })} // prev
            className="btn btn-secondary btn-circle w-[90px] h-[90px] shadow-md shadow-secondary/20"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              className="w-8 h-8"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19.5 8.25l-7.5 7.5-7.5-7.5"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

export default App;


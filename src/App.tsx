import { useCallback, useEffect, useState } from "react";
import { MotionConfig, motion } from "framer-motion";
import Hero from "./components/Hero";
import Nav from "./components/Nav";
import Fragmentation from "./components/Fragmentation";
import Floor from "./components/Floor";
import Connection from "./components/Connection";
import OperationalPicture from "./components/OperationalPicture";
import Risk from "./components/Risk";
import Communication from "./components/Communication";
import Intelligence from "./components/Intelligence";
import Roles from "./components/Roles";
import Loop from "./components/Loop";
import Finale from "./components/Finale";
import CommandCenter from "./components/CommandCenter";

type Phase = "story" | "entering" | "command";

/* #command opens the Command Center directly: a fast path for the presenter
   and a link that survives a reload. */
const wantsCommand = () => typeof window !== "undefined" && window.location.hash === "#command";

export default function App() {
  const [phase, setPhase] = useState<Phase>(() => (wantsCommand() ? "command" : "story"));
  const [origin, setOrigin] = useState({ x: 0, y: 0, scrollY: 0 });

  const enter = useCallback((x: number, y: number) => {
    setOrigin({ x, y, scrollY: window.scrollY });
    setPhase("entering");
  }, []);

  useEffect(() => {
    const onHash = () => setPhase(wantsCommand() ? "command" : "story");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (phase === "command" && !wantsCommand()) history.replaceState(null, "", "#command");
  }, [phase]);

  useEffect(() => {
    if (phase !== "entering") return;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => {
      setPhase("command");
      document.body.style.overflow = "";
    }, 1500);
    return () => clearTimeout(t);
  }, [phase]);

  const exit = () => {
    history.replaceState(null, "", window.location.pathname + window.location.search);
    setPhase("story");
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight)));
  };

  const R = typeof window !== "undefined" ? Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y)) + 60 : 2000;
  const showStory = phase !== "command";

  return (
    <MotionConfig reducedMotion="user">
      {showStory && (
        <>
          <a href="#command" className="skip-link mono">
            Skip to the Command Center
          </a>
          <Nav onEnter={enter} />
          <motion.main
            className="grain relative"
            initial={false}
            animate={phase === "entering" ? { scale: 1.35 } : undefined}
            transition={{ duration: 1.4, ease: [0.7, 0, 0.3, 1] }}
            style={{ transformOrigin: `${origin.x}px ${origin.y + origin.scrollY}px` }}
          >
            <Hero />
            <Floor />
            <Fragmentation />
            <Connection />
            <OperationalPicture onEnter={enter} />
            <Risk />
            <Communication />
            <Intelligence />
            <Roles />
            <Loop />
            <Finale onEnter={enter} />
          </motion.main>
        </>
      )}

      {phase !== "story" && (
        <>
          <motion.div
            className="fixed inset-0 z-[100]"
            initial={{ clipPath: `circle(0px at ${origin.x}px ${origin.y}px)` }}
            animate={{ clipPath: `circle(${R}px at ${origin.x}px ${origin.y}px)` }}
            transition={{ duration: 1.25, delay: 0.2, ease: [0.7, 0, 0.2, 1] }}
          >
            <CommandCenter onExit={exit} />
          </motion.div>
          {phase === "entering" && (
            <motion.div
              className="pointer-events-none fixed z-[110] rounded-full border-2 border-amber"
              style={{ left: origin.x - 50, top: origin.y - 50, width: 100, height: 100 }}
              initial={{ scale: 0, opacity: 1 }}
              animate={{ scale: (R * 2) / 100, opacity: [1, 1, 0] }}
              transition={{ duration: 1.25, delay: 0.2, ease: [0.7, 0, 0.2, 1] }}
            />
          )}
        </>
      )}
    </MotionConfig>
  );
}

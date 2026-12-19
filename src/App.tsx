import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { MotionConfig, motion } from "framer-motion";
import { useLocation, useNavigate } from "react-router";

/* Two downloads: a visitor to the story does not wait for the product, nor the
   other way round. The product is fetched while the story is being read. */
const Story = lazy(() => import("./Story"));
const product = () => import("./app/Gate");
const Gate = lazy(product);

type Phase = "story" | "entering" | "command";

/* The story lives at / and the product at /app. Entering plays the transition
   while the address has already changed, so a reload stays in the product. */
export default function App() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const inApp = pathname.startsWith("/app");
  const [entering, setEntering] = useState(false);
  const phase: Phase = entering ? "entering" : inApp ? "command" : "story";
  const [origin, setOrigin] = useState({ x: 0, y: 0, scrollY: 0 });

  const enter = useCallback(
    (x: number, y: number) => {
      setOrigin({ x, y, scrollY: window.scrollY });
      setEntering(true);
      navigate("/app");
    },
    [navigate],
  );

  useEffect(() => {
    if (inApp) return;
    const t = window.setTimeout(product, 2500);
    return () => clearTimeout(t);
  }, [inApp]);

  /* Old links used #command. */
  useEffect(() => {
    if (hash === "#command") navigate("/app", { replace: true });
  }, [hash, navigate]);

  useEffect(() => {
    if (!entering) return;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => {
      setEntering(false);
      document.body.style.overflow = "";
    }, 1500);
    return () => clearTimeout(t);
  }, [entering]);

  const exit = () => {
    navigate("/");
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight)));
  };

  const R = typeof window !== "undefined" ? Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y)) + 60 : 2000;
  const showStory = phase !== "command";

  return (
    <MotionConfig reducedMotion="user">
      {showStory && (
        <Suspense fallback={null}>
          <Story entering={phase === "entering"} origin={origin} onEnter={enter} />
        </Suspense>
      )}

      {phase !== "story" && (
        <>
          <motion.div
            className="fixed inset-0 z-[100]"
            /* Once inside there is no circle, or a window made larger would show its edge. */
            initial={phase === "entering" ? { clipPath: `circle(0px at ${origin.x}px ${origin.y}px)` } : false}
            animate={{ clipPath: phase === "entering" ? `circle(${R}px at ${origin.x}px ${origin.y}px)` : "none" }}
            transition={phase === "entering" ? { duration: 1.25, delay: 0.2, ease: [0.7, 0, 0.2, 1] } : { duration: 0 }}
          >
            <Suspense fallback={<div className="fixed inset-0 bg-ink" />}>
              <Gate onExit={exit} />
            </Suspense>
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

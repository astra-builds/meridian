/* The scrolling story at /. */
import { motion } from "framer-motion";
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
import WhatIf from "./components/WhatIf";
import Ledger from "./components/Ledger";
import Finale from "./components/Finale";

type Enter = (x: number, y: number) => void;

export default function Story({ entering, origin, onEnter }: { entering: boolean; origin: { x: number; y: number; scrollY: number }; onEnter: Enter }) {
  return (
    <>
      <nav aria-label="Shortcut">
        <a href="/app" className="skip-link mono">
          Skip to the product
        </a>
      </nav>
      <Nav onEnter={onEnter} />
      <motion.main
        className="grain relative"
        initial={false}
        animate={entering ? { scale: 1.35 } : undefined}
        transition={{ duration: 1.4, ease: [0.7, 0, 0.3, 1] }}
        style={{ transformOrigin: `${origin.x}px ${origin.y + origin.scrollY}px` }}
      >
        <Hero />
        <Floor />
        <Fragmentation />
        <Connection />
        <OperationalPicture onEnter={onEnter} />
        <Risk />
        <Communication />
        <Intelligence />
        <Roles />
        <Loop />
        <WhatIf />
        <Ledger />
        <Finale onEnter={onEnter} />
      </motion.main>
    </>
  );
}

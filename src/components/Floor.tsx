import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ORDERS, PO, STAGES } from "../data";

/* Prologue: the real place the software is for. Photos are real factories in
   Bangladesh from Wikimedia Commons, cropped and colour-graded, credited below
   and in the README. Figures carry their sources on the page. */

const COMMONS = "https://commons.wikimedia.org/wiki/File:";
const BY_SA_3 = "https://creativecommons.org/licenses/by-sa/3.0/";
const BY_SA_4 = "https://creativecommons.org/licenses/by-sa/4.0/";

const STAGE_PHOTOS: { src: string; alt: string; caption: string; file: string; licence: string; licenceUrl: string }[] = [
  { src: "cutting", alt: "An automatic cutting table with cut fabric panels in a garment factory", caption: "Fabric becomes panels", file: "Automatic_Cutting_Machine.JPG", licence: "CC BY-SA 3.0", licenceUrl: BY_SA_3 },
  { src: "sewing", alt: "A sewing operator at her machine on a garment line in Bangladesh", caption: "Panels become garments", file: "RMG_Bangladesh.jpg", licence: "CC BY-SA 4.0", licenceUrl: BY_SA_4 },
  { src: "finishing", alt: "The ironing section of a T-shirt factory, with workers at pressing tables", caption: "Pressed, trimmed, inspected", file: "T-Shirt_Iron_Section.JPG", licence: "CC BY-SA 4.0", licenceUrl: BY_SA_4 },
  { src: "packing", alt: "A quality checker inspecting folded T-shirts before packing", caption: "Checked, folded, cartoned", file: "T-Shirt_Quality_Checking_in_a_RMG_factory_of_Bangladesh.JPG", licence: "CC BY-SA 4.0", licenceUrl: BY_SA_4 },
];

const FIGURES: { value: string; text: string }[] = [
  { value: "$39.3 bn", text: "garment exports in FY2024-25, 81.5% of the country's exports" },
  { value: "2,127", text: "active BGMEA export factories" },
  { value: "3.3M", text: "people work in BGMEA factories, 52% of them women" },
];

const story = ORDERS.find((o) => o.id === PO.id)!;

export default function Floor() {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const scale = useTransform(p, [0, 1], [1.16, 1.02]);
  const y = useTransform(p, [0, 1], ["-4%", "4%"]);

  return (
    <section id="floor" data-theme="dark" aria-labelledby="floor-h" className="relative overflow-hidden bg-ink text-ivory">
      {/* full-bleed floor */}
      <div ref={ref} className="relative h-[100svh] min-h-[620px] overflow-hidden">
        <motion.img
          src="/photos/floor-1920.webp"
          srcSet="/photos/floor-1280.webp 1280w, /photos/floor-1920.webp 1920w"
          sizes="100vw"
          width={1920}
          height={1080}
          alt="A garment factory floor in Bangladesh: long rows of sewing lines under factory lights"
          loading="lazy"
          decoding="async"
          style={still ? undefined : { scale, y }}
          className="absolute inset-0 h-full w-full object-cover object-[50%_60%]"
        />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(15,14,12,0.94)_0%,rgba(15,14,12,0.3)_28%,rgba(15,14,12,0.42)_55%,rgba(15,14,12,0.97)_100%)]" />
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(70%_55%_at_18%_88%,rgba(224,122,43,0.22),transparent_70%)]" />

        <div className="relative mx-auto flex h-full max-w-[1320px] flex-col justify-end px-5 pb-12 md:px-8 md:pb-16">
          <motion.p className="mono text-ivory/70" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, amount: 0.6 }} transition={{ duration: 0.8 }}>
            Bangladesh · ready-made garments
          </motion.p>
          <motion.h2
            id="floor-h"
            className="display mt-4 max-w-[15ch] text-[clamp(2.7rem,7.2vw,6.8rem)]"
            initial={{ opacity: 0, y: 28, filter: "blur(8px)" }}
            whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }}
          >
            Behind every order, <em className="block text-amber">a floor like this.</em>
          </motion.h2>
          <dl className="mt-8 grid max-w-[1000px] grid-cols-1 gap-x-10 gap-y-4 border-t border-ivory/20 pt-6 sm:grid-cols-3 md:mt-10">
            {FIGURES.map((f, i) => (
              <motion.div key={f.value} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.8 }} transition={{ duration: 0.6, delay: 0.15 + i * 0.12 }} className="flex items-baseline gap-4 sm:block">
                <dt className="display shrink-0 text-[clamp(2.1rem,4vw,3.6rem)] leading-none text-ivory">{f.value}</dt>
                <dd className="text-[14px] leading-snug text-ivory/70 sm:mt-2">{f.text}</dd>
              </motion.div>
            ))}
          </dl>
        </div>
      </div>

      {/* four stages, the same four bars the product keeps for every order */}
      <div className="mx-auto max-w-[1320px] px-5 pb-24 pt-16 md:px-8 md:pb-32 md:pt-24">
        <div className="grid gap-10 lg:grid-cols-[0.85fr_2fr] lg:gap-14">
          <div>
            <p className="mono text-ivory/55">Every order, four stages</p>
            <h3 className="display mt-4 text-[clamp(2rem,3.6vw,3.3rem)]">
              Thousands of hands. <em className="text-amber">One ship date.</em>
            </h3>
            <p className="mt-5 max-w-[36ch] text-[15px] leading-relaxed text-ivory/70">
              Meridian tracks cutting, sewing, finishing and packing separately for every order. An average would hide the stage that is falling behind.
            </p>
            <p className="mono mt-6 !text-[11px] text-ivory/50">
              Bars: {PO.id} today · {PO.buyer}
            </p>
          </div>
          <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {STAGE_PHOTOS.map((s, i) => (
              <motion.li key={s.src} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.35 }} transition={{ duration: 0.7, delay: i * 0.1, ease: [0.2, 0.7, 0.2, 1] }}>
                <figure>
                  <div className="group relative aspect-[4/5] overflow-hidden border border-ivory/10 bg-coal">
                    <img
                      src={`/photos/${s.src}-800.webp`}
                      srcSet={`/photos/${s.src}-480.webp 480w, /photos/${s.src}-800.webp 800w`}
                      sizes="(min-width: 1024px) 18vw, (min-width: 768px) 24vw, 48vw"
                      width={800}
                      height={1000}
                      alt={s.alt}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-[1.04]"
                    />
                    <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(15,14,12,0)_45%,rgba(15,14,12,0.9)_100%)]" />
                    <div className="absolute inset-x-3 bottom-3">
                      <p className="mono flex items-baseline justify-between !text-[11px] text-ivory/80">
                        <span>
                          <span className="text-amber">0{i + 1}</span> {STAGES[i]}
                        </span>
                        <span className="font-mono normal-case text-ivory/90">{story.stages[i]}%</span>
                      </p>
                      <div aria-hidden className="mt-2 h-[4px] bg-ivory/20">
                        <motion.i className="block h-full bg-amber" initial={{ width: 0 }} whileInView={{ width: `${story.stages[i]}%` }} viewport={{ once: true }} transition={{ duration: 1, delay: 0.3 + i * 0.12, ease: [0.6, 0, 0.2, 1] }} />
                      </div>
                    </div>
                  </div>
                  <figcaption className="mt-2.5 text-[13px] leading-snug text-ivory/75">
                    {s.caption}
                    <span className="mono mt-1 block !text-[10px] normal-case tracking-normal text-ivory/45">
                      <a href={COMMONS + s.file} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-ivory hover:underline">
                        Fahad Faisal
                      </a>{" "}
                      ·{" "}
                      <a href={s.licenceUrl} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-ivory hover:underline">
                        {s.licence}
                      </a>
                    </span>
                  </figcaption>
                </figure>
              </motion.li>
            ))}
          </ol>
        </div>
        <p className="mono mt-14 max-w-[110ch] !text-[10.5px] normal-case leading-relaxed tracking-normal text-ivory/45">
          Sources: Export Promotion Bureau data via The Financial Express, Jul 2025 · BGMEA active-factory count via bdnews24, Feb 2026 · BGMEA worker data via Fibre2Fashion, Jun 2024. Photos: Fahad Faisal, Wikimedia Commons (
          <a href={COMMONS + "Remi_Holdings_LEED_certified_factories_in_Bangladesh.jpg"} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ivory">
            factory floor
          </a>
          , CC BY-SA 4.0, and the four above), cropped and colour-graded. The people pictured are not connected to Meridian.
        </p>
      </div>
    </section>
  );
}

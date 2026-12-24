import { useEffect, useRef, useState } from "react";
import { toggleTheme } from "./engrave/theme";
import { Hero } from "./scenes/Hero";
import { Networks } from "./scenes/Networks";
import { Record } from "./scenes/Record";
import { Reservoir } from "./scenes/Reservoir";
import { Spillway } from "./scenes/Spillway";
import { Tool } from "./scenes/Tool";
import { Well } from "./ui/Well";

const STOPS = [
  ["top", "Top of the well"],
  ["record", "The record"],
  ["reservoir", "The reservoir"],
  ["networks", "The network"],
  ["tool", "Your traffic"],
  ["spillway", "The spillway"],
  ["notes", "Notes"],
] as const;
const KEYS: [string, string][] = [["1 to 7", "go to a plate"], ["F", "forget or remember the river’s order"], ["T", "switch between day and night"], ["?", "show or hide these keys"]];
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

function Gauge() {
  const [at, setAt] = useState("top"), mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setAt(e.target.id)), { rootMargin: "-45% 0px -50% 0px" });
    STOPS.forEach(([id]) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    let raf = 0;
    const on = () => (raf ||= requestAnimationFrame(() => {
      raf = 0;
      const all = document.documentElement.scrollHeight - innerHeight;
      if (mark.current) mark.current.style.transform = `scaleY(${all > 0 ? scrollY / all : 0})`;
    }));
    on();
    addEventListener("scroll", on, { passive: true });
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      removeEventListener("scroll", on);
    };
  }, []);
  return (
    <nav className="gauge" aria-label="Plates">
      <span className="gauge-water" ref={mark} aria-hidden />
      {STOPS.map(([id, label]) => (
        <a key={id} href={`#${id}`} aria-current={at === id ? "true" : undefined}>
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

function Notes() {
  return (
    <section id="notes" className="plate" aria-labelledby="notes-h">
      <h2 id="notes-h">What this can and cannot tell you.</h2>
      <div className="notes">
        <p>
          Careful engineers already size for the busiest hour, and in the NASA week that was enough: the textbook asks for 12 workers there, and
          the week needed 11. Your busiest hour so far may not be the worst one coming. The simulated futures are there to answer that.
        </p>
        <p>
          The simulator assumes one queue, first come first served, with identical workers and no autoscaling. On traffic without memory it gives
          the textbook’s answer, and a test checks that. Trends and daily or weekly cycles are taken out before memory is measured, because they
          can look like memory. A record under 256 steps is too short to measure.
        </p>
        <p>
          A single number for memory is always an estimate. Experts still argue about how much of the Nile’s is true memory and how much is slow
          change in the climate or the gauge. For sizing, both mean the same thing: long runs happen.
        </p>
      </div>
      <h3>Sources</h3>
      <ul className="sources-list">
        <li>Nile low marks, 622 to 1284: O. Toussoun, 1925, as published in the R package longmemo after J. Beran, 1994. The package does not state the unit.</li>
        <li>H. E. Hurst, “Long-term storage capacity of reservoirs”, 1951.</li>
        <li>
          W. Leland, M. Taqqu, W. Willinger and D. Wilson, “On the self-similar nature of Ethernet traffic”, 1994, with their August 1989 trace
          from the <a href="https://ita.ee.lbl.gov/">Internet Traffic Archive</a>.
        </li>
        <li>
          NASA Kennedy Space Center web server log, July 1995, <a href="https://ita.ee.lbl.gov/html/contrib/NASA-HTTP.html">Internet Traffic Archive</a>.
        </li>
        <li>
          N. Bronson and others, “Metastable failures in distributed systems”, HotOS 2021.
        </li>
        <li>
          Today’s river flow: <a href="https://open-meteo.com/">Open-Meteo</a>, from the GloFAS model (CC BY 4.0).
        </li>
        <li>
          The well on Roda island: <a href="https://archnet.org/sites/2372">Archnet</a>.
        </li>
      </ul>
      <footer>
        <p className="name" lang="am">
          ዓባይ
        </p>
        <p>
          Abay is the Ethiopian name of the Blue Nile, which brings about 60% of the water that reaches Aswan. It is also my surname. I am{" "}
          <a href="https://www.ligator.tech">Lisanegebriel Abay</a>, an engineer in Addis Ababa.
        </p>
      </footer>
    </section>
  );
}

export function App() {
  const help = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
      const n = +e.key;
      if (e.key === "?") return help.current?.open ? help.current.close() : help.current?.showModal();
      if (help.current?.open) return;
      if (n >= 1 && n <= STOPS.length) go(STOPS[n - 1][0]);
      else if (e.key.toLowerCase() === "t") toggleTheme();
      else if (e.key.toLowerCase() === "f") {
        const box = document.getElementById("reservoir")?.getBoundingClientRect();
        if (box && (box.top > innerHeight * 0.6 || box.bottom < innerHeight * 0.3)) go("reservoir");
        dispatchEvent(new Event("highwater:forget"));
      }
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
  return (
    <>
      <a className="skip" href="#tool">
        Skip to the tool
      </a>
      <div className="page">
        <Well />
        <header className="bar">
          <a href="#top" className="mark">
            Highwater
          </a>
          <button onClick={() => help.current?.showModal()}>Keys</button>
          <button onClick={toggleTheme}>
            <span className="is-light">Night</span>
            <span className="is-dark">Day</span>
          </button>
        </header>
        <Gauge />
        <main>
          <Hero />
          <Record />
          <Reservoir />
          <Networks />
          <Tool />
          <Spillway />
          <Notes />
        </main>
      </div>
      <dialog ref={help} aria-labelledby="keys-h" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <h2 id="keys-h">Keys</h2>
        <dl>
          {KEYS.map(([k, d]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
        <form method="dialog">
          <button className="gate">Close</button>
        </form>
      </dialog>
    </>
  );
}

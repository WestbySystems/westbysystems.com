"use client";
// Two drafts of one video, before and now, playing in step, and what changed between them. The matching itself is done
// on the server (lib/compare.ts); this page plays it (useTwoVideos.ts) and says it in words.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { highlights, joined, placeOf, type Difference, type Side, type Stretch, type Tag } from "@/lib/compare";
import type { CompareSide, Comparison } from "@/lib/types";
import { at } from "./TestRender";
import { useTwoVideos, type Which } from "./useTwoVideos";
import { api, clock, nice } from "./util";

const NAME: Record<Which, string> = { a: "Before", b: "Now" };
const BOTH: Which[] = ["a", "b"];
const KINDS: [Tag, string][] = [["shot", "Shots"], ["extra", "Graphics and clips"], ["request", "Requests"], ["length", "Length"], ["line", "Script lines"]];
const CHIP: Record<Tag, string> = { shot: "Different shot", extra: "Different graphics or clips", request: "Request", length: "Length", line: "Only in one" };
const FEW = 25;
const pct = (x: number) => `${Math.round(100 * x)}%`;

export default function Compare({ a, b }: { a: string; b: string }) {
  const [data, setData] = useState<Comparison | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [woken, setWoken] = useState(false);
  const last = useRef(0);

  const load = useCallback(async () => {
    last.current = Date.now();
    try {
      setData(await api<Comparison>(`/api/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`));
      setProblem(null);
    } catch (e: any) {
      setProblem(e.message);
    }
  }, [a, b]);
  useEffect(() => {
    load();
  }, [load]);

  // A machine that is waking up is asked again until its draft can be played.
  const coming = data?.why === "not ready" && (woken || BOTH.some((w) => data[w].machine === "starting"));
  useEffect(() => {
    if (!coming) return;
    const id = setInterval(load, 6000);
    return () => clearInterval(id);
  }, [coming, load]);

  // The links last an hour. A video that stops loading gets a new one, at most every 20 seconds.
  const again = useCallback(() => {
    if (Date.now() - last.current > 20000) load();
    else setProblem("One of the videos stopped loading.");
  }, [load]);

  return (
    <div className="cmp">
      <Link href="/" className="navback">
        <svg viewBox="0 0 8 14" aria-hidden="true">
          <path d="M7 1L1 7l6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Videos
      </Link>
      <h1>{data ? nice(data.b.name) : "Compare two runs"}</h1>
      {problem && (
        <p className="note bad">
          {problem} <button className="btn subtle" onClick={load}>Try again</button>
        </p>
      )}
      {!data && !problem && <p className="muted" role="status">Lining the two drafts up…</p>}
      {data?.why === "other story" && (
        <div className="card cmp-stop">
          <h2>These two tell different stories</h2>
          <p className="muted">
            {nice(data.a.name) === nice(data.b.name)
              ? "Their scripts have too little in common, so there is no moment in one that belongs to a moment in the other."
              : `${nice(data.a.name)} and ${nice(data.b.name)} have their own scripts, so there is no moment in one that belongs to a moment in the other.`}{" "}
            Two runs of the same video line up by themselves.
          </p>
          <Link href="/" className="btn primary">Pick two others</Link>
        </div>
      )}
      {data?.why === "not ready" && <NotReady data={data} coming={coming} onWoken={() => { setWoken(true); load(); }} />}
      {data && data.a.draft && data.b.draft && <Player data={data} onBroken={again} />}
    </div>
  );
}

// At least one draft cannot be played now: say which, and offer to wake what this person may wake.
function NotReady({ data, coming, onWoken }: { data: Comparison; coming: boolean; onWoken: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const asleep = BOTH.map((w) => data[w]).filter((s) => s.machine === "asleep");
  const can = asleep.filter((s) => s.mine);
  const say = (s: CompareSide) =>
    s.draft ? "Ready to play." : s.machine === "asleep" ? (coming && s.mine ? "Waking up…" : s.mine ? "Asleep. Its draft is kept." : "Asleep. The person who started it, or the owner, can wake it.")
      : s.machine === "starting" ? "Waking up…" : s.machine === "stopping" ? "Going to sleep." : s.machine === "gone" ? "Cleared away. Its draft is no longer there."
        : s.state === "running" || s.state === "waiting" || s.state === "starting" ? "Still working. Its draft is not there yet." : coming ? "Almost there…" : "This run made no draft.";
  async function wake() {
    setBusy(true);
    setProblem(null);
    try {
      for (const s of can) await api(`/api/runs/${s.id}/wake`, { method: "POST" });
      onWoken();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card cmp-stop">
      <h2>{coming ? "Waking up" : asleep.length ? "Asleep for now" : "Not ready to play"}</h2>
      <ul className="cmp-two">
        {BOTH.map((w) => (
          <li key={w}><b>{NAME[w]}</b> <span className="muted">{clock(data[w].createdAt)}</span><br />{say(data[w])}</li>
        ))}
      </ul>
      {can.length > 0 && !coming && (
        <button className="btn primary big" disabled={busy} onClick={wake}>{busy ? "Waking…" : can.length === 2 ? "Wake both" : "Wake it"}</button>
      )}
      {coming && <p className="muted" role="status">This takes a minute or two. The drafts open here by themselves.</p>}
      {problem && <p className="note bad">{problem}</p>}
    </div>
  );
}

type Mode = "all" | "changed" | "best";

function Player({ data, onBroken }: { data: Comparison; onBroken: () => void }) {
  const match = data.match;
  const [real, setReal] = useState<Record<Which, number | null>>({ a: null, b: null }); // the files' own lengths, where no run said
  const stretches = useMemo<Stretch[]>(() => {
    if (match) return match.stretches;
    const [la, lb] = [data.a.seconds ?? real.a ?? 0, data.b.seconds ?? real.b ?? 0];
    return la || lb ? [{ t: 0, long: Math.max(la, lb), a: [0, la], b: [0, lb] }] : [];
  }, [match, data.a.seconds, data.b.seconds, real]);

  const [kind, setKind] = useState<Tag | "all">("all");
  const [mode, setMode] = useState<Mode>("all");
  const [flip, setFlip] = useState(false);
  const [front, setFront] = useState<Which>("b");
  const shown = useMemo(() => (match?.differences || []).filter((d) => kind === "all" || d.tags.includes(kind)), [match, kind]);
  const best = useMemo(() => (match ? highlights(shown, match.seconds) : []), [match, shown]);
  const changed = useMemo(() => joined(shown.map((d): [number, number] => [d.t, d.t + d.long])), [shown]);
  const only = mode === "best" ? best : mode === "changed" ? changed : null;
  const long = (parts: [number, number][]) => parts.reduce((s, [from, to]) => s + to - from, 0);

  const v = useTwoVideos(stretches, only?.length ? only : null);
  const stage = useRef<HTMLDivElement>(null);
  const [canFill, setCanFill] = useState(false);
  useEffect(() => setCanFill(Boolean(document.fullscreenEnabled)), []);

  const next = shown.find((d) => d.t > v.t + 0.5);
  const before = [...shown].reverse().find((d) => d.t < v.t - 1.5);
  const jump = (t: number) => {
    v.seek(t);
    v.play();
  };
  const open = (d: Difference) => {
    jump(d.t);
    stage.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const show = (w: Which) => {
    setFront(w);
    v.setSound(w); // one at a time: what is seen is what is heard
  };

  // The usual keys, unless something is being typed or chosen.
  const keys = useRef(v);
  keys.current = v;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(on?.tagName || "")) return;
      const k = keys.current;
      if (e.key === " ") k.playing ? k.pause() : k.play();
      else if (e.key === "ArrowLeft") k.seek(k.t - 10);
      else if (e.key === "ArrowRight") k.seek(k.t + 10);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  const line = match ? [...match.lines].reverse().find((l) => l.t <= v.t + 0.05) : undefined;
  const here = line && match!.differences.find((d) => d.t === line.t && d.words === line.words);

  return (
    <>
      {!match && (
        <p className="note">One of these runs did not keep its cut, so the two start together but are not lined up line by line.</p>
      )}
      <div className="cmp-stage" ref={stage}>
        <div className={`cmp-screens ${flip ? "flip" : ""}`}>
          {BOTH.map((w) => {
            const place = placeOf(stretches, w, v.t);
            return (
              <figure key={w} className={`${w} ${flip && front !== w ? "behind" : ""}`}>
                <figcaption>
                  <b>{NAME[w]}</b>
                  <span>{clock(data[w].createdAt)}</span>
                </figcaption>
                <video ref={v.hold[w]} src={data[w].draft!} playsInline preload="metadata" muted={v.sound !== w} aria-label={`${NAME[w]}: the draft of ${clock(data[w].createdAt)}`}
                  onClick={() => (flip ? show(w === "a" ? "b" : "a") : v.playing ? v.pause() : v.play())}
                  onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setReal((r) => ({ ...r, [w]: d })); v.put(w); }}
                  onError={onBroken} />
                {place.waiting && v.t < v.total - 0.1 && <span className="cmp-wait">Waiting for {NAME[w === "a" ? "b" : "a"]}</span>}
              </figure>
            );
          })}
        </div>
        <div className="cmp-controls">
          <div className="cmp-line">
            {shown.length > 0 && (
              <div className="cmp-marks" aria-hidden="true">
                {(only?.length ? only : changed).map(([from, to]) => (
                  <i key={from} style={{ left: `${(100 * from) / v.total}%`, width: `${(100 * (to - from)) / v.total}%` } as CSSProperties} />
                ))}
              </div>
            )}
            <input type="range" aria-label="Where in the video" aria-valuetext={at(v.t)} min={0} max={Math.max(0.1, v.total)} step={0.1} value={v.t} onChange={(e) => v.seek(Number(e.target.value))} />
          </div>
          <div className="cmp-buttons">
            <span className="cmp-time">{at(v.t)} <span>of {at(v.total)}</span></span>
            <div className="cmp-mid">
              {match && <button type="button" className="btn soft" disabled={!before} onClick={() => before && jump(before.t)} aria-label="Previous change">‹ Change</button>}
              <button type="button" className="btn primary cmp-play" onClick={v.playing ? v.pause : v.play} aria-label={v.playing ? "Pause" : "Play both"}>
                {v.playing && v.loading ? <span className="cmp-spin" /> : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">{v.playing ? <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" /> : <path d="M8 5l11 7-11 7z" />}</svg>
                )}
              </button>
              {match && <button type="button" className="btn soft" disabled={!next} onClick={() => next && jump(next.t)} aria-label="Next change">Change ›</button>}
            </div>
            {canFill ? (
              <button type="button" className="btn subtle cmp-full" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())}>Full screen</button>
            ) : <span />}
          </div>
        </div>
      </div>

      <div className="cmp-opts">
        <Choose name="Sound" value={flip ? front : v.sound} options={[["a", "Before"], ["b", "Now"]]} onChange={(w) => (flip ? show(w) : v.setSound(w))} />
        <Choose name="View" value={flip ? "one" : "two"} options={[["two", "Side by side"], ["one", "One at a time"]]}
          onChange={(x) => { setFlip(x === "one"); if (x === "one") setFront(v.sound); }} />
        {match && match.differences.length > 0 && (
          <Choose name="Play" value={mode} options={[["all", "All of it"], ["changed", `Changes, ${at(long(changed))}`], ["best", `Highlights, ${at(long(best))}`]]}
            onChange={(m) => { setMode(m); if (m === "best" && best.length) jump(best[0][0]); }} />
        )}
      </div>
      {flip && <p className="hint cmp-tip">Tap the picture to switch between before and now.</p>}

      {match && line && <Moment words={line.words} section={line.section} d={here} />}
      <Numbers data={data} />
      {match && (match.differences.length === 0 ? (
        <p className="note good">The two cuts are the same: every line shows the same thing in both.</p>
      ) : (
        <Changes all={match.differences} shown={shown} kind={kind} onKind={setKind} now={v.t} onOpen={open} />
      ))}
    </>
  );
}

function Choose<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="cmp-choose">
      <span>{name}</span>
      <div className="seg" role="radiogroup" aria-label={name}>
        {options.map(([v, words]) => (
          <label key={v} className={value === v ? "on" : ""}>
            <input type="radio" name={`cmp-${name}`} checked={value === v} onChange={() => onChange(v)} />
            {words}
          </label>
        ))}
      </div>
    </div>
  );
}

const same = (x: string[], y: string[]) => x.join("|") === y.join("|");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The line being said now, and what each draft does with it.
function Moment({ words, section, d }: { words: string; section: string; d?: Difference }) {
  const one = (w: Which, s: Side) => (
    <div className={`cmp-side ${w}`} key={w}>
      <b>{NAME[w]}</b>
      {s.seconds == null ? <p>This line is not in this draft.</p> : (
        <>
          {!same(d!.a.shows, d!.b.shows) && <ul>{s.shows.map((x, i) => <li key={i}>{upper(x)}</li>)}</ul>}
          {!same(d!.a.extras, d!.b.extras) && (s.extras.length ? <ul className="cmp-extras">{s.extras.map((x) => <li key={x}>{upper(x)}</li>)}</ul> : <p className="muted">Nothing on top.</p>)}
          {d!.tags.includes("length") && <p className="muted">{Math.round(s.seconds)} seconds long.</p>}
          {s.why && s.why !== d![w === "a" ? "b" : "a"].why && <p className="cmp-why"><span>The AI director’s reason</span>{s.why}</p>}
        </>
      )}
    </div>
  );
  return (
    <section className="card cmp-moment" aria-label="The line playing now">
      {section && <span className="cmp-k">{section}</span>}
      <p className="cmp-words">{words}</p>
      {!d ? <p className="muted">The same in both.</p> : (
        <>
          {d.timing && <p className="muted">The same shots, changed at another moment.</p>}
          {(!same(d.a.shows, d.b.shows) || !same(d.a.extras, d.b.extras) || d.a.seconds == null || d.b.seconds == null || d.tags.includes("length") || (d.a.why || "") !== (d.b.why || "")) && (
            <div className="cmp-sides">{one("a", d.a)}{one("b", d.b)}</div>
          )}
          {d.a.why && d.a.why === d.b.why && <p className="cmp-why"><span>The AI director’s reason, in both</span>{d.a.why}</p>}
          {d.requests.map((r, i) => (
            <p key={i} className={`cmp-req ${r.better ? "up" : "down"}`}><span>Tito asked:</span> {r.words}<br /><b>{upper(r.a)}</b> before, <b>{r.b}</b> now</p>
          ))}
        </>
      )}
    </section>
  );
}

// The two runs in figures. A figure one of them did not save is left out.
function Numbers({ data }: { data: Comparison }) {
  const [x, y, m] = [data.a.numbers, data.b.numbers, data.match];
  const rows: [string, string, string][] = [];
  const add = (name: string, p: number | null | undefined, q: number | null | undefined, how: (n: number) => string) => {
    if (p != null && q != null) rows.push([name, how(p), how(q)]);
  };
  const count = (n: number) => String(n);
  add("Length", data.a.seconds, data.b.seconds, at);
  add("Requests done", x?.done, y?.done, count);
  add("Partly done", x?.partly, y?.partly, count);
  add("Left for the editor", x?.left, y?.left, count);
  add("On the minimap", x?.minimap, y?.minimap, pct);
  add("On camera", x?.presenter, y?.presenter, pct);
  add("Cuts per minute", x?.cutsPerMinute, y?.cutsPerMinute, (n) => n.toFixed(1));
  add("AI bill", x?.ai, y?.ai, (n) => `$${n.toFixed(2)}`);
  const settings = data.settings || [];
  if (!rows.length && !m && !settings.length) return null;
  return (
    <section className="card">
      <h2>In short</h2>
      {m?.samePicture != null && (
        <p>
          The two show the same picture {pct(m.samePicture)} of the time.
          {m.requests && m.requests.better + m.requests.worse > 0 && ` ${m.requests.better} of Tito’s requests got further than before${m.requests.worse ? `, ${m.requests.worse} got less far` : ""}.`}
          {m.lineCount.onlyA + m.lineCount.onlyB > 0 && ` ${m.lineCount.onlyA + m.lineCount.onlyB} script line${m.lineCount.onlyA + m.lineCount.onlyB > 1 ? "s are" : " is"} in only one of them.`}
        </p>
      )}
      {rows.length > 0 && (
        <table className="cmp-table">
          <thead><tr><td /><th scope="col">Before</th><th scope="col">Now</th></tr></thead>
          <tbody>{rows.map(([n, p, q]) => <tr key={n} className={p === q ? "same" : ""}><th scope="row">{n}</th><td>{p}</td><td>{q}</td></tr>)}</tbody>
        </table>
      )}
      {data.settings && (settings.length ? (
        <>
          <h3>Settings that changed</h3>
          <ul className="cmp-set">{settings.map((s) => <li key={s.name}>{s.name}: {s.a} before, <b>{s.b}</b> now</li>)}</ul>
        </>
      ) : <p className="muted">Both were made with the same settings.</p>)}
    </section>
  );
}

function Changes({ all, shown, kind, onKind, now, onOpen }: {
  all: Difference[];
  shown: Difference[];
  kind: Tag | "all";
  onKind: (k: Tag | "all") => void;
  now: number;
  onOpen: (d: Difference) => void;
}) {
  const [every, setEvery] = useState(false);
  const count = (k: Tag) => all.filter((d) => d.tags.includes(k)).length;
  const list = every ? shown : shown.slice(0, FEW);
  return (
    <section className="cmp-changes">
      <h2>What changed</h2>
      <div className="cmp-chips" role="group" aria-label="Which changes">
        <button type="button" className={`btn soft ${kind === "all" ? "on" : ""}`} aria-pressed={kind === "all"} onClick={() => onKind("all")}>Everything {all.length}</button>
        {KINDS.filter(([k]) => count(k)).map(([k, name]) => (
          <button key={k} type="button" className={`btn soft ${kind === k ? "on" : ""}`} aria-pressed={kind === k} onClick={() => onKind(k)}>{name} {count(k)}</button>
        ))}
      </div>
      <ul className="runs">
        {list.map((d, i) => (
          <li key={`${d.t} ${i}`}>
            <button type="button" className={`cmp-change ${now >= d.t && now < d.t + d.long ? "on" : ""}`} onClick={() => onOpen(d)}>
              <span className="cmp-at">{at(d.t)}</span>
              <span>
                <span className="cmp-said">{d.words}</span>
                <small>{d.tags.map((t) => (t === "shot" && d.timing ? "Changes at another moment" : t === "line" ? `Only in ${d.a.seconds == null ? "Now" : "Before"}` : t === "request" ? (d.requests.every((r) => r.better) ? "Request got further" : d.requests.every((r) => !r.better) ? "Request got less far" : "Requests changed") : CHIP[t])).join(" · ")}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {shown.length > FEW && (
        <button type="button" className="btn subtle" onClick={() => setEvery(!every)}>{every ? "Show fewer" : `Show all ${shown.length}`}</button>
      )}
    </section>
  );
}

"use client";
// Two videos on one clock. The one with the sound leads and is never touched while it plays; the other follows it by
// tiny changes of speed (it is silent, so nobody hears them). Where one draft has nothing to show, it waits.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { placeOf, type Stretch } from "@/lib/compare";

export type Which = "a" | "b";
const other = (w: Which): Which => (w === "a" ? "b" : "a");
const NEAR = 0.04; // seconds apart that nobody sees
const FAR = 0.4; // too far to catch up by speed: jump

export function useTwoVideos(stretches: Stretch[], only: [number, number][] | null) {
  const els = useRef<Record<Which, HTMLVideoElement | null>>({ a: null, b: null });
  const clock = useRef(0);
  const wants = useRef(false); // Play was pressed
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sound, setSound] = useState<Which>("b");
  const total = stretches.length ? stretches[stretches.length - 1].t + stretches[stretches.length - 1].long : 0;
  const now = useRef({ stretches, only, sound, total });
  now.current = { stretches, only, sound, total };

  const put = useCallback((w: Which) => {
    const el = els.current[w];
    if (!el || el.readyState < 1) return;
    el.playbackRate = 1;
    const { at } = placeOf(now.current.stretches, w, clock.current);
    // The very last instant is a black frame in some browsers.
    el.currentTime = Math.min(at, Math.max(0, (el.duration || at) - 0.05));
  }, []);

  const seek = useCallback((to: number) => {
    clock.current = Math.max(0, Math.min(to, now.current.total));
    put("a");
    put("b");
    setT(clock.current);
  }, [put]);

  const pause = useCallback(() => {
    wants.current = false;
    setPlaying(false);
    setLoading(false);
    for (const w of ["a", "b"] as Which[]) els.current[w]?.pause();
  }, []);

  const play = useCallback(() => {
    const { only: parts, total: end } = now.current;
    if (clock.current >= end - 0.2 || (parts?.length && clock.current >= parts[parts.length - 1][1] - 0.1)) seek(parts?.length ? parts[0][0] : 0);
    wants.current = true;
    setPlaying(true);
    // Both are started by this very press: a phone only lets a page start a video somebody asked for.
    for (const w of ["a", "b"] as Which[]) els.current[w]?.play().catch(() => {});
  }, [seek]);

  const step = useCallback(() => {
    if (!wants.current) return;
    const { stretches: all, only: parts, sound: loud, total: end } = now.current;
    const { a, b } = els.current;
    if (!a || !b || !all.length) return;
    const el = { a, b };

    // "Only what changed": jump over the rest.
    if (parts) {
      const in_ = parts.find(([from, to]) => clock.current >= from - 0.05 && clock.current < to);
      if (!in_) {
        const next = parts.find(([from]) => from > clock.current);
        if (!next) return pause();
        return seek(next[0]);
      }
    }

    let k = placeOf(all, "a", clock.current).stretch;
    // The times are rounded: a hair before the next stretch is the next stretch, or both would wait for ever.
    if (all[k + 1] && clock.current >= all[k + 1].t - 0.03) {
      clock.current = all[++k].t;
    }
    const s = all[k];
    const into = clock.current - s.t;
    const lead: Which = into < s[loud][1] - 0.001 ? loud : other(loud);
    const needed = (["a", "b"] as Which[]).filter((w) => into < s[w][1] - 0.001);

    // One of them has not arrived yet: hold the other, so that they stay together.
    const late = needed.filter((w) => !el[w].ended).filter((w) => el[w].seeking || el[w].readyState < 3);
    setLoading(late.length > 0);
    if (late.length) {
      for (const w of needed) if (!late.includes(w) && !el[w].paused) el[w].pause();
      for (const w of late) if (el[w].paused && !el[w].seeking) el[w].play().catch(() => {});
      return;
    }

    // A file can be a few hundredths shorter than its cut.
    const heard = el[lead].ended ? s.t + s[lead][1] : s.t + el[lead].currentTime - s[lead][0];
    if (Math.abs(heard - clock.current) > 1.5) {
      put(lead); // somebody (or the browser) moved it
      return;
    }
    clock.current = Math.max(clock.current, Math.min(heard, s.t + s[lead][1]));
    if (clock.current >= end - 0.05) {
      clock.current = end;
      setT(end);
      return pause();
    }
    for (const w of ["a", "b"] as Which[]) {
      const p = placeOf(all, w, clock.current);
      const v = el[w];
      if (clock.current - all[p.stretch].t >= all[p.stretch][w][1] - 0.001) {
        if (!v.paused) v.pause(); // it waits for the other one
        continue;
      }
      if (v.ended) continue; // play() would start it again from 0:00
      if (v.paused) v.play().catch(() => {});
      if (w === lead) {
        if (v.playbackRate !== 1) v.playbackRate = 1;
        continue;
      }
      const off = v.currentTime - p.at;
      if (Math.abs(off) > FAR) {
        v.playbackRate = 1;
        v.currentTime = p.at;
      } else {
        const rate = Math.abs(off) < NEAR ? 1 : 1 - Math.sign(off) * Math.min(0.12, Math.abs(off) * 0.6);
        if (Math.abs(v.playbackRate - rate) > 0.005) v.playbackRate = rate;
      }
    }
  }, [pause, put, seek]);

  // Looked at on every picture the browser draws, and shown five times a second.
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    let shown = 0;
    const loop = (ms: number) => {
      step();
      if (ms - shown > 200) {
        shown = ms;
        setT(clock.current);
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [playing, step]);

  // Browsers stop drawing a page nobody looks at, and with it the keeping in step: pause there.
  useEffect(() => {
    const away = () => document.hidden && wants.current && pause();
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, [pause]);

  // Set on the element and not through React, which does not keep "muted" up to date.
  useEffect(() => {
    for (const w of ["a", "b"] as Which[]) if (els.current[w]) els.current[w]!.muted = w !== sound;
  });

  const hold = useMemo(() => ({ a: (el: HTMLVideoElement | null) => { els.current.a = el; }, b: (el: HTMLVideoElement | null) => { els.current.b = el; } }), []);
  const choose = useCallback((w: Which) => {
    // Inside the press itself, for the phones that insist on it.
    if (els.current[other(w)]) els.current[other(w)]!.muted = true;
    if (els.current[w]) els.current[w]!.muted = false;
    setSound(w);
  }, []);

  return { hold, put, t, total, playing, loading, sound, setSound: choose, play, pause, seek };
}

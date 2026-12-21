"use client";
// The owner's control panel: everything Studio has, plus the controls and the money, in five tabs.
import { useEffect, useState, type ReactNode } from "react";
import { waitsFor, type Changed } from "@/lib/settings";
import type { HelperState, Me } from "@/lib/types";
import NewRun, { type OwnerOptions } from "./NewRun";
import RunView from "./RunView";
import { RunList, useRuns } from "./Studio";
import VideoStyle from "./VideoStyle";
import { api, clock } from "./util";

type Account = {
  hoursLeft: number | null;
  hoursIncluded: number | null;
  periodEnd: string | null;
  running: number | null;
  walletDollars: number | null;
  planDollars: number | null;
  settings: { snapshot: string | null; machineType: string; aiKey: boolean; giphyKey?: boolean; pretend: boolean };
};

// The run's steps in the runner's order (studio/runner/runner.py), with the names the run page shows.
const STEPS: [string, string][] = [
  ["download", "Copy the Drive folder"], ["script", "Read the script"], ["match", "Get the match recording"],
  ["camera", "Prepare the camera takes and clips"], ["listen", "Listen to the recordings"], ["rounds", "Read the match"],
  ["assemble", "Lay out the script"], ["clips", "AI looks at every clip"], ["direct", "AI director plans each round"],
  ["build", "Build the edit"], ["render", "Render the draft video"], ["premiere", "Make the Premiere package"], ["check", "Check the results"],
];

const SIZES: [string, string, string][] = [
  ["small", "Small", "2 cores, $0.018/h"],
  ["default", "Medium", "4 cores, $0.036/h"],
  ["large", "Large", "8 cores, $0.072/h"],
];

const TABS = [
  ["status", "Status"],
  ["runs", "Runs"],
  ["style", "Video style"],
  ["options", "Run options"],
  ["records", "Records and map"],
] as const;
type Tab = (typeof TABS)[number][0];

type Tone = "ok" | "warn" | "off";

// A list row: a name and one plain line on the left, a state or control on the right.
function Line({ name, sub, children }: { name: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="arow">
      <span className="rt">
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
      {children && <span className="rr">{children}</span>}
    </div>
  );
}

// A coloured dot and a word, so the state reads without the colour too.
function State({ tone, word }: { tone: Tone; word: string }) {
  return (
    <span className={`state ${tone}`}>
      <i className="sdot" aria-hidden="true" />
      {word}
    </span>
  );
}

// A switch as a whole row: tapping the words flips it too.
function Toggle({ name, sub, on, onFlip }: { name: string; sub?: string; on: boolean; onFlip: (v: boolean) => void }) {
  return (
    <label className="arow">
      <span className="rt">
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
      <span className="rr">
        <input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => onFlip(e.target.checked)} />
      </span>
    </label>
  );
}

// Step chips: tap to pick or unpick a step; the list keeps the run's own step order.
function StepChips({ picked, label, onPick }: { picked: string[]; label: string; onPick: (ids: string[] | null) => void }) {
  const flip = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    const ids = STEPS.map(([s]) => s).filter((s) => next.includes(s));
    onPick(ids.length ? ids : null);
  };
  return (
    <div className="stepchips" role="group" aria-label={label}>
      {STEPS.map(([id, name]) => (
        <button type="button" key={id} className={`stepchip ${picked.includes(id) ? "on" : ""}`} aria-pressed={picked.includes(id)} onClick={() => flip(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

function Group({ head, foot, children }: { head?: string; foot?: ReactNode; children: ReactNode }) {
  return (
    <section className="agroup">
      {head && <h3>{head}</h3>}
      <div className="alist">{children}</div>
      {foot && <p className="afoot">{foot}</p>}
    </section>
  );
}

export default function Admin({ me }: { me: Me }) {
  const { runs, problem, refresh } = useRuns();
  const [tab, setTab] = useState<Tab>("status");
  const [open, setOpen] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [accountProblem, setAccountProblem] = useState<string | null>(null);
  const [opt, setOpt] = useState<OwnerOptions>({ premiere: true, machineType: "large", directorModel: null, onlySteps: null });
  const [changed, setChanged] = useState<Changed>({});
  const [mapNote, setMapNote] = useState<string | null>(null);
  const [helper, setHelper] = useState<HelperState | null>(null);

  useEffect(() => {
    api<{ account: Account }>("/api/account")
      .then((r) => {
        setAccount(r.account);
        setOpt((o) => ({ ...o, machineType: r.account.settings.machineType }));
      })
      .catch((e) => setAccountProblem(e.message));
  }, []);

  // The match helper on the Mac: the same light New video used to show, now on Status.
  useEffect(() => {
    let live = true;
    const look = () =>
      api<{ helper: HelperState }>("/api/helper")
        .then((r) => live && setHelper(r.helper))
        .catch(() => live && setHelper("unknown"));
    look();
    const t = setInterval(look, 15000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  async function uploadMap(file: File) {
    setMapNote("sending");
    try {
      const res = await fetch("/admin/map", { method: "POST", headers: { "Content-Type": "text/html; charset=utf-8" }, body: await file.text() });
      const j = await res.json().catch(() => ({}));
      setMapNote(res.ok ? "The new system map is in place." : j.error || "The upload did not work. Try again.");
    } catch {
      setMapNote("The upload did not work. Try again.");
    }
  }

  const on = (runs || []).filter((r) => r.machine === "up" || r.machine === "starting").length;
  const spent = (runs || []).reduce((a, r) => a + (r.dollars || 0), 0);
  const s = account?.settings;
  const moved = Object.keys(changed).length;
  const optSummary = [
    opt.premiere !== false ? "Premiere on" : "Premiere off",
    `${SIZES.find(([k]) => k === opt.machineType)?.[1] || opt.machineType} machine`,
    opt.handOut === false ? "one machine" : "",
    opt.stopAtReady ? "stop at Ready" : "",
    opt.startAnyway ? "start anyway" : "",
  ].filter(Boolean).join(" · ");
  const goTab = (t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="admin">
      <div className="hello">
        <h1>Control panel</h1>
        <p className="muted">Start and watch runs with owner options, and keep an eye on the machines and the money.</p>
      </div>

      <nav className="ctabs" aria-label="Control panel">
        {TABS.map(([k, label]) => (
          <button type="button" key={k} className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined} onClick={() => goTab(k)}>
            {label}
          </button>
        ))}
      </nav>

      {/* Every tab stays mounted and is only hidden, so a half-filled start or a moved slider survives a tab change. */}
      <div className="atab" hidden={tab !== "status"}>
        {accountProblem && <p className="note bad">{accountProblem}</p>}
        <div className="stats">
          <div><b>{on}</b><span>Studio machines on now</span></div>
          <div><b>{account?.running ?? "–"}</b><span>On in the whole Boat account</span></div>
          <div><b>{account?.hoursLeft != null ? Math.round(account.hoursLeft) : "–"} h</b><span>Machine time left{account?.periodEnd ? ` until ${clock(account.periodEnd)}` : ""}</span></div>
          <div><b>${spent.toFixed(2)}</b><span>Studio machine time this month</span></div>
        </div>
        <Group
          head="Health"
          foot="A machine that is on costs money by the second and goes to sleep by itself (8 hours after starting, a day after finishing). Asleep costs nothing and keeps its files 14 days."
        >
          {!s ? (
            <Line name={accountProblem ? "Could not read the settings" : "Loading…"} />
          ) : (
            <>
              <Line name={s.pretend ? "Rehearsal mode" : "Real runs"} sub={s.pretend ? "Start plays a practice run and builds nothing" : "Start builds the video on Boat"}>
                <State tone={s.pretend ? "warn" : "ok"} word="On" />
              </Line>
              <Line name="AI key" sub={s.aiKey ? "Runs use the AI director" : "Runs cannot use the AI director yet"}>
                <State tone={s.aiKey ? "ok" : "warn"} word={s.aiKey ? "Set" : "Not set"} />
              </Line>
              <Line name="GIPHY key" sub={s.giphyKey ? "Runs can add memes" : "Runs skip the meme step"}>
                <State tone={s.giphyKey ? "ok" : "warn"} word={s.giphyKey ? "Set" : "Not set"} />
              </Line>
              <Line name="Machine image" sub={s.snapshot ? `New runs start from "${s.snapshot}"` : "Runs start from a bare machine"}>
                <State tone={s.snapshot ? "ok" : "warn"} word={s.snapshot ? "Set" : "Not set"} />
              </Line>
            </>
          )}
          {helper && (
            <Line
              name="Match helper"
              sub={helper === "on" ? "On your Mac: fetches the match when YouTube refuses the build machine" : helper === "off" ? "Start it on your Mac, or runs wait at the match" : "Can't tell right now whether it is running"}
            >
              <State tone={helper === "on" ? "ok" : helper === "off" ? "warn" : "off"} word={helper === "on" ? "Running" : helper === "off" ? "Not running" : "Unknown"} />
            </Line>
          )}
        </Group>
      </div>

      <div className="atab" hidden={tab !== "runs"}>
        {open && (
          <RunView
            id={open}
            admin
            onChanged={async () => {
              const r = await refresh();
              if (r && !r.some((x) => x.id === open)) setOpen(null);
            }}
          />
        )}
        {/* Closing only hides the start panel, so a checked folder is still there when it opens again. */}
        <div className="atab" hidden={!starting}>
          <div className="ahead">
            <h2>Start a run with owner options</h2>
            <button type="button" className="ul" onClick={() => setStarting(false)}>Close</button>
          </div>
          <p className="muted small">
            {optSummary}
            {moved ? ` · ${moved} video style setting${moved === 1 ? "" : "s"} changed` : ""}.{" "}
            <button type="button" className="ul" onClick={() => goTab("options")}>Run options</button>{" "}
            <button type="button" className="ul" onClick={() => goTab("style")}>Video style</button>
          </p>
          <NewRun
            pretend={me.pretend}
            ownerOptions={opt}
            changed={changed}
            onStarted={async (id) => {
              setChanged({}); // the next run starts from today's values again
              setStarting(false);
              await refresh();
              setOpen(id);
            }}
          />
        </div>
        {!starting && (
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => setStarting(true)}>Start a run with owner options</button>
          </div>
        )}
        <section className="agroup">
          <h3>All runs</h3>
          {problem && <p className="note bad">{problem}</p>}
          {runs == null && !problem ? <p className="muted">Loading…</p> : runs && <RunList runs={runs} open={open} onOpen={setOpen} admin />}
        </section>
      </div>

      <div className="atab" hidden={tab !== "style"}>
        <VideoStyle
          changed={changed}
          onChange={setChanged}
          runs={runs}
          owner
          locked={opt.directorModel ? { "director.model": "The model named under Run options is used instead." } : undefined}
        />
        <p className="muted small">
          For the next run you start from Runs. The owner-only switches (Premiere, machine size, steps) are under{" "}
          <button type="button" className="ul" onClick={() => goTab("options")}>Run options</button>.
        </p>
      </div>

      <div className="atab" hidden={tab !== "options"}>
        <p className="muted">These apply to runs you start from this page, and only you see them. Using the AI is control 9 in Video style, and the size of the draft is control 10.</p>
        <Group head="Output">
          <Toggle name="Premiere package" sub="Make the package for the editor" on={opt.premiere !== false} onFlip={(v) => setOpt({ ...opt, premiere: v })} />
          <Toggle name="Several machines when faster" sub="Off keeps the whole run on one machine" on={opt.handOut !== false} onFlip={(v) => setOpt({ ...opt, handOut: v })} />
          <Toggle name="Stop at Ready to tune" sub="The cut is built; nothing renders until Make is pressed" on={opt.stopAtReady === true} onFlip={(v) => setOpt({ ...opt, stopAtReady: v })} />
          <Toggle name="Start even with problems" sub="When the folder check finds problems or the links are missing" on={opt.startAnyway === true} onFlip={(v) => setOpt({ ...opt, startAnyway: v })} />
        </Group>
        <Group head="Machine" foot={SIZES.map(([, n, d]) => `${n} ${d}`).join(" · ")}>
          <div className="arow wide">
            <div className="seg" role="radiogroup" aria-label="Machine size">
              {SIZES.map(([k, n]) => (
                <label key={k} className={opt.machineType === k ? "on" : ""}>
                  <input type="radio" name="machine-size" value={k} checked={opt.machineType === k} onChange={() => setOpt({ ...opt, machineType: k })} />
                  {n}
                </label>
              ))}
            </div>
          </div>
        </Group>
        <Group head="Names">
          <label className="arow field">
            <span className="rt">
              <b>Video id</b>
              <small>Empty to name it after the folder</small>
            </span>
            <input value={opt.videoId || ""} onChange={(e) => setOpt({ ...opt, videoId: e.target.value.trim() || null })} placeholder="for example: prx-miks-demo" />
          </label>
          <label className="arow field">
            <span className="rt">
              <b>AI director model</b>
              <small>Another model by name; empty to use control 9 in Video style</small>
            </span>
            <input value={opt.directorModel || ""} disabled={Boolean(waitsFor("director.model", changed))}
              onChange={(e) => {
                setOpt({ ...opt, directorModel: e.target.value.trim() || null });
                const { "director.model": _, ...rest } = changed; // a name typed here takes the control's place
                setChanged(rest);
              }}
              placeholder="claude-fable-5-2" />
          </label>
        </Group>
        <Group head="Redo these steps even if finished" foot={opt.redoSteps?.length ? "" : "None picked: finished steps are kept."}>
          <div className="arow wide">
            <StepChips picked={opt.redoSteps || []} label="Redo these steps" onPick={(ids) => setOpt({ ...opt, redoSteps: ids })} />
          </div>
        </Group>
        <Group head="Only these steps" foot={opt.onlySteps?.length ? "" : "None picked: every step runs."}>
          <div className="arow wide">
            <StepChips picked={opt.onlySteps || []} label="Only these steps" onPick={(ids) => setOpt({ ...opt, onlySteps: ids })} />
          </div>
        </Group>
      </div>

      <div className="atab" hidden={tab !== "records"}>
        <Group head="What people said about the videos">
          <a className="arow link" href="/api/signals" target="_blank" rel="noreferrer">
            <span className="rt">
              <b>Open the records</b>
              <small>One record per video: which of two test renders was picked, thumbs up or down, and the settings people ended on. It is only kept; nothing learns from it yet.</small>
            </span>
            <span className="rr chev" aria-hidden="true">›</span>
          </a>
        </Group>
        <Group head="System map" foot="How every part of the pipeline fits together. Kept in a private store and only shown to owners.">
          <a className="arow link" href="/admin/map" target="_blank" rel="noreferrer">
            <span className="rt"><b>Open the system map</b></span>
            <span className="rr chev" aria-hidden="true">›</span>
          </a>
          <label className="arow link filebtn">
            <span className="rt">
              <b>{mapNote === "sending" ? "Uploading…" : "Upload a new copy"}</b>
              <small>An .html file</small>
            </span>
            <span className="rr chev" aria-hidden="true">›</span>
            <input type="file" accept=".html,text/html" hidden disabled={mapNote === "sending"} onChange={(e) => e.target.files?.[0] && uploadMap(e.target.files[0])} />
          </label>
        </Group>
        {mapNote && mapNote !== "sending" && <p className="note">{mapNote}</p>}
      </div>
    </div>
  );
}

// Written by studio/site_settings.py from the pipeline's settings list. Do not edit it here: change the
// list, then run that script. publish.sh refuses to publish a copy that is out of date.
import type { Control } from "./settings";

export const CONTROLS: Control[] = [
 {
  "number": 1,
  "id": "memes",
  "name": "Memes",
  "settings": [
   {
    "id": "memes.on",
    "name": "Extra memes at funny moments",
    "plain": "With the AI on, it adds memes to funny moments nobody marked. The memes the script asks for are cut in either way.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "memes.share",
    "name": "How much of the video memes may take",
    "plain": "The most screen time memes may take. Changing it asks the AI for its choices again, which is a small paid call.",
    "kind": "number",
    "unit": "share",
    "min": 0.0,
    "max": 0.1,
    "default": 0.075
   },
   {
    "id": "memes.gap",
    "name": "Ordinary video between two memes",
    "plain": "How long the video runs without a meme before the next one may come.",
    "kind": "number",
    "unit": "seconds",
    "min": 5.0,
    "max": 60.0,
    "default": 10.0
   },
   {
    "id": "memes.picky",
    "name": "How picky the meme choice is",
    "plain": "The AI scores each funny moment from 0 to 1. Moments below this score get no meme, so a higher number means fewer, safer memes.",
    "kind": "number",
    "unit": "score",
    "min": 0.0,
    "max": 1.0,
    "default": 0.55
   },
   {
    "id": "memes.outside",
    "name": "Clips from outside the match",
    "plain": "Where the script asks for a clip or stock footage of something outside the match, such as a tiger, it puts a short clip from the internet over that line. It adds no time. With the AI on, an AI looks at what a search found, a small paid call for each request.",
    "kind": "switch",
    "default": true
   }
  ],
  "notBuilt": []
 },
 {
  "number": 2,
  "id": "minimap",
  "name": "Minimap",
  "settings": [
   {
    "id": "minimap.goal",
    "name": "Aim for a set amount of minimap",
    "plain": "Off is Auto: nothing aims for an amount, and the video is cut as before. On: after the cut is built, shots are traded between the minimap and the full match picture until the three settings below are met. Only the framing of a match moment changes, never which moment, and nothing the script fixed. The run says what was asked and what it got. New and unproven: nobody has watched its result yet.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "minimap.share",
    "name": "How much minimap",
    "plain": "The share of the video the minimap should fill. Used only when aiming is on. His published videos measure 19 to 25%.",
    "kind": "number",
    "unit": "share",
    "min": 0.05,
    "max": 0.45,
    "default": 0.22
   },
   {
    "id": "minimap.when",
    "name": "When the minimap may show",
    "plain": "Which lines may show the minimap. Used only when aiming is on. The choice is made from the words of the line.",
    "kind": "choice",
    "default": "places",
    "choices": [
     {
      "value": "positions",
      "name": "Only for positions and rotations"
     },
     {
      "value": "places",
      "name": "Also when he names a place"
     },
     {
      "value": "any",
      "name": "Whenever possible"
     }
    ]
   },
   {
    "id": "minimap.longest",
    "name": "Longest minimap stretch",
    "plain": "The minimap should not stay on without a break for longer than this. Used only when aiming is on.",
    "kind": "number",
    "unit": "seconds",
    "min": 10.0,
    "max": 40.0,
    "default": 25.0
   },
   {
    "id": "minimap.warn_share",
    "name": "Minimap share that brings a warning",
    "plain": "When the minimap fills more of the video than this, the run says so. It does not change the cut.",
    "kind": "number",
    "unit": "share",
    "min": 0.05,
    "max": 0.45,
    "default": 0.35
   },
   {
    "id": "minimap.warn_stretch",
    "name": "Longest minimap stretch before a warning",
    "plain": "When the minimap stays on screen without a break for longer than this, the run says so. It does not change the cut.",
    "kind": "number",
    "unit": "seconds",
    "min": 10.0,
    "max": 40.0,
    "default": 25.0
   }
  ],
  "notBuilt": []
 },
 {
  "number": 3,
  "id": "intro",
  "name": "Intro hook",
  "settings": [
   {
    "id": "intro.level",
    "name": "How lively the intro is",
    "plain": "Fills the gaps in the opening lines so the picture changes about every 3 seconds, without adding a second. 1: kills of this match, cut fast. 2: also his own words, big on screen. 3: also quick zoom punches. His own clips always stay. New, and nobody has watched the result on a finished draft yet.",
    "kind": "choice",
    "default": 1,
    "choices": [
     {
      "value": 0,
      "name": "Off"
     },
     {
      "value": 1,
      "name": "1"
     },
     {
      "value": 2,
      "name": "2"
     },
     {
      "value": 3,
      "name": "3"
     }
    ]
   }
  ],
  "notBuilt": [
   "Memes an AI chooses for the opening, and sound hits"
  ]
 },
 {
  "number": 4,
  "id": "zoom",
  "name": "Zoom-ins",
  "settings": [
   {
    "id": "zoom.slow_motion",
    "name": "Slow motion and freeze frames",
    "plain": "Plays a moment slowly, or holds it still, where the AI director asks for it. Off, those moments play at normal speed.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "zoom.timing",
    "name": "Time-lapses and flashbacks",
    "plain": "Makes the time-lapses, loops, flip-throughs and repeated clips the script asks for, over the line they belong to. What it cannot find is left for the editor. Nobody has checked the result on a finished draft yet.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "zoom.site",
    "name": "Zoom on a site",
    "plain": "How much of the map's height a shot of one site shows. A smaller number is a closer zoom.",
    "kind": "number",
    "unit": "share",
    "min": 0.4,
    "max": 0.9,
    "default": 0.65
   },
   {
    "id": "zoom.player",
    "name": "Zoom on one player",
    "plain": "How much of the map's height a shot of one player shows. A smaller number is a closer zoom.",
    "kind": "number",
    "unit": "share",
    "min": 0.4,
    "max": 0.9,
    "default": 0.5
   }
  ],
  "notBuilt": [
   "How often it zooms in"
  ]
 },
 {
  "number": 5,
  "id": "camera",
  "name": "Tito on camera",
  "settings": [
   {
    "id": "camera.size",
    "name": "His size",
    "plain": "How much of the picture's height he fills when he stands in front of something.",
    "kind": "number",
    "unit": "share",
    "min": 0.5,
    "max": 1.0,
    "default": 0.8
   },
   {
    "id": "camera.behind",
    "name": "Behind him",
    "plain": "What the match shows behind him. With gameplay, the AI director may still pick the minimap for a line about positions. Clips the script puts behind him are kept either way.",
    "kind": "choice",
    "default": "gameplay",
    "choices": [
     {
      "value": "gameplay",
      "name": "Gameplay"
     },
     {
      "value": "minimap",
      "name": "The minimap beside him"
     },
     {
      "value": "colour",
      "name": "A plain colour"
     }
    ]
   },
   {
    "id": "camera.colour",
    "name": "The plain colour behind him",
    "plain": "The colour behind him when there is no footage for him to stand in front of.",
    "kind": "colour",
    "default": "0x6b1f2a"
   },
   {
    "id": "camera.replay_alone",
    "name": "A replay plays alone for",
    "plain": "How much of a match replay is shown before his voice comes back over the rest of it.",
    "kind": "number",
    "unit": "share",
    "min": 0.5,
    "max": 1.0,
    "default": 0.8
   }
  ],
  "notBuilt": []
 },
 {
  "number": 6,
  "id": "pacing",
  "name": "Pacing",
  "settings": [
   {
    "id": "pacing.clip",
    "name": "A clip stays",
    "plain": "How long a clip with a single shot stays on screen. When the AI director set a length for the clip, that length is used.",
    "kind": "number",
    "unit": "seconds",
    "min": 1.5,
    "max": 6.0,
    "default": 3.5
   },
   {
    "id": "pacing.clip_shot",
    "name": "Each shot of a longer clip stays",
    "plain": "How long each shot stays on screen when a clip has several shots.",
    "kind": "number",
    "unit": "seconds",
    "min": 1.5,
    "max": 6.0,
    "default": 2.5
   },
   {
    "id": "pacing.clip_holds",
    "name": "A clip you name stays for its line",
    "plain": "A clip you name in the script stays on screen until the next clip of that line, or until the line ends, as your editors do. Off, it leaves after a few seconds and the match comes back. A clip is never slowed or repeated to fill the time. Unproven.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "pacing.longest_shot",
    "name": "Longest shot",
    "plain": "How long one picture of the match may stay before the AI director is asked to cut to a second one. Used only when The AI director cuts when you move on is switched on.",
    "kind": "number",
    "unit": "seconds",
    "min": 4.0,
    "max": 20.0,
    "default": 8.0
   },
   {
    "id": "pacing.reshoot",
    "name": "A re-shoot stays",
    "plain": "How long a re-shoot stays on screen when it was placed by the time in its file name. One the AI matched to a line uses its own length.",
    "kind": "number",
    "unit": "seconds",
    "min": 1.5,
    "max": 6.0,
    "default": 2.0
   },
   {
    "id": "pacing.pause_before",
    "name": "Pause kept before he speaks",
    "plain": "How much of a silence is kept before his next words. Together with the pause kept after, this is the pause between two lines: 0.25 seconds today.",
    "kind": "number",
    "unit": "seconds",
    "min": 0.03,
    "max": 0.2,
    "default": 0.08
   },
   {
    "id": "pacing.pause_after",
    "name": "Pause kept after he speaks",
    "plain": "How much of a silence is kept after his last words. Together with the pause kept before, this is the pause between two lines: 0.25 seconds today.",
    "kind": "number",
    "unit": "seconds",
    "min": 0.07,
    "max": 0.4,
    "default": 0.17
   }
  ],
  "notBuilt": [
   "Cut when he moves on, and the longest shot"
  ]
 },
 {
  "number": 7,
  "id": "text",
  "name": "Text and labels",
  "settings": [
   {
    "id": "text.rings",
    "name": "Player tracking rings",
    "plain": "Draws a ring that follows the player a line talks about on the minimap.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "text.ring_frames",
    "name": "Player positions needed for tracking rings",
    "plain": "Rings and zooms on a named player are left out when the players could be followed in fewer moments of the match than this. Two moments are one second.",
    "kind": "number",
    "unit": "moments",
    "min": 60,
    "max": 600,
    "default": 120,
    "whole": true
   },
   {
    "id": "text.labels",
    "name": "Editor's review labels on the draft",
    "plain": "Writes each shot's name into the picture of the draft, for checking the edit. The Premiere package never has them.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "text.title_cards",
    "name": "Round title cards",
    "plain": "At the start of each round a card shows the score, the joke title and each team's buy, as the script's heading has them. It adds no time. The look is a plain stand-in until Tito's own design arrives.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "text.title_card_seconds",
    "name": "How long a title card stays",
    "plain": "A card also leaves when the round's first line ends, but never before 2 seconds.",
    "kind": "number",
    "unit": "seconds",
    "min": 2.0,
    "max": 6.0,
    "default": 3.0
   },
   {
    "id": "text.end_screen",
    "name": "End screen",
    "plain": "Where the script sends viewers to another video, a card with two empty boxes for YouTube's next-video links sits over that line. It adds no time. A script that does not ask gets none. The look is a plain stand-in until Tito's own design arrives.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "text.stat_cards",
    "name": "Stat graphics",
    "plain": "Where the script asks to show the score, the timeline, players left, buys, guns or health, a card shows it. Only what was really read from the match is shown; the rest is left for the editor with a reason. It adds no time. The look is a plain stand-in until Tito's own design arrives.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "text.highlights",
    "name": "Highlights",
    "plain": "Puts a ring on the players a note asks to highlight, following them on the minimap. A note that points at an ability, an area or gameplay footage is left for the editor with the reason, because the program does not know the exact place. New, and nobody has checked it on a finished draft yet.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "text.words",
    "name": "Words, labels and numbers on screen",
    "plain": "Puts words on screen where the script's notes ask for them, and labels, numbers and marks on players and places, on minimap shots only. It adds no time. What it cannot do stays marked for the editor. The look is a plain stand-in.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "text.speech_bubbles",
    "name": "Speech bubbles",
    "plain": "Where Tito writes \"make KJ say ...\" under a line, his words go on screen in a bubble: at the player on the minimap when the match reader followed them there, otherwise at the lower edge. It adds no time. When it is not clear who speaks, the request stays with the editor. Not checked on a finished draft yet.",
    "kind": "switch",
    "default": false
   }
  ],
  "notBuilt": []
 },
 {
  "number": 8,
  "id": "sound",
  "name": "Sound polish",
  "settings": [
   {
    "id": "sound.level",
    "name": "Level the sound",
    "plain": "Brings his voice and the match to a steady loudness, with short fades at the cuts and a guard against sound that is too loud. Off, every recording plays as it was made, without the fades and the guard.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "sound.voice",
    "name": "How loud his voice is",
    "plain": "The loudness his voice is brought to. Closer to zero is louder.",
    "kind": "number",
    "unit": "dB",
    "min": -26.0,
    "max": -14.0,
    "default": -17.0
   },
   {
    "id": "sound.match",
    "name": "How loud the match is in replays",
    "plain": "The loudness the match's own sound is brought to when a replay plays. Closer to zero is louder. The match is silent while he talks.",
    "kind": "number",
    "unit": "dB",
    "min": -26.0,
    "max": -14.0,
    "default": -20.0
   }
  ],
  "notBuilt": []
 },
 {
  "number": 9,
  "id": "director",
  "name": "AI director",
  "settings": [
   {
    "id": "director.on",
    "name": "Use the AI",
    "plain": "Off, the run uses no AI at all: no round-by-round plan, no look at the clips and no memes chosen by the AI.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "director.model",
    "name": "Quality of the AI director",
    "plain": "Which AI model plans the rounds.",
    "kind": "choice",
    "default": "claude-fable-5-2",
    "choices": [
     {
      "value": "claude-sonnet-5-5",
      "name": "Good"
     },
     {
      "value": "claude-opus-5-5",
      "name": "Better"
     },
     {
      "value": "claude-fable-5-2",
      "name": "Best"
     }
    ]
   },
   {
    "id": "director.full_match",
    "name": "Tell the AI director everything about the match",
    "plain": "The AI director is told all the match reader saved, not a part of it: who was left after each kill, first blood, trades, the defuse, what each player bought, where the crowd was loudest, and every round of the match, so a line about another round can show that round. It is also told where the reader could not read the match. Unproven.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "director.requests",
    "name": "The AI director answers your notes one by one",
    "plain": "The AI director gets each note you wrote for your editors with its number, and says for each one it can act on whether the picture does it, does part of it, or cannot. Your request list then shows its answer. Unproven.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "director.parts",
    "name": "Tell the AI director which part of the video a line is",
    "plain": "Before the cut, the script is sorted into the opening hook, background lines, round lines, lines about something outside the match, and the closing line. With this on, the AI director is told which is which: it picks a lively picture for the hook and stops hunting for a match moment under background lines. With the switch that takes this match off background lines on as well, those lines are not sent to the AI director at all. Unproven.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "director.reduced",
    "name": "The AI director still works when the match cannot be read",
    "plain": "On a broadcast the program cannot read (no kills, no player names, no team sheet), the AI director today does not run at all. With this on it still plans each round, from where the rounds are, your own time cues and a few pictures of the match it looks at. It cannot zoom on players or use the buy screen, and the draft says so. Looking at pictures costs money: about as much per round as a normal round, not yet measured. Unproven.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "director.minimap_budget",
    "name": "The AI director keeps to a minimap budget",
    "plain": "The AI director is told how many seconds of minimap each round may have (from How much minimap and Longest minimap stretch) and says how much each minimap shot needs the map. Where it goes over, the shots that need the map least go back to gameplay of the same moment. The step that trades shots after the cut then leaves its choice alone. Unproven.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "director.shot_length",
    "name": "The AI director cuts when you move on",
    "plain": "A line longer than the longest shot gets two pictures, cut at the word where you move on to the next thing, and a minimap may not sit still under a long line. Unproven.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "director.hook",
    "name": "The AI director picks the moments for the opening",
    "plain": "The livelier intro fills the opening with the liveliest kills of the match. With this on, the AI director first reads the opening's lines and picks the kills that show what each line says (his clutch, his three in a row, that round), and the livelier intro uses those first. It is one small text question, a few cents, and looks at no pictures. It does something only when The livelier intro is switched on. Unproven.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "director.report",
    "name": "Check the AI director's choices against the match",
    "plain": "The report card gains a row: each match moment the AI director chose is held against what the match reader saw there. It counts moments in a replay, off the game, lines that run on past the game picture, moments where nothing happened nearby, and reasons that speak of a kill that was not recorded. It only reports; the cut is not changed. Free.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "notes.ai_reader",
    "name": "AI reads notes in unusual wording",
    "plain": "Where the program does not understand a note to the editor, an AI reads it. Only those notes are asked about, so a script in the usual wording costs about 10 cents, and one in a wholly new style up to about 2 dollars. It matters only when graphics or clips from the script's notes are switched on.",
    "kind": "switch",
    "default": true
   }
  ],
  "notBuilt": []
 },
 {
  "number": 10,
  "id": "video",
  "name": "Video quality",
  "settings": [
   {
    "id": "video.height",
    "name": "Sharpness of the draft",
    "plain": "How many lines high the draft's picture is. More lines are sharper and take longer to render. The Premiere package is always full quality.",
    "kind": "choice",
    "unit": "lines",
    "default": 1080,
    "choices": [
     {
      "value": 360,
      "name": "360p"
     },
     {
      "value": 540,
      "name": "540p"
     },
     {
      "value": 720,
      "name": "720p"
     },
     {
      "value": 1080,
      "name": "1080p"
     }
    ]
   }
  ],
  "notBuilt": []
 },
 {
  "number": 11,
  "id": "behind",
  "name": "Behind the scenes",
  "settings": [
   {
    "id": "match.find_minimap",
    "name": "Find where the minimap is",
    "plain": "Before reading the match, the program looks at a sample of frames for where this broadcast draws its minimap and how big it is, then reads it there. Off, it reads the usual place. Not yet proven on a broadcast that draws its minimap at another size.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "match.areas",
    "name": "Learn the map's areas and where smokes landed",
    "plain": "While reading the match, the program also learns the named areas of the map on this minimap, and where smokes and other abilities landed. The highlights use them to light up an area, a site or a smoke. The landings are a first version.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "cut.cue_pace",
    "name": "Better timing for lines without a time cue",
    "plain": "Where a section of the script has no time cue for each line, the lines are spread over the part of the round this script usually talks about, instead of stretching to the next round. Learnt from the script's own cues. Unproven on a finished draft.",
    "kind": "switch",
    "default": true
   },
   {
    "id": "cut.crowd_peaks",
    "name": "Show the loudest crowd moments",
    "plain": "Under a line tied to no moment of the match, it prefers the moment the crowd or the casters were loudest. It never adds a clip or changes a length. Unproven.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "match.from_twitch",
    "name": "Take the match from Twitch",
    "plain": "When YouTube refuses the rented computer, the run takes the same broadcast's recording from Twitch instead, lined up by a few seconds of YouTube's sound that the Mac sends. If it cannot be lined up, the Mac downloads the match as usual. Proven on one pair of videos only.",
    "kind": "switch",
    "default": false
   },
   {
    "id": "match.pieces",
    "name": "Download the match in pieces",
    "plain": "How many pieces of the match the Mac downloads at once. More can be faster. If the pieces do not fit together exactly, it downloads in one go. Never tried on YouTube yet.",
    "kind": "number",
    "min": 1,
    "max": 8,
    "default": 1,
    "whole": true
   },
   {
    "id": "render.share_shots",
    "name": "Make the effect shots once",
    "plain": "The zooms, freezes and keyed presenter shots are made once for the Premiere package and used again in the draft, instead of twice. Only for a 1080p draft without review labels. Any problem: the draft makes them itself.",
    "kind": "switch",
    "default": true
   }
  ],
  "notBuilt": []
 }
];

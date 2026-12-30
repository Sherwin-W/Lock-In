import { memo } from "react";
import { HOMES, WORLD, ZONES } from "../world";
import {
  At, Bench, Books, Bush, Cairn, Cushion, Desk, Dumbbell, Falls, Fence, FirePit, Flame, Flower, HammockCloth, HammockPosts,
  Kettlebell, Kitchen, Lantern, Lily, LogSeat, Canopy, NapShelter, PaintPots, PondWater, PullUpBar, Reeds, Rock, RoseArch, Rug,
  Sapling, Shade, SignPost, DropMark, Slab, StarLights, ToolWall, Tree, Trellis, Trunk, Tuft, Tulip, WateringCan, Workbench, INK,
} from "./props";

/**
 * The garden itself. <Ground> is one still picture; everything that moves is a
 * small layer of its own (<Alive>), so animating a leaf never repaints the rest.
 * The picture runs far past the 400x820 map so any screen shape is filled.
 */
const { mind } = HOMES;
const POND = ZONES.pond.center, COOK = ZONES.kitchen.center, NAP = ZONES.nap.center;

// Trees and shrubs around the garden, for wide screens. [x, y, scale, kind]
const WOODS: [number, number, number, "tree" | "bush" | "pink" | "deep"][] = [
  [-38, 150, 1.15, "deep"], [-92, 210, 1.3, "tree"], [-160, 160, 1.2, "deep"], [-230, 230, 1.35, "tree"], [-310, 180, 1.3, "deep"], [-400, 240, 1.4, "tree"],
  [-60, 372, 1, "bush"], [-130, 350, 1.2, "deep"], [-210, 400, 1.1, "pink"], [-300, 360, 1.3, "tree"], [-390, 420, 1.3, "deep"],
  [-48, 560, 1.1, "tree"], [-120, 530, 1, "bush"], [-190, 590, 1.3, "tree"], [-280, 540, 1.2, "deep"], [-370, 610, 1.4, "tree"],
  [-60, 720, 1.1, "bush"], [-140, 740, 1.3, "deep"], [-230, 720, 1.1, "pink"], [-330, 780, 1.4, "tree"],
  [440, 160, 1.2, "tree"], [500, 220, 1.3, "deep"], [570, 170, 1.2, "tree"], [650, 240, 1.35, "deep"], [740, 190, 1.3, "tree"], [820, 250, 1.4, "deep"],
  [462, 380, 1, "bush"], [530, 350, 1.2, "tree"], [610, 410, 1.1, "pink"], [700, 370, 1.3, "deep"], [790, 430, 1.3, "tree"],
  [450, 560, 1.1, "deep"], [520, 540, 1, "bush"], [590, 600, 1.3, "deep"], [680, 550, 1.2, "tree"], [770, 620, 1.4, "deep"],
  [462, 730, 1.1, "bush"], [540, 750, 1.3, "tree"], [630, 730, 1.1, "pink"], [730, 790, 1.4, "deep"],
];
const DAISIES: [number, number, string][] = [[156, 292, "#fff"], [164, 298, "#fff"], [250, 356, "#fff"], [240, 420, "#fbd0e0"], [160, 440, "#fff"], [152, 446, "#fff"], [246, 556, "#fff"], [160, 566, "#fbd0e0"], [168, 560, "#fff"], [230, 652, "#fff"], [118, 412, "#fff"], [284, 578, "#fff"], [18, 392, "#fbd0e0"], [386, 398, "#fff"], [224, 812, "#fff"], [120, 250, "#fff"], [284, 246, "#fff"]];
const TUFTS: [number, number][] = [[170, 288], [240, 296], [158, 396], [246, 404], [160, 548], [240, 574], [152, 684], [256, 672], [20, 372], [384, 372], [22, 532], [380, 536],
  [14, 690], [214, 808], [390, 684], [120, 262], [282, 262], [-30, 300], [430, 300], [-80, 470], [480, 470], [-90, 640], [500, 660]];

export const Ground = memo(function Ground() {
  return <svg className="g-ground" viewBox={`0 0 ${WORLD.width} ${WORLD.height}`} width={WORLD.width} height={WORLD.height} aria-hidden="true">
    {/* sky and far hills */}
    <rect x="-1400" y="-900" width="3200" height="1010" fill="#d6edf0" />
    <path d="M-1400 60q140-70 300-20t320-24 330-6 300-24 330 16 320-8 340 10 300-10 260 20V160H-1400Z" fill="#b9dcc9" />
    <path d="M-1400 92q120-40 260-14t280-10 270-8q90-34 200-10t180-10q100-24 210 6t230-8 260 10 300-8 310 10 300-4V170H-1400Z" fill="#a3cf9f" />
    {/* meadow */}
    <path d="M-1400 112q200-22 420-8t430-8 400 0q180-14 350 2t400-6 420 8 780-4V1900H-1400Z" fill="#c6df9d" />
    <g fill="#b8d58c"><path d="M112 250c40-22 130-20 172 2 12 30-10 44-2 80s14 60-4 96 10 70 0 110-20 70-4 96c-30 20-120 22-150 0 14-34-10-60-4-100s-12-64 0-104-18-60-8-90-12-60 0-90Z" />
      <ellipse cx="-190" cy="470" rx="150" ry="60" /><ellipse cx="590" cy="480" rx="150" ry="60" /><ellipse cx="-250" cy="820" rx="190" ry="60" /><ellipse cx="640" cy="850" rx="190" ry="60" /><ellipse cx="200" cy="930" rx="260" ry="70" /></g>

    {/* sandy paths join every home and place around the open lawn */}
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {[["#c9b078", 30], ["#f0e0b6", 26]].map(([c, w]) => <g key={w} stroke={c as string} strokeWidth={w}>
        <path d="M200 232c-4 34 10 52 6 88s-14 64-8 100 14 34 10 68-22 62-14 104 6 40 2 86" />
        <path d="M206 322Q156 344 108 330M206 326q44 16 88 4M204 488q-48 10-96 0M204 488q46 10 92 0M194 606q-42 28-84 36M194 606q46 28 96 34" />
        <path d="M196 676q-18 26-48 40M196 676q14 22 40 34" /></g>)}
    </g>
    <g fill="#dcc794">{[[204, 262, 5], [210, 300, 4], [200, 372, 5], [194, 414, 4], [204, 548, 4], [192, 590, 5], [198, 646, 4], [140, 336, 4], [262, 336, 5], [138, 494, 4], [270, 494, 4], [142, 634, 4], [252, 632, 5]].map(([x, y, r]) => <ellipse key={`${x}${y}`} cx={x} cy={y} rx={r} ry={r * 0.5} />)}</g>

    {/* the clearing in the middle */}
    <g><ellipse cx="203" cy="487" rx="47" ry="27" fill="#f0e0b6" stroke="#c9b078" strokeWidth="2" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <At key={a} x={203 + Math.round(Math.cos(a * Math.PI / 180) * 34)} y={486 + Math.round(Math.sin(a * Math.PI / 180) * 18)} s={0.62}><Slab rx={15} ry={8} /></At>)}
      <At x={203} y={486} s={0.95}><Slab rx={17} ry={9} /></At></g>

    {/* each home's ground */}
    <g strokeWidth="2">
      <path d="M-20 262c30-18 112-22 142 4 20 26 14 66-8 78-34 18-100 16-138 4-22-20-20-66 4-86Z" fill="#cfc0e8" stroke="#a894cf" />
      <path d="M420 262c-30-18-112-22-142 4-20 26-14 66 8 78 34 18 100 16 138 4 22-20 20-66-4-86Z" fill="#c3e3da" stroke="#8fc0b8" />
      <path d="M-20 424c30-16 112-20 142 4 18 26 14 62-8 76-34 16-100 14-138 4-22-20-20-64 4-84Z" fill="#f2cfa4" stroke="#d3a472" />
      <path d="M420 424c-30-16-112-20-142 4-18 26-14 62 8 76 34 16 100 14 138 4 22-20 20-64-4-84Z" fill="#dbe8ad" stroke="#b3c985" />
      <path d="M-20 586c30-16 112-20 142 4 18 26 14 60-8 74-34 14-100 12-138 4-22-20-20-62 4-82Z" fill="#f3e0a6" stroke="#d2b566" />
      <path d="M420 586c-30-16-112-20-142 4-18 26-14 60 8 74 34 14 100 12 138 4 22-20 20-62-4-82Z" fill="#aecf93" stroke="#83ab6c" />
    </g>
    <g strokeWidth="3" strokeLinecap="round" fill="none">
      <path d="M8 330h7M104 352h8M130 322h5M40 300h6" stroke="#b7a3da" /><path d="M280 300h7M300 340h8M352 352h7M392 350h5" stroke="#a5cfc6" />
      <path d="M46 472h8M10 480h6M96 508h8M58 512h6M134 484h4" stroke="#dcae78" /><path d="M272 476h6M306 514h7M350 500h7M396 480h4" stroke="#c2d38f" />
      <path d="M8 626h7M56 664h8M100 660h6M30 640h6M134 626h4" stroke="#dcc27a" /><path d="M270 634h6M304 650h7M360 648h7M394 640h5" stroke="#92b87a" /></g>
    {DAISIES.map(([x, y, c]) => <g key={`${x},${y}`} transform={`translate(${x} ${y})`}><circle cx="-2.2" r="2" fill={c} /><circle cx="2.2" r="2" fill={c} /><circle cy="-2" r="2" fill={c} /><circle cy="2" r="2" fill={c} /><circle r="1.5" fill="#f4c04d" /></g>)}
    {TUFTS.map(([x, y]) => <At key={`${x},${y}`} x={x} y={y}><Tuft /></At>)}

    {/* the back row: fence and trees */}
    {[-300, -246, -192, -138, -84, -30, 24, 78, 270, 324, 378, 432, 486, 540, 594, 648].map((x) => <At key={x} x={x} y={132 + Math.sin(x) * 2}><Fence /></At>)}
    {WOODS.map(([x, y, s, k]) => <At key={`${x},${y}`} x={x} y={y} s={s}>{k === "bush" ? <Bush berries="#ef7d6a" /> : <Tree kind={k === "tree" ? "green" : k} h={44} />}</At>)}
    <At x={372} y={172} s={1.15}><Tree kind="deep" h={46} /></At>
    <At x={86} y={158} s={0.9}><Tree kind="green" h={44} /></At>
    <At x={318} y={156} s={0.86}><Tree kind="green" h={44} /></At>

    {/* sleeping place */}
    <ellipse cx={NAP.x} cy={NAP.y + 22} rx="104" ry="54" fill="#b3cf88" />
    <At x={NAP.x} y={NAP.y - 14}><NapShelter /></At>
    <At x={NAP.x} y={NAP.y + 18}><Rug rx={98} ry={48} c="#efe5fb" trim="#c9b6f3" ink={INK.cloth} /></At>
    {ZONES.nap.spots.map((p, i) => <At key={i} x={p.x} y={p.y + 2} s={1.12}><Cushion c={["#cdbcf2", "#a9d3ee", "#f6bfd3", "#f7c3a5", "#f6dc94", "#b5dcae"][i]} ink={INK.cloth} /></At>)}
    <At x={102} y={214} s={0.9}><Lantern /></At><At x={298} y={214} s={0.9}><Lantern /></At>

    {/* mind */}
    <At x={24} y={286} s={1.18}><Shade rx={30} x={6} /><Trunk h={52} /></At>
    <At x={88} y={284} s={0.96}><Desk /></At>
    <At x={mind.x} y={mind.y + 1}><Rug rx={46} ry={15} c="#a78be0" trim="#e3d6fb" ink={INK.lilac} /></At>
    <At x={21} y={342} s={0.92}><Books /></At>
    <At x={126} y={300} s={0.8}><Flower c="#c9b6f3" ink={INK.lilac} /></At><At x={118} y={350} s={0.85}><Flower c="#c9b6f3" ink={INK.lilac} /></At>

    {/* rest */}
    <At x={378} y={274} s={0.98}><Falls /></At>
    <path d="M352 276c-14 6-8 22 10 26 12 7 36 8 50 1 12-5 13-20 2-26-16-5-46-6-62-1Z" fill="#8fcdea" stroke={INK.blue} strokeWidth="2" />
    <path d="M366 288q10-4 20 0M384 297q8-3 16 0" stroke="#e8f8ff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <At x={308} y={278} s={0.86}><HammockPosts /></At>
    <At x={372} y={338} s={0.86}><Cushion c="#a9d3ee" ink={INK.blue} /></At>
    <At x={286} y={346} s={0.8}><Flower c="#bfe2f7" ink={INK.blue} /></At><At x={392} y={322} s={0.8}><Reeds /></At>

    {/* body */}
    <At x={84} y={444} s={1.02}><PullUpBar /></At>
    <At x={26} y={450}><FirePit /></At>
    <At x={24} y={504} s={0.9}><LogSeat /></At>
    <At x={122} y={500} s={0.95}><Dumbbell /></At><At x={112} y={446} s={0.85}><Kettlebell /></At>
    <At x={134} y={462} s={0.6}><Slab /></At>

    {/* heart */}
    <At x={332} y={446} s={0.92}><RoseArch /></At>
    <At x={332} y={446} s={0.82}><Bench /></At>
    <At x={280} y={448} s={0.72}><Bush kind="pink" /></At><At x={384} y={452} s={0.78}><Bush kind="pink" /></At>
    <At x={376} y={506}><Tulip /></At><At x={388} y={500}><Tulip c="#fbd0e0" /></At><At x={284} y={506}><Tulip c="#fbd0e0" /></At><At x={272} y={498}><Tulip /></At>

    {/* craft */}
    <At x={58} y={594} s={0.92}><ToolWall /></At>
    <At x={92} y={608} s={0.84}><Workbench /></At>
    <At x={20} y={652} s={0.9}><PaintPots /></At>
    <g transform="translate(124 652) rotate(12)" stroke={INK.gold} strokeWidth="1.7"><Gearish /></g>

    {/* grit */}
    <At x={338} y={604} s={0.94}><Trellis /></At>
    <At x={284} y={608} s={0.86}><Sapling /></At><At x={388} y={612} s={0.96}><Sapling /></At>
    <At x={378} y={662} s={0.92}><Cairn /></At><At x={280} y={658} s={0.9}><WateringCan /></At>
    <At x={300} y={666} s={0.55}><Slab /></At><At x={322} y={672} s={0.6}><Slab /></At><At x={346} y={668} s={0.55}><Slab /></At>

    {/* kitchen */}
    <ellipse cx={COOK.x} cy={COOK.y + 26} rx="104" ry="36" fill="#f0e0b6" stroke="#d3bd86" strokeWidth="2" />
    <At x={COOK.x - 2} y={COOK.y + 2} s={0.98}><Kitchen /></At>
    <At x={14} y={792} s={0.8}><Bush berries="#ef7d6a" /></At>

    {/* pond */}
    <At x={POND.x + 2} y={POND.y + 18} s={1.12}><PondWater /></At>
    <At x={POND.x - 44} y={POND.y + 26} s={0.95}><Lily flower /></At><At x={POND.x + 44} y={POND.y + 30} s={0.9}><Lily /></At><At x={POND.x + 24} y={POND.y + 42} s={0.7}><Lily /></At>
    <At x={220} y={732} s={0.92}><SignPost><DropMark /></SignPost></At>
    <At x={236} y={798} s={0.8}><Rock moss /></At><At x={392} y={722} s={0.9}><Rock moss /></At>
    <At x={372} y={806} s={0.85}><Rock /></At>

    {/* the front edge */}
    <At x={-6} y={846} s={1.2}><Bush kind="deep" /></At><At x={60} y={858} s={1.1}><Bush kind="green" berries="#ffd97a" /></At><At x={336} y={862} s={1.1}><Bush kind="deep" /></At><At x={408} y={850} s={1.25}><Bush kind="green" berries="#ef7d6a" /></At>
  </svg>;
});
function Gearish() { return <><ellipse cy="4" rx="11" ry="4" fill="#4b6b3a" opacity=".2" stroke="none" /><circle r="8.5" fill="#f4c04d" /><circle r="3" fill="#fff3d2" /></>; }

/** One moving prop on its own layer. (x, y) is its base; it pivots there, or at its top when it hangs. */
function Alive({ x, y, w, h, move, s = 1, hang = false, delay = 0, children }: {
  x: number; y: number; w: number; h: number; move: string; s?: number; hang?: boolean; delay?: number; children: React.ReactNode;
}) {
  return <span className={`g-alive ${move}`} style={{ left: x - w / 2, top: hang ? y : y - h, width: w, height: h, transformOrigin: hang ? "50% 0" : "50% 100%", animationDelay: `${delay}s` }}>
    <svg viewBox={`${-w / 2} ${hang ? 0 : -h} ${w} ${h}`} width={w} height={h} aria-hidden="true"><g transform={`scale(${s})`}>{children}</g></svg>
  </span>;
}

export const LivingProps = memo(function LivingProps() {
  return <>
    <Alive x={24} y={286 - 16} w={118} h={110} move="sway-slow" s={1.24}><Canopy kind="lilac" /></Alive>
    <Alive x={58} y={218} w={22} h={28} move="swing" hang><g transform="translate(0 23)"><Lantern /></g></Alive>
    <Alive x={308} y={278} w={92} h={50} move="rock" s={0.86}><g transform="translate(0 -8)"><HammockCloth /></g></Alive>
    <Alive x={26} y={449} w={40} h={42} move="flicker"><g transform="translate(0 -2)"><Flame /></g></Alive>
    <Alive x={286} y={516} w={20} h={30} move="sway" delay={-1.2}><g transform="translate(0 -1)"><Flower /></g></Alive>
    <Alive x={300} y={510} w={20} h={30} move="sway" delay={-2.3}><g transform="translate(0 -1)"><Flower c="#fff" /></g></Alive>
    <Alive x={364} y={514} w={20} h={30} move="sway" delay={-0.5}><g transform="translate(0 -1)"><Flower c="#fbd0e0" /></g></Alive>
    <Alive x={388} y={786} w={44} h={40} move="sway" delay={-1.7} s={1.1}><g transform="translate(0 -1)"><Reeds /></g></Alive>
    <Alive x={200} y={112} w={168} h={30} move="swing-soft" hang><g transform="translate(0 2)"><StarLights /></g></Alive>
    {[[288, 784, 0], [340, 776, -2.5]].map(([x, y, d]) => <span key={x} className="g-alive ripple" style={{ left: x - 17, top: y - 7, width: 34, height: 14, animationDelay: `${d}s` }}>
      <svg viewBox="-17 -7 34 14" width="34" height="14" aria-hidden="true"><ellipse rx="15.5" ry="5.5" fill="none" stroke="#e8f8ff" strokeWidth="2" /></svg></span>)}
    <span className="g-alive steam" style={{ left: 92, top: 694, width: 20, height: 26 }}><svg viewBox="0 0 20 26" width="20" height="26" aria-hidden="true"><path d="M7 25q-5-6 0-11t0-11M14 25q-5-6 0-11t0-9" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" opacity=".85" /></svg></span>
  </>;
});
